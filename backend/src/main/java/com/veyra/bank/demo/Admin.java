package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Cards;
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

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
class Admin {
    private final JdbcClient jdbc;
    private final Customers customers;
    private final WalletAccounts accounts;
    private final Cards cards;
    private final Ledger ledger;
    private final Support support;
    private final Purchases purchases;
    private final ApplicationEventPublisher events;

    record Client(UUID id, String username, String displayName, boolean paymentsPaused, boolean waiting) {}
    record Summary(Account account, String balance, boolean bankHold, List<Operation> operations) {}
    record Audit(String username, String action, UUID target, OffsetDateTime createdAt) {}
    record File(Client client, List<Summary> accounts, List<Support.Message> messages, List<Audit> audit,
                List<Purchases.Claim> claims) {}
    enum Action { PAUSE, RESUME, HOLD, RELEASE, REVIEW, REPLY, APPROVE, DECLINE }
    record Change(@NotNull Action action, UUID target, @Size(max = 600) String text) {}

    private static final String CLIENTS = """
            select c.id, username, display_name, payments_paused,
                   (pending or coalesce(m.sender<>'OPERATOR',false)) as waiting
            from customer c cross join lateral (
                select exists(select 1 from purchase_case where owner_id=c.id and status='OPEN') as pending
            ) claims left join lateral (
                select id,sender from support_message where owner_id=c.id order by id desc limit 1
            ) m on true where not c.is_admin and (username is not null or m.id is not null
                or exists(select 1 from purchase_case where owner_id=c.id and reason is not null))
            """;

    @GetMapping
    List<Client> clients() {
        return jdbc.sql(CLIENTS + " order by waiting desc, m.id desc nulls last, c.created_at desc limit 100")
                .query(Client.class).list();
    }

    private Client client(UUID id) {
        return jdbc.sql(CLIENTS + " and c.id=?").param(id).query(Client.class).optional()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "customer_not_found"));
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    File view(@PathVariable UUID id) {
        var client = client(id);
        var summaries = accounts.forOwner(id).stream().map(a -> {
            var statement = ledger.statementFor(a.id(), 10);
            return new Summary(a, statement.balance().toPlainString(), cards.forAccount(a.id()).bankHold(),
                    statement.entries().stream().map(Operation::from).toList());
        }).toList();
        var audit = jdbc.sql("""
                select username, action, target, a.created_at from staff_audit a join customer c on c.id=a.actor
                where customer_id=? order by a.id desc limit 30
                """).param(id).query(Audit.class).list();
        return new File(client, summaries, support.thread(id), audit, purchases.list(id));
    }

    @PostMapping("/{id}")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void change(Principal principal, @PathVariable UUID id, @Valid @RequestBody Change request) {
        var actor = UUID.fromString(principal.getName());
        client(id);
        customers.lockForRequest(id);
        var target = request.target();
        var notice = switch (request.action()) {
            case PAUSE, RESUME -> {
                boolean paused = request.action() == Action.PAUSE;
                jdbc.sql("update customer set payments_paused=? where id=?").params(paused, id).update();
                target = id;
                yield paused ? "Банк приостановил операции" : "Операции снова доступны";
            }
            case HOLD, RELEASE -> {
                if (target == null || !accounts.owns(id, target))
                    throw new ResponseStatusException(NOT_FOUND, "account_not_found");
                boolean hold = request.action() == Action.HOLD;
                jdbc.sql("update payment_card set bank_hold=? where account_id=?").params(hold, target).update();
                yield hold ? "Банк заблокировал покупки по карте" : "Банк снял блокировку карты";
            }
            case APPROVE, DECLINE -> {
                purchases.decide(id, target, request.action() == Action.APPROVE);
                yield null;
            }
            case REVIEW -> {
                if (target == null || !jdbc.sql("""
                        select exists(select 1 from ledger_transfer t join bank_account a
                        on a.id in (t.source_id,t.destination_id) where t.id=? and a.owner_id=?)
                        """).params(target, id).query(Boolean.class).single())
                    throw new ResponseStatusException(NOT_FOUND, "operation_not_found");
                yield null;
            }
            case REPLY -> {
                if (request.text() == null || request.text().isBlank())
                    throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
                support.append(id, "OPERATOR", request.text());
                target = id;
                yield "Поддержка ответила в чате";
            }
        };
        jdbc.sql("insert into staff_audit(actor,customer_id,action,target) values (?,?,?,?)")
                .params(actor, id, request.action().name(), target).update();
        if (notice != null) events.publishEvent(new WalletChanged(id, notice));
    }
}
