package com.veyra.bank.transfer;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequestMapping("/api/v1/phone")
@RequiredArgsConstructor
class Phones {
    private final Customers customers;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    record NumberInput(@NotBlank @Size(max = 40) String phone, @Size(max = 16) String bank) {}
    record Recipient(String username, String displayName) {}

    private record External(String bank, String name, String phone, Recipient payee) {}
    private static final java.util.List<External> BANKS = java.util.List.of(
            new External("MAYAK", "Маяк Демо", "+70000000001", new Recipient("mayak01", "Мария К.")),
            new External("SEVER", "Север Демо", "+70000000002", new Recipient("sever02", "Артём М.")));

    private External external(String bank, String phone) {
        return BANKS.stream().filter(item -> item.bank().equals(bank) && item.phone().equals(phone))
                .findFirst().orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "phone_not_found"));
    }

    String route(String bank, String phone, String username) {
        var match = external(bank, normalize(phone));
        if (!match.payee().username().equals(username))
            throw new ResponseStatusException(CONFLICT, "phone_changed");
        return "СБП · " + match.name() + " · " + match.payee().displayName();
    }

    static String normalize(String value) {
        String n = value.replaceAll("[\\s\\p{Z}().‐‑-]", "");
        if (n.matches("[78][0-9]{10}")) n = "+7" + n.substring(1);
        if (n.matches("[0-9]{10}")) n = "+7" + n;
        if (!n.matches("[+][1-9][0-9]{7,14}") || (n.startsWith("+7") && n.length() != 12))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_phone");
        return n;
    }

    private UUID registered(Principal principal) {
        var owner = UUID.fromString(principal.getName());
        if (customers.get(owner).guest()) throw new ResponseStatusException(FORBIDDEN, "login_required");
        return owner;
    }

    @PutMapping
    @Transactional
    @ResponseStatus(NO_CONTENT)
    void bind(Principal principal, @Valid @RequestBody NumberInput body) {
        var owner = registered(principal);
        if (body.bank() != null) throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        customers.lockForRequest(owner);
        var phone = normalize(body.phone());
        jdbc.sql("delete from phone_alias where owner_id=?").param(owner).update();
        if (jdbc.sql("insert into phone_alias values (?,?) on conflict do nothing").params(owner, phone).update() == 0)
            throw new ResponseStatusException(CONFLICT, "phone_taken");
        events.publishEvent(new WalletChanged(owner, "Номер для переводов сохранён"));
    }

    @DeleteMapping
    @Transactional
    @ResponseStatus(NO_CONTENT)
    void clear(Principal principal) {
        var owner = registered(principal);
        customers.lockForRequest(owner);
        jdbc.sql("delete from phone_alias where owner_id=?").param(owner).update();
        events.publishEvent(new WalletChanged(owner));
    }

    @PostMapping("/resolve")
    Recipient resolve(Principal principal, @Valid @RequestBody NumberInput body) {
        var owner = registered(principal);
        var phone = normalize(body.phone());
        if (body.bank() != null) return external(body.bank(), phone).payee();
        // Count unsuccessful searches too. No contact list or searched numbers are stored.
        int attempts = jdbc.sql("""
                insert into phone_lookup(owner_id) values (?) on conflict(owner_id) do update set
                started_at=greatest(phone_lookup.started_at,date_trunc('minute',now())),
                attempts=case when phone_lookup.started_at < date_trunc('minute',now()) then 1
                              else phone_lookup.attempts+1 end returning attempts
                """).param(owner).query(Integer.class).single();
        if (attempts > 20) throw new ResponseStatusException(TOO_MANY_REQUESTS, "phone_limit");
        return jdbc.sql("""
                select username,display_name from phone_alias p join customer c on c.id=p.owner_id
                where p.phone=? and c.id<>? and not c.payments_paused
                """).params(phone, owner).query(Recipient.class).optional()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "phone_not_found"));
    }

    void verify(String phone, String username) {
        var matched = jdbc.sql("""
                select c.username from phone_alias p join customer c on c.id=p.owner_id
                where phone=? and not c.payments_paused for share of p
                """).param(normalize(phone)).query(String.class).optional();
        if (matched.isEmpty() || !matched.get().equalsIgnoreCase(username))
            throw new ResponseStatusException(CONFLICT, "phone_changed");
    }
}
