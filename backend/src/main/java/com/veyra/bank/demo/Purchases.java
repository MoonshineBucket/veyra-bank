package com.veyra.bank.demo;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
class Purchases {
    private final Customers customers;
    private final WalletAccounts accounts;
    private final Cards cards;
    private final Ledger ledger;
    private final Bookings bookings;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    enum Action { REFUND, DISPUTE }
    record Request(@NotNull Action action, @Size(max = 250) String reason) {}
    record Claim(UUID purchaseId, String description, String amount, String currency, String status,
                 String reason, UUID refundId) {}
    private record Payment(UUID sourceId, UUID destinationId, BigDecimal amount, String currency,
                           String description, BigDecimal bonusDelta) {}

    List<Claim> list(UUID owner) {
        return jdbc.sql("""
                select purchase_id, description, amount::text as amount, currency, status, reason, refund_id
                from purchase_case c join ledger_transfer t on t.id=c.purchase_id
                where c.owner_id=? order by c.created_at desc
                """).param(owner).query(Claim.class).list();
    }

    private Payment purchase(UUID owner, UUID id) {
        return jdbc.sql("""
                select source_id,destination_id,amount,currency,description,bonus_delta
                from ledger_transfer where id=? and requested_by=? and is_purchase
                """).params(id, owner).query(Payment.class).optional()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "operation_not_found"));
    }

    @PostMapping("/api/v1/purchases/{id}")
    @Transactional
    @ResponseStatus(NO_CONTENT)
    void submit(Principal user, @PathVariable UUID id, @Valid @RequestBody Request request) {
        var owner = UUID.fromString(user.getName());
        customers.lockForRequest(owner);
        var payment = purchase(owner, id);
        boolean dispute = request.action() == Action.DISPUTE;
        if (dispute && (request.reason() == null || request.reason().isBlank()))
            throw new ResponseStatusException(BAD_REQUEST, "reason_required");
        if (jdbc.sql("""
                insert into purchase_case(purchase_id,owner_id,reason,status)
                values (?,?,nullif(?,''),'OPEN') on conflict do nothing
                """).params(id, owner, dispute ? request.reason().strip() : "").update() == 0) {
            var existing = list(owner).stream().filter(c -> c.purchaseId().equals(id)).findFirst().orElseThrow();
            if (dispute ? request.reason().strip().equals(existing.reason()) : existing.reason() == null) return;
            throw new ResponseStatusException(CONFLICT, "case_exists");
        }
        if (dispute) events.publishEvent(new WalletChanged(owner, "Спор открыт · " + payment.description()));
        else refund(owner, id, payment);
    }

    // Only the role-protected Admin controller can decide a dispute. It already holds the customer lock.
    void decide(UUID owner, UUID id, boolean approved) {
        if (id == null || !jdbc.sql("""
                select exists(select 1 from purchase_case where owner_id=? and purchase_id=? and status='OPEN')
                """).params(owner, id).query(Boolean.class).single())
            throw new ResponseStatusException(CONFLICT, "case_closed");
        var payment = purchase(owner, id);
        if (approved) refund(owner, id, payment);
        else {
            jdbc.sql("update purchase_case set status='DECLINED' where purchase_id=?").param(id).update();
            events.publishEvent(new WalletChanged(owner, "Спор отклонён · " + payment.description()));
        }
    }

    private void refund(UUID owner, UUID id, Payment payment) {
        accounts.lockPair(payment.sourceId(), payment.destinationId());
        var refund = UUID.randomUUID();
        var reverse = new Bookings.Booking(refund, payment.destinationId(), payment.sourceId(),
                payment.amount(), "Возврат · " + payment.description());
        bookings.book(owner, UUID.randomUUID(), reverse, 0, payment.bonusDelta().negate());
        jdbc.sql("update purchase_case set status='REFUNDED',refund_id=? where purchase_id=?")
                .params(refund, id).update();
        if (accounts.isCredit(payment.sourceId()) && ledger.statementFor(payment.sourceId(), 1).balance().signum() >= 0)
            cards.clearGrace(payment.sourceId());
        events.publishEvent(new WalletChanged(owner, reverse.description(), payment.amount(), payment.currency()));
    }
}
