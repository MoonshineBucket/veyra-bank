package com.veyra.bank.card;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Service
@Profile("demo")
@RequiredArgsConstructor
public class CardPins {
    private final JdbcClient jdbc;
    private final PasswordEncoder passwords;
    private final PlatformTransactionManager transactions;

    private record Gate(String hash, boolean locked, int failures) {}
    public record Details(String number, String expiry, String code) {}

    // Called after ownership check and customer lock, before locking accounts/cards.
    // Failed attempts must survive rollback of a denied purchase.
    public void verify(UUID account, String pin) {
        var isolated = new TransactionTemplate(transactions);
        isolated.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        var failure = isolated.execute(tx -> check(account, pin));
        if (failure != null)
            throw new ResponseStatusException(failure.equals("pin_locked") ? TOO_MANY_REQUESTS : FORBIDDEN, failure);
    }

    private String check(UUID account, String pin) {
        var gate = jdbc.sql("""
                select pin_hash as hash, coalesce(pin_blocked_until>now(),false) as locked, pin_failures as failures
                from payment_card where account_id=? for update
                """).param(account).query(Gate.class).single();
        if (gate.hash() == null) return null;
        if (gate.locked()) return "pin_locked";
        if (pin == null || pin.isBlank()) return "pin_required";
        if (!passwords.matches(pin, gate.hash())) {
            boolean lock = gate.failures() >= 2;
            jdbc.sql("""
                    update payment_card set pin_failures=?, pin_blocked_until=case when ? then now()+interval '5 minutes' end
                    where account_id=?
                    """).params(lock ? 0 : gate.failures() + 1, lock, account).update();
            return lock ? "pin_locked" : "pin_invalid";
        }
        jdbc.sql("update payment_card set pin_failures=0,pin_blocked_until=null where account_id=?").param(account).update();
        return null;
    }

    public void change(UUID account, String oldPin, String pin) {
        verify(account, oldPin);
        jdbc.sql("update payment_card set pin_hash=? where account_id=?").params(passwords.encode(pin), account).update();
    }

    public Details details(UUID account, String pin) {
        verify(account, pin);
        // Deliberately non-payment identifiers. No real card network or processor.
        return jdbc.sql("""
                select '0000'||lpad(demo_number::text,8,'0')||last_four as number,
                       to_char(expires,'MM/YY') as expiry, demo_code as code
                from payment_card where account_id=?
                """).param(account).query(Details.class).single();
    }
}
