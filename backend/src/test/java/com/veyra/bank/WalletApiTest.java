package com.veyra.bank;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@Testcontainers
@SpringBootTest
@ActiveProfiles("demo")
@AutoConfigureMockMvc
class WalletApiTest {

    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    }

    private String session(String mode, String login) throws Exception {
        var request = post("/api/v1/auth/" + mode);
        if (login != null) {
            request.contentType(MediaType.APPLICATION_JSON).content("""
                    {"username":"%s","password":"testing-only-123"}
                    """.formatted(login));
        }
        return "Bearer " + body(mvc.perform(request)).path("token").asString();
    }

    private JsonNode accounts(String auth) throws Exception {
        return body(mvc.perform(get("/api/v1/wallet").header("Authorization", auth))).path("accounts");
    }

    private String id(JsonNode accounts, int index) {
        return accounts.get(index).at("/account/id").asString();
    }

    private ResultActions transfer(String auth, UUID key, String payload) throws Exception {
        return mvc.perform(post("/api/v1/transfers").header("Authorization", auth)
                .header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(payload));
    }

    private String own(JsonNode accounts, String amount) {
        return """
                {"kind":"OWN","accountId":"%s","destinationId":"%s","amount":"%s"}
                """.formatted(id(accounts, 0), id(accounts, 1), amount);
    }

    @Test
    void sessionsArePrivateAndRevocable() throws Exception {
        mvc.perform(get("/api/v1/wallet")).andExpect(status().isUnauthorized());
        String auth = session("demo", null);
        var other = accounts(session("demo", null));
        transfer(auth, UUID.randomUUID(), own(other, "1.00")).andExpect(status().isNotFound());
        freeze(auth, id(other, 0), true).andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/auth/logout").header("Authorization", auth)).andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/wallet").header("Authorization", auth)).andExpect(status().isUnauthorized());
    }

    @Test
    void registeredUsersCanSignInAndReceiveMoneyFromAnotherCustomer() throws Exception {
        String sender = session("register", "Alice");
        session("register", "Alex");
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"username":"alex","password":"wrong-123"}
                        """)).andExpect(status().isUnauthorized());
        String receiver = session("login", "alex");
        var payload = """
                {"kind":"USER","accountId":"%s","username":"Alex","amount":"10.01"}
                """.formatted(id(accounts(sender), 0));
        transfer(sender, UUID.randomUUID(), payload).andExpect(status().isOk());
        assertThat(accounts(sender).at("/0/balance").asString()).isEqualTo("80409.49");
        assertThat(accounts(receiver).at("/0/balance").asString()).isEqualTo("80429.51");
    }

    private ResultActions freeze(String auth, String id, boolean frozen) throws Exception {
        return mvc.perform(put("/api/v1/accounts/{id}/card", id).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content("{\"frozen\":" + frozen + "}"));
    }

    @Test
    void aFrozenCardBlocksPurchasesUntilUnfrozen() throws Exception {
        String auth = session("demo", null);
        String account = id(accounts(auth), 0);
        String payment = """
                {"kind":"PURCHASE","accountId":"%s","amount":"99.99"}
                """.formatted(account);
        freeze(auth, account, true).andExpect(status().isNoContent());
        transfer(auth, UUID.randomUUID(), payment).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("card_frozen"));
        freeze(auth, account, false).andExpect(status().isNoContent());
        transfer(auth, UUID.randomUUID(), payment).andExpect(status().isOk());
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80319.51");
    }

    @Test
    void rejectsInvalidAmountsAndReplaysSuccessfulRequestsOnlyOnce() throws Exception {
        String auth = session("demo", null);
        var start = accounts(auth);
        for (String invalid : List.of("0", "0.001", "-1", "NaN", "1000001")) {
            transfer(auth, UUID.randomUUID(), own(start, invalid)).andExpect(status().isBadRequest());
        }
        var key = UUID.randomUUID();
        var request = own(start, "400.10");
        var receipt = body(transfer(auth, key, request));
        assertThat(body(transfer(auth, key, request))).isEqualTo(receipt);
        transfer(auth, key, own(start, "1")).andExpect(status().isConflict());
        var result = accounts(auth);
        assertThat(result.at("/0/balance").asString()).isEqualTo("80019.40");
        assertThat(result.at("/1/balance").asString()).isEqualTo("45400.10");
        assertThat(result.at("/0/operations/0/id")).isEqualTo(receipt.path("id"));
        assertThat(result.at("/1/operations/0/id")).isEqualTo(receipt.path("id"));
    }

    @Test
    void concurrentDebitsCannotOverdrawTheAccount() throws Exception {
        String auth = session("demo", null);
        var request = own(accounts(auth), "70000");
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<Integer> debit = () -> {
                start.await(5, TimeUnit.SECONDS);
                return transfer(auth, UUID.randomUUID(), request).andReturn().getResponse().getStatus();
            };
            var first = pool.submit(debit);
            var second = pool.submit(debit);
            assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 409);
        }
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("10419.50");
    }

    @Autowired org.springframework.jdbc.core.simple.JdbcClient jdbc;

    private JsonNode wallet(String auth) throws Exception {
        return body(mvc.perform(get("/api/v1/wallet").header("Authorization", auth)));
    }

    private ResultActions product(String auth, UUID key, String payload) throws Exception {
        return mvc.perform(post("/api/v1/products").header("Authorization", auth)
                .header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(payload));
    }

    @Test
    void exchangePostsTwoBalancedCurrencyLegsExactlyOnce() throws Exception {
        var auth = session("demo", null);
        var before = accounts(auth);
        assertThat(before.at("/2/account/currency").asString()).isEqualTo("USD");
        assertThat(before.at("/3/account/currency").asString()).isEqualTo("EUR");
        var fx = """
                {"kind":"EXCHANGE","accountId":"%s","destinationId":"%s","amount":"900.20"}
                """.formatted(id(before, 0), id(before, 2));
        var key = UUID.randomUUID();
        var result = body(transfer(auth, key, fx));
        assertThat(body(transfer(auth, key, fx))).isEqualTo(result);
        var after = accounts(auth);
        assertThat(after.at("/0/balance").asString()).isEqualTo("79519.30");
        assertThat(after.at("/2/balance").asString()).isEqualTo("10.00");
        transfer(auth, key, fx.replace(id(before, 2), id(before, 3))).andExpect(status().isConflict());
        transfer(auth, UUID.randomUUID(), fx.replace("900.20", "0.01")).andExpect(status().isBadRequest());
        transfer(auth, UUID.randomUUID(), fx.replace("EXCHANGE", "OWN")).andExpect(status().isBadRequest());
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("79519.30");
    }

    @Test
    void designsArePersistedAndIssuanceCanBeRetried() throws Exception {
        var auth = session("demo", null);
        var key = UUID.randomUUID();
        var command = """
                {"action":"ISSUE","currency":"EUR","design":"SUNSET"}
                """;
        var issued = body(product(auth, key, command));
        assertThat(body(product(auth, key, command))).isEqualTo(issued);
        product(auth, key, command.replace("EUR", "RUB")).andExpect(status().isConflict());
        var result = accounts(auth);
        assertThat(result.size()).isEqualTo(5);
        assertThat(result.at("/4/account/id")).isEqualTo(issued.path("id"));
        assertThat(result.at("/4/card/design").asString()).isEqualTo("SUNSET");
        assertThat(result.at("/4/balance").asString()).isEqualTo("0.00");
    }

    @Test
    void dailyLimitAndCashbackApplyOnlyToSettledPurchases() throws Exception {
        var auth = session("demo", null);
        var account = id(accounts(auth), 0);
        mvc.perform(put("/api/v1/accounts/{id}/limit", account).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"150.00\"}"))
                .andExpect(status().isNoContent());
        String order = """
                {"kind":"PURCHASE","accountId":"%s","amount":"100.00"}
                """.formatted(account);
        UUID key = UUID.randomUUID();
        body(transfer(auth, key, order));
        body(transfer(auth, key, order));
        transfer(auth, UUID.randomUUID(), order).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("limit_exceeded"));
        var result = wallet(auth);
        assertThat(result.at("/accounts/0/spentToday").asString()).isEqualTo("100.00");
        assertThat(result.at("/rewards").asString()).isEqualTo("1.00");
        var redeem = "{\"action\":\"REDEEM\"}";
        body(product(auth, UUID.randomUUID(), redeem));
        product(auth, UUID.randomUUID(), redeem).andExpect(status().isConflict());
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80320.50");
    }

    @Test
    void aZeroLimitCanBeRemovedOnlyByTheCardOwner() throws Exception {
        var owner = session("demo", null);
        var other = session("demo", null);
        var account = id(accounts(owner), 0);
        String url = "/api/v1/accounts/" + account + "/limit";
        mvc.perform(put(url).header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"0\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(put(url).header("Authorization", other)
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"NONE\"}"))
                .andExpect(status().isNotFound());
        String purchase = """
                {"kind":"PURCHASE","accountId":"%s","amount":"0.01"}
                """.formatted(account);
        transfer(owner, UUID.randomUUID(), purchase).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("limit_exceeded"));
        mvc.perform(put(url).header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"NONE\"}"))
                .andExpect(status().isNoContent());
        transfer(owner, UUID.randomUUID(), purchase).andExpect(status().isOk());
    }

    @Test
    void goalReservesFundsAndOnlyTheOwnerCanReturnThem() throws Exception {
        var auth = session("demo", null);
        var plan = body(product(auth, UUID.randomUUID(), """
                {"action":"GOAL","title":"Поездка","amount":"1000"}
                """)).path("id").asString();
        String save = """
                {"action":"SAVE","amount":"700","planId":"%s"}
                """.formatted(plan);
        body(product(auth, UUID.randomUUID(), save));
        product(auth, UUID.randomUUID(), save).andExpect(status().isConflict());
        var result = wallet(auth);
        assertThat(result.at("/accounts/0/balance").asString()).isEqualTo("79719.50");
        assertThat(result.at("/plans/0/balance").asString()).isEqualTo("700.00");
        var close = "{\"action\":\"CLOSE\",\"planId\":\"" + plan + "\"}";
        product(session("demo", null), UUID.randomUUID(), close).andExpect(status().isNotFound());
        body(product(auth, UUID.randomUUID(), close));
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80419.50");
    }

    @Test
    void depositsPayInterestOnlyAfterMaturity() throws Exception {
        var auth = session("demo", null);
        for (boolean matured : List.of(false, true)) {
            var id = body(product(auth, UUID.randomUUID(), """
                    {"action":"DEPOSIT","amount":"36500"}
                    """)).path("id").asString();
            if (matured) {
                jdbc.sql("update savings_plan set maturity = now() - interval '1 minute' where id=?")
                        .param(UUID.fromString(id)).update();
            }
            var key = UUID.randomUUID();
            var close = "{\"action\":\"CLOSE\",\"planId\":\"" + id + "\"}";
            body(product(auth, key, close));
            body(product(auth, key, close));
            assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo(matured ? "80779.50" : "80419.50");
        }
    }
}
