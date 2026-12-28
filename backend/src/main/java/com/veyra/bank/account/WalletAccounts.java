package com.veyra.bank.account;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class WalletAccounts {

    private final JdbcClient jdbc;

    public enum Kind { CURRENT, SAVINGS }

    public UUID open(UUID owner, Kind kind, String name) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into bank_account (id, name, currency, owner_id, kind) values (?, ?, 'RUB', ?, ?)")
                .params(id, name, owner, kind.name()).update();
        return id;
    }

    public List<Account> forOwner(UUID owner) {
        return jdbc.sql("select id, name, currency from bank_account where owner_id = ? order by kind")
                .param(owner).query(Account.class).list();
    }

    public Optional<UUID> current(UUID owner) {
        return jdbc.sql("select id from bank_account where owner_id = ? and kind = 'CURRENT'")
                .param(owner).query(UUID.class).optional();
    }

    public boolean owns(UUID owner, UUID id) {
        return jdbc.sql("select exists(select 1 from bank_account where owner_id = ? and id = ?)")
                .params(owner, id).query(Boolean.class).single();
    }

    public void lockPair(UUID source, UUID destination) {
        // Use the same order for opposing transfers. The following balance query sees committed debits.
        jdbc.sql("select id from bank_account where id in (?, ?) order by id for no key update")
                .params(source, destination).query(UUID.class).list();
    }
}
