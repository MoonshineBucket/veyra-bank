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
@SpringBootTest(properties = "veyra.schedule.interval=3600000")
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

    private ResultActions update(String auth, String path, String data) throws Exception {
        return mvc.perform(put("/api/v1/" + path).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(data));
    }

    @Test
    void personalPreferencesFollowTheCustomerAndDoNotChangeTheLogin() throws Exception {
        var auth = session("register", "custom_user");
        update(auth, "profile", """
                {"displayName":"  Арина  ","avatar":"LAGOON","privateMode":true}
                """).andExpect(status().isNoContent());
        update(auth, "profile", """
                {"displayName":"  ","avatar":"IRIS","privateMode":false}
                """).andExpect(status().isBadRequest());
        var profile = wallet(session("login", "custom_user")).path("customer");
        assertThat(profile.path("displayName").asString()).isEqualTo("Арина");
        assertThat(profile.path("privateMode").asBoolean()).isTrue();
        assertThat(profile.path("avatar").asString()).isEqualTo("LAGOON");
    }

    @Test
    void templatesArePrivateAndNeverMoveMoney() throws Exception {
        var auth = session("demo", null);
        var other = session("demo", null);
        var path = "templates/" + UUID.randomUUID();
        var draft = """
                {"title":"Отпуск","order":%s}
                """.formatted(own(accounts(auth), "123.45"));
        update(auth, path, draft).andExpect(status().isNoContent());
        update(auth, path, draft).andExpect(status().isNoContent());
        update(other, path, draft).andExpect(status().isNotFound());
        update(other, path, """
                {"title":"Подмена","order":%s}
                """.formatted(own(accounts(other), "20.00"))).andExpect(status().isNotFound());
        mvc.perform(delete("/api/v1/" + path).header("Authorization", other)).andExpect(status().isNotFound());
        var after = wallet(auth);
        assertThat(after.path("templates").size()).isEqualTo(1);
        assertThat(after.at("/templates/0/amount").asString()).isEqualTo("123.45");
        assertThat(after.at("/accounts/0/balance").asString()).isEqualTo("80419.50");
        assertThat(after.path("notices").size()).isZero();
        assertThat(wallet(other).path("templates").size()).isZero();
        mvc.perform(delete("/api/v1/" + path).header("Authorization", auth)).andExpect(status().isNoContent());
        assertThat(wallet(auth).path("templates").size()).isZero();
    }

    @Test
    void noticesAreTransactionalPrivateAndMarkedById() throws Exception {
        var auth = session("register", "notice_from");
        var recipient = session("register", "notice_to");
        var request = """
                {"kind":"USER","accountId":"%s","username":"notice_to","amount":"15.30"}
                """.formatted(id(accounts(auth), 0));
        transfer(auth, UUID.randomUUID(), request.replace("15.30", "999999")).andExpect(status().isConflict());
        var key = UUID.randomUUID();
        body(transfer(auth, key, request));
        body(transfer(auth, key, request));
        var sent = wallet(auth).path("notices");
        assertThat(sent.size()).isOne();
        assertThat(sent.at("/0/amount").asString()).isEqualTo("-15.30");
        var received = wallet(recipient).path("notices");
        assertThat(received.size()).isOne();
        assertThat(received.at("/0/amount").asString()).isEqualTo("15.30");
        var mark = """
                {"ids":["%s"]}
                """.formatted(received.at("/0/id").asString());
        update(auth, "notifications/read", mark).andExpect(status().isNoContent());
        assertThat(wallet(recipient).at("/notices/0/seen").asBoolean()).isFalse();
        update(recipient, "notifications/read", mark).andExpect(status().isNoContent());
        assertThat(wallet(recipient).at("/notices/0/seen").asBoolean()).isTrue();
    }

    @Test
    void pushDevicesRequireOptInAndExpireWithTheSession() throws Exception {
        var auth = session("register", "device_owner");
        var second = session("login", "device_owner");
        var device = "notifications/device";
        assertThat(wallet(auth).at("/push/enabled").asBoolean()).isFalse();
        for (String invalid : List.of("https://example.org", "https://fcm.googleapis.com.example.org/fcm/send/a",
                "https://web.push.apple.com@localhost/test", "http://web.push.apple.com/test")) {
            update(auth, device, "{\"endpoint\":\"" + invalid + "\"}").andExpect(status().isBadRequest());
        }
        var registration = """
                {"endpoint":"ExpoPushToken[test-device-only]"}
                """;
        update(auth, device, registration).andExpect(status().isNoContent());
        assertThat(wallet(auth).at("/push/enabled").asBoolean()).isTrue();
        assertThat(wallet(second).at("/push/enabled").asBoolean()).isFalse();
        update(second, device, registration).andExpect(status().isNoContent());
        assertThat(wallet(auth).at("/push/enabled").asBoolean()).isFalse();
        mvc.perform(post("/api/v1/auth/logout").header("Authorization", second)).andExpect(status().isNoContent());
        assertThat(jdbc.sql("select count(*) from push_device").query(Integer.class).single()).isZero();
    }

    @Test
    void expenseBreakdownIncludesOlderPurchasesButExcludesInternalTransfers() throws Exception {
        var auth = session("demo", null);
        var accounts = accounts(auth);
        var account = id(accounts, 0);
        body(transfer(auth, UUID.randomUUID(), own(accounts, "500.00")));
        var purchase = """
                {"kind":"PURCHASE","accountId":"%s","amount":"3.25"}
                """.formatted(account);
        for (int i = 0; i < 21; i++) body(transfer(auth, UUID.randomUUID(), purchase));
        var after = accounts(auth).get(0);
        assertThat(after.path("operations").size()).isEqualTo(20);
        var rows = after.path("expenses");
        var recent = java.math.BigDecimal.ZERO;
        var count = 0;
        for (var row : rows) {
            if (row.path("age").asInt() >= 7) continue;
            recent = recent.add(new java.math.BigDecimal(row.path("amount").asString()));
            count++;
        }
        assertThat(count).isEqualTo(5);
        assertThat(recent).isEqualByComparingTo("4648.75");
        assertThat(after.path("months").size()).isEqualTo(7);
        assertThat(after.at("/months/1/income").asString()).isEqualTo("48000.00");
        assertThat(after.at("/months/1/spent").asString()).isEqualTo("60000.00");
        assertThat(after.path("balance").asString()).isEqualTo("79851.25");
        assertThat(accounts(auth).get(1).path("expenses").size()).isZero();
    }

    @Test
    void userTemplateValidatesTheRecipientWithoutSendingTheTransfer() throws Exception {
        var sender = session("register", "template_sender");
        var receiver = session("register", "template_recipient");
        var path = "templates/" + UUID.randomUUID();
        var draft = """
                {"title":"Обед","order":{"kind":"USER","accountId":"%s",
                "amount":"150.30","username":"Template_Recipient"}}
                """.formatted(id(accounts(sender), 0));
        update(sender, path, draft.replace("Template_Recipient", "missing_receiver"))
                .andExpect(status().isNotFound());
        update(sender, path, draft).andExpect(status().isNoContent());
        update(sender, "templates/" + UUID.randomUUID(), draft)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("duplicate_template"));
        assertThat(wallet(sender).at("/templates/0/username").asString()).isEqualTo("template_recipient");
        assertThat(wallet(receiver).path("notices").size()).isZero();
        assertThat(accounts(receiver).at("/0/balance").asString()).isEqualTo("80419.50");
    }

    @Test
    void expenseWindowIncludesDay59ButNotDay60() throws Exception {
        var auth = session("demo", null);
        var account = id(accounts(auth), 2);
        jdbc.sql("""
                insert into ledger_transfer(id, source_id, destination_id, currency, amount, description, booked_at)
                select gen_random_uuid(), ?, '00000000-0000-0000-0000-000000000006', 'USD', 2.50, 'Покупка по карте',
                       date_trunc('day',now(),'UTC') - days * interval '24 hours'
                from (values (59),(60)) sample(days)
                """).param(UUID.fromString(account)).update();
        var rows = accounts(auth).at("/2/expenses");
        assertThat(rows.size()).isOne();
        assertThat(rows.at("/0/age").asInt()).isEqualTo(59);
        assertThat(rows.at("/0/amount").asString()).isEqualTo("2.50");
    }

    @Test
    void cashbackUsesTheSelectedMonthAndPreservesTheOriginalReceipt() throws Exception {
        var owner = session("demo", null);
        var other = session("demo", null);
        var month = wallet(owner).at("/cashback/month").asString();
        String selected = """
                {"month":"%s","categories":["CAFE","GROCERIES","TRANSPORT"]}
                """.formatted(month);
        update(owner, "cashback", selected.replace("TRANSPORT", "TRANSPORT\",\"HEALTH"))
                .andExpect(status().isBadRequest());
        update(owner, "cashback", selected.replace(month, "2000-01")).andExpect(status().isConflict());
        update(owner, "cashback", selected).andExpect(status().isNoContent());
        assertThat(wallet(other).at("/cashback/offers/0/selected").asBoolean()).isFalse();
        var key = UUID.randomUUID();
        var order = """
                {"kind":"PURCHASE","accountId":"%s","category":"CAFE","expectedRate":7,"amount":"120.49"}
                """.formatted(id(accounts(owner), 0));
        var receipt = body(transfer(owner, key, order));
        assertThat(receipt.path("cashback").asString()).isEqualTo("8.43");
        assertThat(receipt.path("rate").asInt()).isEqualTo(7);
        update(owner, "cashback", selected.replace("CAFE", "HEALTH")).andExpect(status().isNoContent());
        assertThat(body(transfer(owner, key, order))).isEqualTo(receipt);
        transfer(owner, key, order.replace("CAFE", "HEALTH")).andExpect(status().isConflict());
        transfer(owner, UUID.randomUUID(), order).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("cashback_changed"));
        assertThat(wallet(owner).path("rewards").asString()).isEqualTo("8.43");
        body(product(owner, UUID.randomUUID(), "{\"action\":\"REDEEM\"}"));
        assertThat(accounts(owner).at("/0/operations/1/cashback").asString()).isEqualTo("8.43");
        assertThat(accounts(owner).at("/0/operations/1/rate").asInt()).isEqualTo(7);
        assertThat(accounts(owner).at("/0/operations/0/cashback").isNull()).isTrue();
    }

    @Test
    void previousMonthDoesNotCarryOverAndSmallPaymentsRoundDown() throws Exception {
        var auth = session("demo", null);
        var wallet = wallet(auth);
        var owner = UUID.fromString(wallet.at("/customer/id").asString());
        var account = id(wallet.path("accounts"), 0);
        jdbc.sql("""
                insert into cashback_choice(owner_id,month_start,category)
                values (?, date_trunc('month',now() at time zone 'UTC') - interval '1 month', 'CAFE')
                """).param(owner).update();
        var purchase = """
                {"kind":"PURCHASE","accountId":"%s","amount":"0.99","category":"CAFE","expectedRate":1}
                """.formatted(account);
        var receipt = body(transfer(auth, UUID.randomUUID(), purchase));
        assertThat(receipt.path("rate").asInt()).isEqualTo(1);
        assertThat(receipt.path("cashback").asString()).isEqualTo("0.00");
        assertThat(accounts(auth).at("/0/operations/0/cashback").asString()).isEqualTo("0.00");
        var month = wallet.at("/cashback/month").asString();
        update(auth, "cashback", """
                {"month":"%s","categories":["CAFE","CAFE"]}
                """.formatted(month)).andExpect(status().isBadRequest());
    }

    @Test
    void cashbackInForeignCurrencyUsesTheRubEquivalentAndRoundsDown() throws Exception {
        var auth = session("demo", null);
        var id = id(accounts(auth), 2);
        update(auth, "cashback", """
                {"month":"%s","categories":["CAFE"]}
                """.formatted(wallet(auth).at("/cashback/month").asString())).andExpect(status().isNoContent());
        body(transfer(auth, UUID.randomUUID(), """
                {"kind":"TOP_UP","accountId":"%s","amount":"1.01"}
                """.formatted(id)));
        body(transfer(auth, UUID.randomUUID(), """
                {"kind":"PURCHASE","accountId":"%s","category":"CAFE","amount":"1.01"}
                """.formatted(id)));
        assertThat(wallet(auth).at("/rewards").asString()).isEqualTo("6.36");
    }

    @Test
    void pdfReceiptsArePrivateAndContainSettledPoints() throws Exception {
        var auth = session("demo", null);
        var id = id(accounts(auth), 0);
        var payment = body(transfer(auth, UUID.randomUUID(), """
                {"kind":"PURCHASE","accountId":"%s","amount":"250.00"}
                """.formatted(id)));
        var path = "/api/v1/accounts/" + id + "/receipts/" + payment.path("id").asString();
        var pdf = mvc.perform(get(path).header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn().getResponse().getContentAsByteArray();
        try (var document = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            var text = new org.apache.pdfbox.text.PDFTextStripper().getText(document);
            assertThat(text).contains("Кешбэк", "+2,50", "Чек по операции");
        }
        mvc.perform(get(path).header("Authorization", session("demo", null))).andExpect(status().isNotFound());
        mvc.perform(get(path.replace(id, id(accounts(auth), 1))).header("Authorization", auth))
                .andExpect(status().isNotFound());
    }

    @Autowired com.veyra.bank.transfer.Schedules schedules;

    @Test
    void scheduledPaymentAcceptsMixedCaseAndStopsOnInsufficientFunds() throws Exception {
        var auth = session("register", "schedule_sender");
        var payee = session("register", "schedule_payee");
        var key = UUID.randomUUID();
        var order = """
                {"order":{"kind":"USER","accountId":"%s","username":"Schedule_Payee","amount":"90000"},
                "firstDue":"%s","frequency":"WEEKLY"}
                """.formatted(id(accounts(auth), 0), java.time.Instant.now().plusSeconds(120));
        for (int retry = 0; retry < 2; retry++) {
            mvc.perform(post("/api/v1/schedules").header("Authorization", auth).header("Idempotency-Key", key)
                    .contentType(MediaType.APPLICATION_JSON).content(order)).andExpect(status().isNoContent());
        }
        jdbc.sql("update scheduled_transfer set next_due=now()-interval '1 minute' where id=?").param(key).update();
        schedules.processDue();
        var plan = wallet(auth).at("/schedules/0");
        assertThat(plan.path("username").asString()).isEqualTo("schedule_payee");
        assertThat(plan.path("status").asString()).isEqualTo("FAILED");
        assertThat(plan.path("failure").asString()).isEqualTo("insufficient_funds");
        assertThat(accounts(payee).at("/0/balance").asString()).isEqualTo("80419.50");
    }

    @Test
    void scheduledPaymentIsAtomicAndDoesNotRunTwice() throws Exception {
        var auth = session("demo", null);
        for (String frequency : List.of("ONCE", "MONTHLY", "WEEKLY")) {
            UUID id = UUID.randomUUID();
            String payload = """
                    {"order":%s,"firstDue":"%s","frequency":"%s"}
                    """.formatted(own(accounts(auth), "200.00"), java.time.Instant.now().plusSeconds(120), frequency);
            for (int retry = 0; retry < 2; retry++) {
                mvc.perform(post("/api/v1/schedules").header("Authorization", auth).header("Idempotency-Key", id)
                        .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isNoContent());
            }
            jdbc.sql("update scheduled_transfer set next_due=now()-interval '1 minute' where id=?").param(id).update();
            schedules.processDue();
            schedules.processDue();
            String expected = frequency.equals("ONCE") ? "DONE" : "ACTIVE";
            assertThat(jdbc.sql("select status from scheduled_transfer where id=?").param(id)
                    .query(String.class).single()).isEqualTo(expected);
            if (expected.equals("ACTIVE")) {
                mvc.perform(delete("/api/v1/schedules/" + id).header("Authorization", auth))
                        .andExpect(status().isNoContent());
            }
        }
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("79819.50");
    }

    private JsonNode buy(String auth, String account, String merchant, String amount) throws Exception {
        return body(transfer(auth, UUID.randomUUID(), """
                {"kind":"PURCHASE","accountId":"%s","category":"%s","amount":"%s"}
                """.formatted(account, merchant, amount)));
    }

    @Test
    void creditLineLimitsSpendingAndResetsGraceOnlyAfterFullPayment() throws Exception {
        var auth = session("demo", null);
        var key = UUID.randomUUID();
        var issue = "{\"action\":\"CREDIT\"}";
        var card = body(product(auth, key, issue)).path("id").asString();
        assertThat(body(product(auth, key, issue)).path("id").asString()).isEqualTo(card);
        product(auth, UUID.randomUUID(), issue).andExpect(status().isConflict());
        var mine = accounts(auth);
        assertThat(mine.at("/4/card/creditLimit").asString()).isEqualTo("50000.00");
        assertThat(mine.at("/4/card/graceUntil").isNull()).isTrue();
        for (String request : List.of(
                "{\"kind\":\"TOP_UP\",\"accountId\":\"%s\",\"amount\":\"10\"}".formatted(card),
                own(mine, "100").replace(id(mine, 0), card),
                own(mine, "100").replace(id(mine, 1), card))) {
            transfer(auth, UUID.randomUUID(), request).andExpect(status().isBadRequest());
        }
        buy(auth, card, "CAFE", "200.00");
        var first = accounts(auth).at("/4/card/graceUntil").asString();
        buy(auth, card, "GROCERIES", "49800");
        var after = accounts(auth);
        assertThat(after.at("/4/balance").asString()).isEqualTo("-50000.00");
        assertThat(after.at("/4/card/graceUntil").asString()).isEqualTo(first);
        assertThat(after.at("/0/balance").asString()).isEqualTo("80419.50");
        var purchase = """
                {"kind":"PURCHASE","accountId":"%s","amount":"0.01"}
                """.formatted(card);
        transfer(auth, UUID.randomUUID(), purchase).andExpect(jsonPath("$.error").value("credit_limit"));
        var partial = """
                {"action":"PAY_CARD","planId":"%s","amount":"10000"}
                """.formatted(card);
        product(session("demo", null), UUID.randomUUID(), partial).andExpect(status().isNotFound());
        body(product(auth, UUID.randomUUID(), partial));
        jdbc.sql("update payment_card set grace_until=now() - interval '1 minute' where account_id=?")
                .param(UUID.fromString(card)).update();
        transfer(auth, UUID.randomUUID(), purchase).andExpect(jsonPath("$.error").value("grace_expired"));
        product(auth, UUID.randomUUID(), partial.replace("10000", "40001")).andExpect(status().isConflict());
        body(product(auth, UUID.randomUUID(), partial.replace("10000", "40000")));
        var paid = accounts(auth);
        assertThat(paid.at("/4/card/graceUntil").isNull()).isTrue();
        assertThat(paid.at("/4/balance").asString()).isEqualTo("0.00");
        assertThat(paid.at("/0/balance").asString()).isEqualTo("30419.50");
        buy(auth, card, "CAFE", "5");
    }

    @Test
    void loansUseTheQuotedScheduleAndDoNotChargeAnInstallmentTwice() throws Exception {
        var auth = session("demo", null);
        var quote = body(mvc.perform(post("/api/v1/products/quote").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":\"10000\",\"months\":3}")));
        var payload = "{\"action\":\"LOAN\",\"amount\":\"10000\",\"months\":3}";
        product(auth, UUID.randomUUID(), payload.replace("10000","999")).andExpect(status().isBadRequest());
        var id = body(product(auth, UUID.randomUUID(), payload)).path("id").asString();
        product(auth, UUID.randomUUID(), payload).andExpect(status().isConflict());
        var loan = wallet(auth).path("loan");
        assertThat(loan.path("schedule")).isEqualTo(quote.path("schedule"));
        assertThat(loan.at("/schedule/0/interest").asString()).isEqualTo("150.00");
        assertThat(loan.at("/schedule/2/remaining").asString()).isEqualTo("0.00");
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("90419.50");
        for (int i = 1; i <= 3; i++) {
            var cmd = """
                    {"action":"PAY_LOAN","planId":"%s","installment":%s}
                    """.formatted(id, i);
            var key = UUID.randomUUID();
            body(product(auth, key, cmd));
            body(product(auth, key, cmd));
            product(auth, UUID.randomUUID(), cmd).andExpect(status().isConflict());
        }
        assertThat(wallet(auth).path("loan").isNull()).isTrue();
        assertThat(new java.math.BigDecimal(accounts(auth).at("/0/balance").asString()))
                .isEqualByComparingTo(new java.math.BigDecimal("80419.50")
                        .subtract(new java.math.BigDecimal(loan.path("interest").asString())));
    }

    @Test
    void budgetsIncludeForeignCardsAndRejectOverspendWithoutAwardingPoints() throws Exception {
        var auth = session("demo", null);
        var w = wallet(auth);
        var rub = id(w.path("accounts"), 0);
        var usd = id(w.path("accounts"), 2);
        String budget = """
                {"month":"%s","category":"HEALTH","amount":"100.00"}
                """.formatted(w.at("/cashback/month").asString());
        update(auth, "budgets", budget).andExpect(status().isNoContent());
        body(transfer(auth, UUID.randomUUID(), """
                {"kind":"TOP_UP","accountId":"%s","amount":"1"}
                """.formatted(usd)));
        buy(auth, usd, "HEALTH", "1.00");
        buy(auth, rub, "HEALTH", "10");
        transfer(auth, UUID.randomUUID(), """
                {"kind":"PURCHASE","accountId":"%s","category":"HEALTH","amount":"0.01"}
                """.formatted(rub)).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("budget_exceeded"));
        var result = wallet(auth);
        assertThat(result.at("/cashback/offers/4/spent").asString()).isEqualTo("100.00");
        assertThat(result.path("rewards").asString()).isEqualTo("1.00");
        update(auth, "budgets", budget.replace("\"100.00\"", "null")).andExpect(status().isNoContent());
        buy(auth, rub, "HEALTH", "1");
    }

    @Test
    void partnersRespectCustomerChoiceAndAnalyticsCountOnlyActualAccruals() throws Exception {
        var auth = session("demo", null);
        var w = wallet(auth);
        var rub = id(w.path("accounts"), 0);
        var month = w.at("/cashback/month").asString();
        buy(auth, rub, "CAFE", "3000");
        var activation = """
                {"month":"%s","category":"CAFE"}
                """.formatted(month);
        assertThat(wallet(auth).at("/cashback/partners/0").asString()).isEqualTo("CAFE");
        update(auth, "cashback/partner", activation.replace("CAFE","HEALTH")).andExpect(status().isConflict());
        update(auth, "cashback/partner", activation).andExpect(status().isNoContent());
        update(auth, "cashback/partner", activation).andExpect(status().isNoContent());
        update(auth, "cashback/partner", activation.replace("CAFE","GROCERIES")).andExpect(status().isConflict());
        update(auth, "cashback", """
                {"month":"%s","categories":["CAFE"]}
                """.formatted(month)).andExpect(status().isNoContent());
        assertThat(buy(auth, rub, "CAFE", "120.49").path("cashback").asString()).isEqualTo("12.04");
        body(product(auth, UUID.randomUUID(), "{\"action\":\"REDEEM\"}"));
        var after = wallet(auth);
        assertThat(after.at("/rewardsHistory/0/points").asString()).isEqualTo("42.04");
        assertThat(after.path("rewards").asString()).isEqualTo("0.00");
        assertThat(wallet(session("demo", null)).path("rewardsHistory").size()).isZero();
    }

    @Test
    void parallelPurchasesOnDifferentCardsShareOneBudget() throws Exception {
        var auth = session("demo", null);
        var w = wallet(auth);
        var card = body(product(auth, UUID.randomUUID(), "{\"action\":\"CREDIT\"}")).path("id").asString();
        update(auth, "budgets", """
                {"month":"%s","category":"HEALTH","amount":"100"}
                """.formatted(w.at("/cashback/month").asString())).andExpect(status().isNoContent());
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var results = List.of(card, id(w.path("accounts"), 0)).stream().map(account -> pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return transfer(auth, UUID.randomUUID(), """
                        {"kind":"PURCHASE","accountId":"%s","category":"HEALTH","amount":"70"}
                        """.formatted(account)).andReturn().getResponse().getStatus();
            })).toList();
            assertThat(List.of(results.getFirst().get(15, TimeUnit.SECONDS), results.getLast().get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 409);
        }
        var result = wallet(auth);
        assertThat(result.at("/cashback/offers/4/spent").asString()).isEqualTo("70.00");
        assertThat(result.at("/rewards").asString()).isEqualTo("0.70");
        if (result.at("/accounts/4/balance").asString().equals("0.00"))
            assertThat(result.at("/accounts/4/card/graceUntil").isNull()).isTrue();
    }

    @Test
    void failedInstallmentDoesNotAdvanceTheSchedule() throws Exception {
        var auth = session("demo", null);
        var id = body(product(auth, UUID.randomUUID(), """
                {"action":"LOAN","amount":"10000","months":3}
                """)).path("id").asString();
        body(transfer(auth, UUID.randomUUID(), own(accounts(auth), "90419.50")));
        var command = """
                {"action":"PAY_LOAN","planId":"%s","installment":1}
                """.formatted(id);
        var key = UUID.randomUUID();
        product(auth, key, command).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("insufficient_funds"));
        assertThat(wallet(auth).at("/loan/paid").asInt()).isZero();
        body(transfer(auth, UUID.randomUUID(), """
                {"kind":"TOP_UP","accountId":"%s","amount":"4000"}
                """.formatted(id(accounts(auth), 0))));
        body(product(auth, key, command));
        assertThat(wallet(auth).at("/loan/paid").asInt()).isEqualTo(1);
    }

    @Test
    void cashbackSeriesContainsTheCurrentAndPreviousElevenCalendarMonths() throws Exception {
        var auth = session("demo", null);
        var card = id(accounts(auth), 0);
        for (int months : List.of(11, 12)) {
            var receipt = buy(auth, card, "CAFE", "100.00");
            jdbc.sql("""
                    update ledger_transfer set booked_at=(date_trunc('month',now() at time zone 'UTC')
                    - make_interval(months => ?)) at time zone 'UTC' where id=?
                    """).params(months, UUID.fromString(receipt.path("id").asString())).update();
        }
        buy(auth, card, "CAFE", "300.00");
        var result = wallet(auth);
        assertThat(result.path("rewardsHistory").size()).isEqualTo(2);
        assertThat(result.at("/rewardsHistory/0/points").asString()).isEqualTo("1.00");
        assertThat(result.at("/rewardsHistory/1/points").asString()).isEqualTo("3.00");
        assertThat(result.path("rewards").asString()).isEqualTo("5.00");
    }

    @Autowired com.veyra.bank.products.Bills bills;

    private ResultActions send(String auth, String path, String data) throws Exception {
        return mvc.perform(post("/api/v1/" + path).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(data));
    }

    @Test
    void phoneTransfersCheckTheCurrentBindingAndNeverExposeTheDirectory() throws Exception {
        var sender = session("register", "dialer");
        var receiver = session("register", "contact");
        var number = "{\"phone\":\"8 (000) 111-22-33\"}";
        update(session("demo", null), "phone", number).andExpect(status().isForbidden());
        update(receiver, "phone", "{\"phone\":\"123\"}").andExpect(status().isBadRequest());
        update(receiver, "phone", number).andExpect(status().isNoContent());
        update(sender, "phone", number).andExpect(status().isConflict());
        assertThat(wallet(receiver).at("/customer/phone").asString()).isEqualTo("+70001112233");
        send(receiver, "phone/resolve", number).andExpect(status().isNotFound());
        var found = body(send(sender, "phone/resolve", "{\"phone\":\"0001112233\"}"));
        assertThat(found.get("username").asString()).isEqualTo("contact");
        assertThat(found.size()).isEqualTo(2);
        var order = """
            {"kind":"USER","accountId":"%s","username":"contact","phone":"+70001112233","amount":"25"}
            """.formatted(id(accounts(sender), 0));
        var key = UUID.randomUUID();
        var receipt = body(transfer(sender, key, order));
        mvc.perform(delete("/api/v1/phone").header("Authorization", receiver)).andExpect(status().isNoContent());
        update(session("register","moved"), "phone", number).andExpect(status().isNoContent());
        assertThat(body(transfer(sender, key, order))).isEqualTo(receipt);
        transfer(sender, UUID.randomUUID(), order).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("phone_changed"));
        assertThat(accounts(sender).at("/0/balance").asString()).isEqualTo("80394.50");
        assertThat(accounts(receiver).at("/0/balance").asString()).isEqualTo("80444.50");
        assertThat(accounts(receiver).at("/0/operations/0/description").asString()).doesNotContain("1112233");
    }

    @Test
    void investmentsCheckPriceOwnershipAndIdempotency() throws Exception {
        var auth = session("demo", null);
        var price = wallet(auth).at("/portfolio/positions/0/price").asString();
        String trade = """
                {"action":"BUY","code":"LUMA","units":2,"amount":"%s"}
                """.formatted(price);
        product(auth, UUID.randomUUID(), trade.replace(price,"1.00")).andExpect(status().isConflict());
        var key = UUID.randomUUID();
        var id = body(product(auth, key, trade));
        assertThat(body(product(auth, key, trade))).isEqualTo(id);
        var portfolio = wallet(auth).get("portfolio");
        assertThat(portfolio.at("/positions/0/units").asInt()).isEqualTo(2);
        assertThat(portfolio.get("chart").size()).isEqualTo(30);
        assertThat(portfolio.path("profit").asString()).isEqualTo("0.00");
        var sell = trade.replace("BUY", "SELL");
        product(auth, UUID.randomUUID(), sell.replace(":2,",":3,")).andExpect(status().isConflict());
        body(product(auth, UUID.randomUUID(), sell));
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80419.50");
        assertThat(wallet(auth).at("/portfolio/value").asString()).isEqualTo("0.00");
    }

    @Test
    void subscriptionsRemindOnceAndCollectOnce() throws Exception {
        var auth = session("demo", null);
        String bill = """
                {"action":"SUBSCRIBE","amount":"199.50","reference":"001122","code":"INTERNET"}
                """;
        var id = UUID.fromString(body(product(auth, UUID.randomUUID(), bill)).path("id").asString());
        product(auth, UUID.randomUUID(), bill).andExpect(status().isConflict());
        var pause = "{\"action\":\"PAUSE\",\"planId\":\"" + id + "\"}";
        product(session("demo", null), UUID.randomUUID(), pause).andExpect(status().isNotFound());
        body(product(auth, UUID.randomUUID(), pause));
        assertThat(wallet(auth).at("/subscriptions/0/status").asString()).isEqualTo("PAUSED");
        body(product(auth, UUID.randomUUID(), pause.replace("PAUSE","RESUME")));
        jdbc.sql("update recurring_bill set next_due=(now() at time zone 'UTC')::date+1 where id=?").param(id).update();
        bills.processDue();
        bills.processDue();
        var w = wallet(auth);
        assertThat(w.at("/subscriptions/0/reminded").asBoolean()).isTrue();
        assertThat(w.at("/notices/0/title").asString()).contains("Завтра");
        assertThat(w.at("/notices/1/title").asString()).doesNotContain("Завтра");
        assertThat(w.at("/accounts/0/balance").asString()).isEqualTo("80419.50");
        String due = "update recurring_bill set next_due=(now() at time zone 'UTC')::date where id=?";
        jdbc.sql(due).param(id).update();
        bills.processDue();
        bills.processDue();
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80220.00");
        jdbc.sql(due.replace("set next_due","set amount=1000000, next_due")).param(id).update();
        bills.processDue();
        assertThat(wallet(auth).at("/subscriptions/0/status").asString()).isEqualTo("FAILED");
        body(product(auth, UUID.randomUUID(), pause.replace("PAUSE","CANCEL")));
        body(product(auth, UUID.randomUUID(), bill.replace("SUBSCRIBE","BILL")));
        assertThat(wallet(auth).get("subscriptions").size()).isZero();
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80020.50");
    }

    @Test
    void staffActionsAreProtectedScopedAndAudited() throws Exception {
        var operator = session("register", "supportstaff");
        var user = session("demo", null);
        var admin = get("/api/v1/admin");
        mvc.perform(admin.header("Authorization", user)).andExpect(status().isForbidden());
        jdbc.sql("update customer set is_admin=true where username='supportstaff'").update();
        body(mvc.perform(get("/api/v1/admin").header("Authorization", operator)));
        var question = "{\"text\":\"Как изменить лимит карты?\"}";
        assertThat(body(send(user, "support", question)).at("/1/sender").asString()).isEqualTo("BOT");
        assertThat(body(mvc.perform(get("/api/v1/support").header("Authorization", operator))).size()).isZero();
        var path = "admin/" + wallet(user).at("/customer/id").asString();
        var pause = "{\"action\":\"PAUSE\"}";
        send(user, path, pause).andExpect(status().isForbidden());
        send(operator, path, pause).andExpect(status().isNoContent());
        transfer(user, UUID.randomUUID(), own(accounts(user),"10")).andExpect(status().isForbidden());
        send(operator, path, pause.replace("PAUSE","RESUME")).andExpect(status().isNoContent());
        var hold = "{\"action\":\"HOLD\",\"target\":\"%s\"}";
        send(operator, path, hold.formatted(id(accounts(operator),0))).andExpect(status().isNotFound());
        var account = id(accounts(user),0);
        send(operator, path, hold.formatted(account)).andExpect(status().isNoContent());
        update(user, "accounts/" + account + "/card", "{\"frozen\":false}").andExpect(status().isNoContent());
        transfer(user, UUID.randomUUID(), """
                {"kind":"PURCHASE","accountId":"%s","amount":"5"}
                """.formatted(account)).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("bank_hold"));
        send(operator, path, hold.replace("HOLD","REVIEW").formatted(UUID.randomUUID())).andExpect(status().isNotFound());
        send(operator, path, hold.replace("HOLD","REVIEW").formatted(
                accounts(user).at("/0/operations/0/id").asString())).andExpect(status().isNoContent());
        send(operator, path, "{\"action\":\"REPLY\",\"text\":\"Проверено\"}").andExpect(status().isNoContent());
        var file = body(mvc.perform(get("/api/v1/" + path).header("Authorization", operator)));
        assertThat(file.at("/messages/2/sender").asString()).isEqualTo("OPERATOR");
        assertThat(file.get("audit").size()).isEqualTo(5);
        jdbc.sql("update customer set is_admin=false where username='supportstaff'").update();
        mvc.perform(get("/api/v1/admin").header("Authorization", operator)).andExpect(status().isForbidden());
    }

    @Test
    void simulatedInterbankTransferRequiresTheMatchingDirectoryEntry() throws Exception {
        var user = session("register", "fastpay");
        String payload = """
                {"phone":"+70000000001","bank":"MAYAK"}
                """;
        send(user, "phone/resolve", payload.replace("MAYAK", "SEVER")).andExpect(status().isNotFound());
        var recipient = body(send(user, "phone/resolve", payload));
        var order = """
                {"kind":"USER","accountId":"%s","amount":"950","username":"%s","phone":"+70000000001","bank":"MAYAK"}
                """.formatted(id(accounts(user), 0), recipient.path("username").asString());
        transfer(user, UUID.randomUUID(), order.replace("mayak01","other")).andExpect(status().isConflict());
        var key = UUID.randomUUID();
        var result = body(transfer(user, key, order));
        assertThat(body(transfer(user, key, order))).isEqualTo(result);
        assertThat(accounts(user).at("/0/balance").asString()).isEqualTo("79469.50");
        assertThat(accounts(user).at("/0/operations/0/description").asString()).contains("СБП", "Маяк").doesNotContain("7000");
    }

    @Test
    void privateCardDetailsRotationAndPurchasePinSharePersistentAttemptLimit() throws Exception {
        var auth = session("demo", null);
        var account = id(accounts(auth), 0);
        var path = "accounts/" + account + "/";
        var pin = "{\"pin\":\"7531\"}";
        send(session("demo", null), path+"details", "{}").andExpect(status().isNotFound());
        var number = body(send(auth, path+"details", "{}")).get("number").asString();
        assertThat(number).startsWith("0000").hasSize(16);
        update(auth, path+"pin", pin).andExpect(status().isNoContent());
        assertThat(accounts(auth).at("/0/card/pinSet").asBoolean()).isTrue();
        assertThat(wallet(auth).toString()).doesNotContain("pinHash", number);
        var request = """
                {"kind":"PURCHASE","accountId":"%s","amount":"100","pin":"7531"}
                """.formatted(account);
        transfer(auth, UUID.randomUUID(), request.replace(",\"pin\":\"7531\"", ""))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("pin_required"));
        body(transfer(auth, UUID.randomUUID(), request));
        update(auth, path+"pin", "{\"previous\":\"7531\",\"pin\":\"6134\"}").andExpect(status().isNoContent());
        transfer(auth, UUID.randomUUID(), request).andExpect(status().isForbidden());
        send(auth, path+"details", pin).andExpect(status().isForbidden());
        update(auth, path+"pin", "{\"previous\":\"7531\",\"pin\":\"1234\"}").andExpect(status().isTooManyRequests());
        transfer(auth, UUID.randomUUID(), request.replace("7531","6134")).andExpect(status().isTooManyRequests());
        assertThat(accounts(auth).at("/0/balance").asString()).isEqualTo("80319.50");
        jdbc.sql("update payment_card set pin_blocked_until=now()-interval '1 minute' where account_id=?")
                .param(UUID.fromString(account)).update();
        assertThat(body(send(auth,path+"details", "{\"pin\":\"6134\"}")).get("number").asString()).isEqualTo(number);
    }

    @Test
    void refundRestoresBalanceLimitsAndPointsExactlyOnce() throws Exception {
        var user = session("demo", null);
        var before = wallet(user);
        var account = id(before.path("accounts"), 0);
        var purchase = buy(user, account, "CAFE", "200.00");
        var path = "purchases/" + purchase.get("id").asString();
        var request = "{\"action\":\"REFUND\"}";
        send(session("demo",null),path,request).andExpect(status().isNotFound());
        send(user, path, request).andExpect(status().isNoContent());
        send(user, path, request).andExpect(status().isNoContent());
        var after = wallet(user);
        assertThat(after.at("/claims/0/status").asString()).isEqualTo("REFUNDED");
        assertThat(after.at("/accounts/0/operations/0/description").asString()).contains("Возврат");
        for (String field : List.of("/accounts/0/balance","/accounts/0/spentToday","/accounts/0/expenses",
                "/rewards","/rewardsHistory","/cashback/offers"))
            assertThat(after.at(field)).isEqualTo(before.at(field));
        send(user,"purchases/"+after.at("/claims/0/refundId").asString(),request).andExpect(status().isNotFound());
    }

    @Test
    void disputesRequireOperatorResolutionAndCannotBePaidTwice() throws Exception {
        var staff = session("register", "claimstaff");
        jdbc.sql("update customer set is_admin=true where username='claimstaff'").update();
        var user = session("demo", null);
        var admin = "admin/" + wallet(user).at("/customer/id").asString();
        for (var action : List.of("APPROVE","DECLINE")) {
            var id = buy(user, id(accounts(user),0), "CAFE","90").path("id").asString();
            send(user,"purchases/"+id,"{\"action\":\"DISPUTE\",\"reason\":\"Не узнаю покупку\"}")
                    .andExpect(status().isNoContent());
            send(user,"purchases/"+id,"{\"action\":\"REFUND\"}").andExpect(status().isConflict());
            String decision = "{\"action\":\""+action+"\",\"target\":\""+id+"\"}";
            send(user,admin,decision).andExpect(status().isForbidden());
            send(staff,admin,decision).andExpect(status().isNoContent());
            send(staff,admin,decision).andExpect(status().isConflict());
            assertThat(wallet(user).at("/claims/0/status").asString())
                    .isEqualTo(action.equals("APPROVE") ? "REFUNDED" : "DECLINED");
        }
        assertThat(accounts(user).at("/0/balance").asString()).isEqualTo("80329.50");
    }

    private ResultActions family(String user, UUID key, String data) throws Exception {
        return mvc.perform(post("/api/v1/family").header("Authorization", user)
                .header("Idempotency-Key", key).contentType(MediaType.APPLICATION_JSON).content(data));
    }

    @Test
    void familyRequiresConsentAndSerializesConcurrentSpendingAcrossMembers() throws Exception {
        var owner = session("register","homeowner");
        var member = session("register","homemember");
        family(owner, UUID.randomUUID(), "{\"action\":\"CREATE\",\"amount\":\"1000\"}").andExpect(status().isNoContent());
        var id = wallet(owner).at("/family/account/id").asString();
        var action = "{\"id\":\""+id+"\",\"action\":\"%s\",\"amount\":\"700\",\"category\":\"Дом\"}";
        family(owner, UUID.randomUUID(), "{\"id\":\""+id+"\",\"action\":\"INVITE\",\"username\":\"homemember\"}")
                .andExpect(status().isNoContent());
        assertThat(wallet(member).at("/family/account").isNull()).isTrue();
        family(member,UUID.randomUUID(),action.formatted("SPEND")).andExpect(status().isForbidden());
        family(member,UUID.randomUUID(),action.formatted("ACCEPT")).andExpect(status().isNoContent());
        family(member,UUID.randomUUID(),action.formatted("LIMIT")).andExpect(status().isForbidden());
        family(member,UUID.randomUUID(),action.formatted("WITHDRAW")).andExpect(status().isForbidden());
        var key = UUID.randomUUID();
        family(member,key,action.formatted("FUND")).andExpect(status().isNoContent());
        family(member,key,action.formatted("FUND")).andExpect(status().isNoContent());
        family(member,key,action.formatted("SPEND")).andExpect(status().isConflict());
        family(owner,UUID.randomUUID(),action.formatted("FUND")).andExpect(status().isNoContent());
        assertThat(wallet(member).at("/family/account/balance").asString()).isEqualTo("1400.00");
        var barrier = new CyclicBarrier(2);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var results = List.of(owner,member).stream().map(actor -> pool.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return family(actor,UUID.randomUUID(),action.formatted("SPEND")).andReturn().getResponse().getStatus();
            })).toList();
            assertThat(List.of(results.getFirst().get(15,TimeUnit.SECONDS), results.getLast().get(15,TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(204,409);
        }
        assertThat(wallet(owner).at("/family/account/spent").asString()).isEqualTo("700.00");
        assertThat(wallet(member).at("/family/account/balance").asString()).isEqualTo("700.00");
        family(member,UUID.randomUUID(),action.formatted("LEAVE")).andExpect(status().isNoContent());
        family(member,UUID.randomUUID(),action.formatted("SPEND")).andExpect(status().isForbidden());
        assertThat(wallet(member).at("/family/account").isNull()).isTrue();
    }

    @Test
    void homeLayoutIsPrivateAndRejectsDuplicateOrUnknownActions() throws Exception {
        var user = session("demo", null);
        var layout = """
                {"actions":["bill","qr","TOP_UP"],"widgets":["spending"]}
                """;
        update(user, "home", layout).andExpect(status().isNoContent());
        update(user, "home", layout.replace("bill","qr")).andExpect(status().isBadRequest());
        update(user, "home", layout.replace("bill","admin")).andExpect(status().isBadRequest());
        update(user, "home", layout.replace("spending","recent\",\"recent")).andExpect(status().isBadRequest());
        assertThat(wallet(user).at("/home/actions/0").asString()).isEqualTo("bill");
        assertThat(wallet(user).at("/home/widgets").size()).isOne();
        assertThat(wallet(session("demo", null)).at("/home/actions/0").asString()).isEqualTo("OWN");
    }

    @Test
    void historyPagesTiedDatesWithoutLosingEntriesAndOnlyReadsOwnAccount() throws Exception {
        var user = session("demo", null);
        var account = id(accounts(user), 2);
        var path = "accounts/" + account + "/history";
        jdbc.sql("""
                insert into ledger_transfer(id,source_id,destination_id,currency,amount,description,booked_at)
                select gen_random_uuid(),?,'00000000-0000-0000-0000-000000000006','USD',2.50,'Такси',
                       '2025-01-31 23:59:59+00' from generate_series(1,34)
                """).param(UUID.fromString(account)).update();
        var filter = """
                {"query":"транспорт","type":"OUT","from":"2025-01-31","to":"2025-01-31","min":"2.50","max":"2.50"}
                """.strip();
        send(session("demo", null), path, filter).andExpect(status().isNotFound());
        var first = body(send(user, path, filter));
        assertThat(first.path("items").size()).isEqualTo(30);
        var cursor = first.path("next").asString();
        var more = filter.replace("}", ",\"before\":\"" + cursor + "\"}");
        var last = body(send(user, path, more));
        assertThat(last.path("items").size()).isEqualTo(4);
        assertThat(last.path("next").isNull()).isTrue();
        var ids = new java.util.HashSet<String>();
        for (var page : java.util.List.of(first, last))
            page.path("items").forEach(i -> ids.add(i.path("id").asString()));
        assertThat(ids).hasSize(34);
        assertThat(body(send(user, path, filter.replace("OUT","IN"))).path("items").size()).isZero();
        assertThat(body(send(user, path, filter.replace("транспорт","%"))).path("items").size()).isZero();
        send(user, path, "{\"min\":\"42\",\"max\":\"1\"}").andExpect(status().isBadRequest());
        send(user, path, "{\"from\":\"2025-02-01\",\"to\":\"2025-01-31\"}").andExpect(status().isBadRequest());
    }

    @Test
    void calendarMonthsIncludeEmptyMonthsAndExcludeReversedPurchases() throws Exception {
        var user = session("demo", null);
        var account = id(accounts(user), 2);
        var path = "accounts/" + account + "/history";
        jdbc.sql("""
                insert into ledger_transfer(id,source_id,destination_id,currency,amount,description,booked_at)
                values(gen_random_uuid(),?,'00000000-0000-0000-0000-000000000006','USD',9.50,'Такси',
                       date_trunc('month',now(),'UTC') - interval '1 second')
                """).param(UUID.fromString(account)).update();
        body(transfer(user, UUID.randomUUID(),
                "{\"kind\":\"TOP_UP\",\"accountId\":\"" + account + "\",\"amount\":\"20\"}"));
        var purchase = buy(user, account, "CAFE", "4.00");
        var months = accounts(user).at("/2/months");
        assertThat(months.size()).isEqualTo(7);
        assertThat(months.at("/4/spent").asString()).isEqualTo("0.00");
        assertThat(months.at("/5/spent").asString()).isEqualTo("9.50");
        assertThat(months.at("/6/spent").asString()).isEqualTo("4.00");
        assertThat(months.at("/6/income").asString()).isEqualTo("20.00");
        var cashback = "{\"type\":\"CASHBACK\"}";
        assertThat(body(send(user, path, cashback)).path("items").size()).isOne();
        send(user, "purchases/" + purchase.path("id").asString(), "{\"action\":\"REFUND\"}")
                .andExpect(status().isNoContent());
        assertThat(accounts(user).at("/2/months/6/spent").asString()).isEqualTo("0.00");
        assertThat(body(send(user, path, cashback)).path("items").size()).isZero();
        assertThat(body(send(user, path, "{\"type\":\"REFUND\"}")).path("items").size()).isOne();
    }

    @Test
    void onlineCardReissueInvalidatesOldCardAndRetainsControlsAndHistory() throws Exception {
        var user = session("demo", null);
        var issue = """
                {"action":"ONLINE","design":"IRIS","currency":"RUB","amount":"200"}
                """;
        var account = body(product(user, UUID.randomUUID(), issue)).path("id").asString();
        var original = accounts(user).at("/4/card/id").asString();
        var details = "accounts/" + account + "/details";
        var number = body(send(user, details, "{}")).path("number").asString();
        var pay = """
                {"kind":"PURCHASE","accountId":"%s","cardId":"%s","amount":"210"}
                """.formatted(account, original);
        body(transfer(user, UUID.randomUUID(),
                "{\"kind\":\"TOP_UP\",\"accountId\":\"" + account + "\",\"amount\":\"500\"}"));
        transfer(user, UUID.randomUUID(), pay).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("single_limit"));
        var limit = "{\"action\":\"ONLINE_LIMIT\",\"planId\":\"" + original + "\",\"amount\":\"250\"}";
        body(product(user, UUID.randomUUID(), limit));
        body(transfer(user, UUID.randomUUID(), pay));
        var renew = "{\"action\":\"REISSUE\",\"planId\":\"" + original + "\"}";
        product(session("demo", null), UUID.randomUUID(), renew).andExpect(status().isNotFound());
        freeze(user, account, true).andExpect(status().isNoContent());
        var key = UUID.randomUUID();
        body(product(user, key, renew));
        var changed = body(send(user, details, "{}")).path("number").asString();
        assertThat(changed).isNotEqualTo(number);
        body(product(user, key, renew));
        assertThat(body(send(user, details, "{}")).path("number").asString()).isEqualTo(changed);
        var updated = accounts(user).get(4);
        assertThat(updated.at("/card/frozen").asBoolean()).isTrue();
        assertThat(updated.at("/card/singleLimit").asString()).isEqualTo("250.00");
        assertThat(updated.path("balance").asString()).isEqualTo("290.00");
        assertThat(updated.path("operations").size()).isEqualTo(2);
        transfer(user, UUID.randomUUID(), pay).andExpect(jsonPath("$.error").value("card_changed"));
        transfer(user, UUID.randomUUID(), pay.replace(original, updated.at("/card/id").asString()))
                .andExpect(jsonPath("$.error").value("card_frozen"));
        product(user, UUID.randomUUID(), renew).andExpect(status().isNotFound());
    }
}
