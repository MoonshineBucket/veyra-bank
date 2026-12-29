package com.veyra.bank.auth;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Customers {

    private final JdbcClient jdbc;

    public void lockForRequest(UUID customer) {
        jdbc.sql("select id from customer where id = ? for no key update")
                .param(customer).query(UUID.class).single();
    }

    public boolean paused(UUID owner) {
        return jdbc.sql("select payments_paused from customer where id=?").param(owner).query(Boolean.class).single();
    }

    public void customize(UUID id, String displayName, String avatar, boolean privateMode) {
        jdbc.sql("update customer set display_name = ?, avatar = ?, private_mode = ? where id = ?")
                .params(displayName, avatar, privateMode, id).update();
    }

    public Customer get(UUID id) {
        return jdbc.sql("""
                select id, username, display_name, avatar, private_mode, p.phone, is_admin as admin, payments_paused
                from customer left join phone_alias p on p.owner_id=id where id = ?
                """)
                .param(id).query(Customer.class).single();
    }

    public Optional<UUID> registeredId(String username) {
        return jdbc.sql("select id from customer where username = ?")
                .param(username).query(UUID.class).optional();
    }
}
