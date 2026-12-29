package com.veyra.bank.products;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.products.ProductController.Command;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Service
@Profile("demo")
@RequiredArgsConstructor
@Slf4j
public class Bills {
    private final Customers customers;
    private final JdbcClient jdbc;
    private final RublePayments payments;
    private final ApplicationEventPublisher events;
    private final TransactionTemplate transactions;

    private static final Map<String, String> SERVICES = Map.of(
            "MOBILE", "Мобильная связь", "INTERNET", "Интернет", "UTILITIES", "ЖКХ");
    private static final String SELECT = """
            select id, service, reference, amount::text as amount, started, next_due, reminded, status
            from recurring_bill where owner_id=? and status<>'CANCELLED'
            """;

    public record Bill(UUID id, String service, String reference, String amount, LocalDate started,
                       LocalDate nextDue, boolean reminded, String status) {}
    private record Due(UUID id, UUID ownerId) {}

    public List<Bill> list(UUID owner) {
        return jdbc.sql(SELECT + " order by next_due,id").param(owner).query(Bill.class).list();
    }

    UUID create(UUID owner, Command request, BigDecimal amount) {
        if (request.code() == null || !SERVICES.containsKey(request.code()) ||
                request.reference() == null || !request.reference().matches("[0-9]{5,20}"))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_bill");
        if (request.action() == ProductController.Action.BILL)
            return payments.settle(owner, amount, SERVICES.get(request.code()));
        if (list(owner).size() >= 20) throw new ResponseStatusException(CONFLICT, "bill_limit");
        var today = LocalDate.now(ZoneOffset.UTC);
        var id = UUID.randomUUID();
        if (jdbc.sql("""
                insert into recurring_bill(id,owner_id,service,reference,amount,started,next_due,status)
                values (?,?,?,?,?,?,?,'ACTIVE') on conflict do nothing
                """).params(id, owner, request.code(), request.reference(), amount, today, today.plusMonths(1)).update() == 0)
            throw new ResponseStatusException(CONFLICT, "duplicate_bill");
        return id;
    }

    UUID change(UUID owner, Command request) {
        var bill = list(owner).stream().filter(b -> b.id().equals(request.planId())).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "bill_changed"));
        var today = LocalDate.now(ZoneOffset.UTC);
        var next = bill.nextDue();
        String status = switch (request.action()) {
            case CANCEL -> "CANCELLED";
            case PAUSE -> {
                if (!bill.status().equals("ACTIVE")) throw new ResponseStatusException(CONFLICT, "bill_changed");
                yield "PAUSED";
            }
            case RESUME -> {
                if (bill.status().equals("ACTIVE")) throw new ResponseStatusException(CONFLICT, "bill_changed");
                if (!next.isAfter(today)) next = following(bill.started(), today);
                yield "ACTIVE";
            }
            default -> throw new IllegalArgumentException();
        };
        jdbc.sql("update recurring_bill set status=?, next_due=?, reminded=reminded and next_due=? where id=?")
                .params(status, next, next, bill.id()).update();
        return bill.id();
    }

    // Preserve the original day of month after February. Never collect multiple missed periods at once.
    static LocalDate following(LocalDate start, LocalDate today) {
        var month = YearMonth.from(today);
        int day = start.getDayOfMonth();
        var due = month.atDay(Math.min(day, month.lengthOfMonth()));
        if (due.isAfter(today)) return due;
        month = month.plusMonths(1);
        return month.atDay(Math.min(day, month.lengthOfMonth()));
    }

    @Scheduled(fixedDelayString = "${veyra.schedule.interval:30000}")
    public void processDue() {
        var today = LocalDate.now(ZoneOffset.UTC);
        var due = jdbc.sql("""
                select id, owner_id from recurring_bill where status='ACTIVE'
                and (next_due<=? or (next_due=? and not reminded)) order by next_due,id limit 100
                """).params(today, today.plusDays(1)).query(Due.class).list();
        for (var item : due) {
            try {
                transactions.executeWithoutResult(tx -> process(item, today));
            } catch (RuntimeException error) {
                log.warn("Subscription rolled back, will retry", error);
            }
        }
    }

    private void process(Due item, LocalDate today) {
        var owner = item.ownerId();
        customers.lockForRequest(owner);
        var bill = jdbc.sql(SELECT + " and id=? and status='ACTIVE' for update skip locked")
                .params(owner, item.id()).query(Bill.class).optional().orElse(null);
        if (bill == null) return;
        var label = SERVICES.get(bill.service());
        var amount = new BigDecimal(bill.amount());
        if (bill.nextDue().isAfter(today)) {
            if (bill.nextDue().equals(today.plusDays(1)) && !bill.reminded()) {
                jdbc.sql("update recurring_bill set reminded=true where id=?").param(bill.id()).update();
                events.publishEvent(new WalletChanged(owner, "Завтра списание · " + label + " · " + bill.amount() + " ₽"));
            }
            return;
        }
        try {
            if (customers.paused(owner)) throw new ResponseStatusException(FORBIDDEN, "payments_paused");
            payments.settle(owner, amount, label);
        } catch (ResponseStatusException failure) {
            if (!"insufficient_funds".equals(failure.getReason()) && !"payments_paused".equals(failure.getReason()))
                throw failure;
            jdbc.sql("update recurring_bill set status='FAILED' where id=?").param(bill.id()).update();
            events.publishEvent(new WalletChanged(owner, "Списание не прошло · " + label + ". Подписка остановлена"));
            return;
        }
        jdbc.sql("update recurring_bill set next_due=?,reminded=false where id=?")
                .params(following(bill.started(), today), bill.id()).update();
        events.publishEvent(new WalletChanged(owner, "Подписка · " + label, amount.negate(), "RUB"));
    }
}
