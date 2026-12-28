package com.veyra.bank.card;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Cards {

    private final JdbcClient jdbc;

    public void issue(UUID account, String lastFour) {
        jdbc.sql("insert into payment_card (id, account_id, last_four) values (?, ?, ?)")
                .params(UUID.randomUUID(), account, lastFour).update();
    }

    public Card forAccount(UUID account) {
        return jdbc.sql("select id, account_id, last_four, frozen from payment_card where account_id = ?")
                .param(account).query(Card.class).single();
    }

    public boolean isFrozenForPayment(UUID account) {
        return jdbc.sql("select frozen from payment_card where account_id = ? for update")
                .param(account).query(Boolean.class).single();
    }

    public void setFrozen(UUID account, boolean frozen) {
        jdbc.sql("update payment_card set frozen = ? where account_id = ?").params(frozen, account).update();
    }
}
