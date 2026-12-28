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
}
