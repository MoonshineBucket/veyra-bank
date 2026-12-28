package com.veyra.bank;

import com.veyra.bank.ledger.Ledger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Testcontainers
@SpringBootTest
@ActiveProfiles("demo")
@AutoConfigureMockMvc
class DemoStatementTest {

    @Container
    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;
    @Autowired Ledger ledger;

    @Test
    void returnsSignedAmountsMostRecentFirst() throws Exception {
        mvc.perform(get("/api/v1/demo/statement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demo").value(true))
                .andExpect(jsonPath("$.account.currency").value("RUB"))
                .andExpect(jsonPath("$.balance").isString())
                .andExpect(jsonPath("$.balance").value("82239.50"))
                .andExpect(jsonPath("$.operations.length()").value(3))
                .andExpect(jsonPath("$.operations[0].bookedAt").value("2026-03-11T05:40:00Z"))
                .andExpect(jsonPath("$.operations[0].amount").value("-310.00"))
                .andExpect(jsonPath("$.operations[1].amount").value("-2450.50"))
                .andExpect(jsonPath("$.operations[2].amount").value("85000.00"));
    }

    @Test
    @Transactional
    void balanceIncludesPostingsOutsideTheLatestTwenty() throws Exception {
        jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount, description, booked_at)
                select gen_random_uuid(), '00000000-0000-0000-0000-000000000001',
                       '00000000-0000-0000-0000-000000000003', 'RUB', 0.01, 'Test', '2026-04-01 10:00:00Z'
                from generate_series(1, 20)
                """).update();

        mvc.perform(get("/api/v1/demo/statement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.operations.length()").value(20))
                .andExpect(jsonPath("$.operations[19].amount").value("-0.01"))
                .andExpect(jsonPath("$.balance").value("82239.30"));
    }

    @Test
    void balancesAcrossBothSidesOfEveryTransferSumToZero() {
        var customer = ledger.statementFor(new UUID(0, 1));
        var employer = ledger.statementFor(new UUID(0, 2));
        var merchants = ledger.statementFor(new UUID(0, 3));

        assertThat(employer.balance()).isEqualByComparingTo("-85000.00");
        assertThat(merchants.balance()).isEqualByComparingTo("2760.50");
        assertThat(customer.balance().add(employer.balance()).add(merchants.balance())).isZero();
    }

    @Test
    @Transactional
    void showsZeroBalanceForAnEmptyAccount() throws Exception {
        jdbc.sql("delete from ledger_transfer").update();

        mvc.perform(get("/api/v1/demo/statement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.balance").value("0.00"))
                .andExpect(jsonPath("$.operations").isEmpty());
    }

    @ParameterizedTest
    @CsvSource({
            "1, 3, RUB,  0.00",
            "1, 3, RUB, -0.01",
            "1, 1, RUB,  1.00",
            "1, 3, EUR,  1.00"
    })
    @Transactional
    void rejectsInvalidTransfers(long source, long destination, String currency, BigDecimal amount) {
        var insert = jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount, description, booked_at)
                values (gen_random_uuid(), ?, ?, ?, ?, 'Invalid transfer', now())
                """).params(new UUID(0, source), new UUID(0, destination), currency, amount);

        assertThatThrownBy(insert::update).isInstanceOf(DataIntegrityViolationException.class);
    }
}
