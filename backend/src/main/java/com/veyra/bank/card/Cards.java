package com.veyra.bank.card;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Cards {

    private final JdbcClient jdbc;

    public void issue(UUID account, String lastFour, Card.Design design) {
        jdbc.sql("insert into payment_card (id, account_id, last_four, design) values (?, ?, ?, ?)")
                .params(UUID.randomUUID(), account, lastFour, design.name()).update();
    }

    private static final String CARD_FOR_ACCOUNT = """
            select id, account_id, last_four, frozen, design, daily_limit::text as daily_limit
            from payment_card where account_id = ?
            """;

    public Card forAccount(UUID account) {
        return jdbc.sql(CARD_FOR_ACCOUNT).param(account).query(Card.class).single();
    }

    public Card lockForPayment(UUID account) {
        return jdbc.sql(CARD_FOR_ACCOUNT + " for update").param(account).query(Card.class).single();
    }

    public void limit(UUID account, BigDecimal limit) {
        jdbc.sql("update payment_card set daily_limit = :amount where account_id = :account")
                .param("amount", limit).param("account", account).update();
    }

    public void setFrozen(UUID account, boolean frozen) {
        jdbc.sql("update payment_card set frozen = ? where account_id = ?").params(frozen, account).update();
    }
}
