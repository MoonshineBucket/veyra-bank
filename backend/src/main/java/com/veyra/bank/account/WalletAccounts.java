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

    public enum Kind { CURRENT, SAVINGS, FOREIGN, EXTRA, CREDIT }

    public UUID open(UUID owner, Kind kind, String name) {
        return open(owner, kind, name, "RUB");
    }

    public UUID open(UUID owner, Kind kind, String name, String currency) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into bank_account (id, name, currency, owner_id, kind) values (?, ?, ?, ?, ?)")
                .params(id, name, currency, owner, kind.name()).update();
        return id;
    }

    public List<Account> forOwner(UUID owner) {
        return jdbc.sql("""
                select id, name, currency from bank_account where owner_id = ?
                order by case kind when 'CURRENT' then 0 when 'SAVINGS' then 1 when 'FOREIGN' then 2 else 3 end,
                    case when kind = 'FOREIGN' then currency end desc, opened_at, id
                """)
                .param(owner).query(Account.class).list();
    }

    public Optional<UUID> current(UUID owner) {
        return jdbc.sql("select id from bank_account where owner_id = ? and kind = 'CURRENT'")
                .param(owner).query(UUID.class).optional();
    }

    public boolean isCredit(UUID id) {
        return jdbc.sql("select exists(select 1 from bank_account where id=? and kind='CREDIT')")
                .param(id).query(Boolean.class).single();
    }

    public boolean owns(UUID owner, UUID id) {
        return jdbc.sql("select exists(select 1 from bank_account where owner_id = ? and id = ?)")
                .params(owner, id).query(Boolean.class).single();
    }

    public UUID openReserve(String name) {
        return jdbc.sql("insert into bank_account (id,name,currency) values (gen_random_uuid(),?,'RUB') returning id")
                .param(name).query(UUID.class).single();
    }

    public Optional<UUID> owner(UUID id) {
        return jdbc.sql("select owner_id from bank_account where id=? and owner_id is not null")
                .param(id).query(UUID.class).optional();
    }

    public void lockPair(UUID source, UUID destination) {
        // Use the same order for opposing transfers. The following balance query sees committed debits.
        jdbc.sql("select id from bank_account where id in (?, ?) order by id for no key update")
                .params(source, destination).query(UUID.class).list();
    }
}
