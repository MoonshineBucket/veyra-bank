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
            select id, account_id, last_four, frozen, design, daily_limit::text as daily_limit,
                   credit_limit::text as credit_limit, grace_until, coalesce(grace_until <= now(),false) as overdue, bank_hold,
                   pin_hash is not null as pin_set, single_limit::text as single_limit
            from payment_card where account_id = ?
            """;

    public Card forAccount(UUID account) {
        return jdbc.sql(CARD_FOR_ACCOUNT).param(account).query(Card.class).single();
    }

    public Card lockForPayment(UUID account) {
        return jdbc.sql(CARD_FOR_ACCOUNT + " for update").param(account).query(Card.class).single();
    }

    public void onlineLimit(UUID account, BigDecimal limit) {
        jdbc.sql("update payment_card set single_limit=? where account_id=?").params(limit, account).update();
    }

    // Keep the account, PIN, purchase counters and any existing blocks.
    public void reissue(UUID account, String suffix) {
        jdbc.sql("""
                update payment_card set id=gen_random_uuid(), last_four=?, demo_number=default,
                    demo_code=lpad(((demo_code::integer+1+floor(random()*999)::integer)%1000)::text,3,'0'),
                    expires=((now() at time zone 'UTC')+interval '5 years')::date
                where account_id=? and single_limit is not null
                """).params(suffix, account).update();
    }

    public void enableCredit(UUID account) {
        jdbc.sql("update payment_card set credit_limit=50000 where account_id=?").param(account).update();
    }

    public void beginGrace(UUID account) {
        jdbc.sql("""
                update payment_card set grace_until=now()+interval '1320 hours'
                where account_id=? and credit_limit is not null and grace_until is null
                """).param(account).update();
    }

    public void clearGrace(UUID account) {
        jdbc.sql("update payment_card set grace_until=null where account_id=?").param(account).update();
    }

    public void limit(UUID account, BigDecimal limit) {
        jdbc.sql("update payment_card set daily_limit = :amount where account_id = :account")
                .param("amount", limit).param("account", account).update();
    }

    public void setFrozen(UUID account, boolean frozen) {
        jdbc.sql("update payment_card set frozen = ? where account_id = ?").params(frozen, account).update();
    }
}
