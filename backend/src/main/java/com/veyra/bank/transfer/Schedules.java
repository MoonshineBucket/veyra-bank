package com.veyra.bank.transfer;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.transfer.TransferController.Kind;
import com.veyra.bank.transfer.TransferController.Request;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@EnableScheduling
@RequiredArgsConstructor
@Slf4j
public class Schedules {

    private final TransferService transfers;
    private final Customers customers;
    private final ApplicationEventPublisher events;
    private final JdbcClient jdbc;
    private final TransactionTemplate transactions;

    public enum Frequency { ONCE, WEEKLY, MONTHLY }

    public record Plan(UUID id, UUID accountId, UUID destinationId, String username, String amount,
                       OffsetDateTime firstDue, OffsetDateTime nextDue, Frequency frequency,
                       String status, String failure) {
        Request order() {
            return new Request(username == null ? Kind.OWN : Kind.USER, accountId, destinationId, username,
                    amount, null, null, null, null, null, null);
        }

        // Anchor to the first day of payment, so Jan 31 → Feb 28 → Mar 31.
        OffsetDateTime following(OffsetDateTime now) {
            var next = nextDue;
            do {
                if (frequency == Frequency.WEEKLY) next = next.plusWeeks(1);
                else {
                    next = next.plusMonths(1);
                    next = next.withDayOfMonth(Math.min(firstDue.getDayOfMonth(), next.toLocalDate().lengthOfMonth()));
                }
            } while (!next.isAfter(now));
            return next;
        }
    }

    private static final String SELECT = """
            select id, account_id, destination_id, username, amount::text as amount,
                   first_due, next_due, frequency, status, failure from scheduled_transfer
            """;

    public List<Plan> list(UUID owner) {
        return jdbc.sql(SELECT + """
                 where owner_id=? and status <> 'CANCELLED'
                 order by (status='ACTIVE') desc, case when status='ACTIVE' then next_due end, next_due desc
                 limit 40
                """).param(owner).query(Plan.class).list();
    }

    record Draft(@Valid @NotNull Request order, @NotNull OffsetDateTime firstDue, @NotNull Frequency frequency) {}

    @PostMapping("/api/v1/schedules")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void schedule(Principal principal, @RequestHeader("Idempotency-Key") UUID id, @Valid @RequestBody Draft draft) {
        var owner = UUID.fromString(principal.getName());
        customers.lockForRequest(owner);
        var order = draft.order();
        if (order.kind() != Kind.OWN && order.kind() != Kind.USER)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        var amount = transfers.validateTemplate(owner, order);
        var username = order.username() == null ? null : order.username().toLowerCase(Locale.ROOT);
        var first = draft.firstDue().withOffsetSameInstant(ZoneOffset.UTC).withNano(0);
        var previous = jdbc.sql(SELECT + " where id=? and owner_id=?").params(id, owner).query(Plan.class).optional();
        if (previous.isPresent()) {
            var p = previous.get();
            var normalized = new Request(order.kind(), order.accountId(), order.destinationId(), username,
                    amount.toPlainString(), null, null, null, null, null, null);
            if (!p.order().equals(normalized) || !p.firstDue().isEqual(first) || p.frequency() != draft.frequency())
                throw new ResponseStatusException(CONFLICT, "key_reused");
            return;
        }
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        if (!first.isAfter(now) || first.isAfter(now.plusYears(2)))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_date");
        if (list(owner).stream().filter(p -> p.status().equals("ACTIVE")).count() >= 20)
            throw new ResponseStatusException(CONFLICT, "schedule_limit");
        int count = jdbc.sql("""
                insert into scheduled_transfer (id, owner_id, account_id, destination_id, username,
                                                amount, first_due, next_due, frequency)
                values (:id,:owner,:source,:target,:username,:amount,:due,:due,:frequency)
                on conflict do nothing
                """).param("id", id).param("owner", owner).param("source", order.accountId())
                .param("target", order.destinationId()).param("username", username)
                .param("amount", amount).param("due", first).param("frequency", draft.frequency().name()).update();
        if (count != 1) throw new ResponseStatusException(CONFLICT, "key_reused");
        events.publishEvent(new WalletChanged(owner));
    }

    @DeleteMapping("/api/v1/schedules/{id}")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void cancel(Principal principal, @PathVariable UUID id) {
        var owner = UUID.fromString(principal.getName());
        int count = jdbc.sql("""
                update scheduled_transfer set status='CANCELLED' where owner_id=? and id=? and status='ACTIVE'
                """).params(owner, id).update();
        if (count == 0) throw new ResponseStatusException(CONFLICT, "schedule_closed");
        events.publishEvent(new WalletChanged(owner));
    }

    @Scheduled(fixedDelayString = "${veyra.schedule.interval:30000}")
    public void processDue() {
        var due = jdbc.sql("""
                select id from scheduled_transfer where status='ACTIVE' and next_due <= now()
                order by next_due limit 50
                """).query(UUID.class).list();
        for (var id : due) {
            try {
                transactions.executeWithoutResult(tx -> process(id));
            } catch (RuntimeException error) {
                log.warn("Scheduled transfer rolled back, will retry", error);
            }
        }
    }

    private void process(UUID id) {
        var selected = jdbc.sql(SELECT + """
                 where id=? and status='ACTIVE' and next_due <= now() for update skip locked
                """).param(id).query(Plan.class).optional();
        if (selected.isEmpty()) return;
        var plan = selected.get();
        var owner = jdbc.sql("select owner_id from scheduled_transfer where id=?").param(id).query(UUID.class).single();
        try {
            // Posting and advancing this schedule commit together, including after a server restart.
            transfers.execute(owner, UUID.randomUUID(), plan.order());
        } catch (ResponseStatusException rejected) {
            jdbc.sql("update scheduled_transfer set status='FAILED', failure=? where id=?")
                    .params(rejected.getReason(), id).update();
            events.publishEvent(new WalletChanged(owner, "Запланированный перевод не выполнен"));
            return;
        }
        if (plan.frequency() == Frequency.ONCE) {
            jdbc.sql("update scheduled_transfer set status='DONE' where id=?").param(id).update();
        } else {
            jdbc.sql("update scheduled_transfer set next_due=? where id=?")
                    .params(plan.following(OffsetDateTime.now(ZoneOffset.UTC)), id).update();
        }
    }
}
