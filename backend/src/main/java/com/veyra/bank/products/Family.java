package com.veyra.bank.products;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
public class Family {
    private final Customers customers;
    private final WalletAccounts accounts;
    private final Ledger ledger;
    private final Bookings bookings;
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final ApplicationEventPublisher events;

    public record Invite(UUID id, String username) {}
    public record Member(String username, boolean accepted, boolean owner) {}
    public record Entry(String username, String kind, String category, String amount, OffsetDateTime bookedAt) {}
    public record Account(UUID id, boolean owner, String balance, String budget, String spent,
                          List<Member> members, List<Entry> history) {}
    public record Overview(Account account, List<Invite> invites) {}
    enum Action { CREATE, INVITE, ACCEPT, DECLINE, REMOVE, LEAVE, LIMIT, FUND, SPEND, WITHDRAW }
    record Command(@NotNull Action action, UUID id, @Size(max = 24) String username,
                   @Pattern(regexp = "[0-9]{1,7}([.][0-9]{1,2})?") String amount,
                   @Size(max = 30) String category) {}
    private record Group(UUID id, UUID ownerId, BigDecimal monthlyLimit) {}
    private static final List<String> CATEGORIES = List.of("Продукты", "Транспорт", "Дом", "Досуг", "Здоровье");

    private BigDecimal spent(UUID group) {
        return jdbc.sql("""
                select coalesce(sum(t.amount),0.00) from family_entry e join ledger_transfer t on t.id=e.transfer_id
                where e.family_id=? and e.kind='SPEND' and t.booked_at>=date_trunc('month',now(),'UTC')
                """).param(group).query(BigDecimal.class).single();
    }

    private List<Member> members(UUID id) {
        return jdbc.sql("""
                select username, accepted, c.id=f.owner_id as owner from family_member m
                join customer c on m.customer_id=c.id join family_account f on f.id=m.family_id
                where family_id=? order by owner desc,accepted desc,username
                """).param(id).query(Member.class).list();
    }

    private Account view(Group group, UUID actor) {
        var items = jdbc.sql("""
                select username,e.kind,e.category,t.amount::text as amount,t.booked_at
                from family_entry e join ledger_transfer t on t.id=e.transfer_id join customer c on c.id=e.actor
                where e.family_id=? order by t.booked_at desc limit 20
                """).param(group.id()).query(Entry.class).list();
        return new Account(group.id(), group.ownerId().equals(actor),
                ledger.statementFor(group.id(), 1).balance().toPlainString(), group.monthlyLimit().toPlainString(),
                spent(group.id()).toPlainString(), members(group.id()), items);
    }

    public Overview overview(UUID actor) {
        var invites = jdbc.sql("""
                select f.id,c.username from family_member m join family_account f on f.id=m.family_id
                join customer c on c.id=f.owner_id where m.customer_id=? and not m.accepted order by c.username
                """).param(actor).query(Invite.class).list();
        var group = jdbc.sql("""
                select f.* from family_account f join family_member m on f.id=m.family_id
                where m.customer_id=? and m.accepted
                """).param(actor).query(Group.class).optional();
        return new Overview(group.map(g -> view(g, actor)).orElse(null), invites);
    }

    private boolean joined(UUID user) {
        return jdbc.sql("select exists(select 1 from family_member where customer_id=? and accepted)")
                .param(user).query(Boolean.class).single();
    }

    @PostMapping("/api/v1/family")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void apply(Principal principal, @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Command command) {
        var actor = UUID.fromString(principal.getName());
        customers.lockForRequest(actor);
        if (customers.get(actor).guest()) throw new ResponseStatusException(FORBIDDEN, "login_required");
        var payload = json.writeValueAsString(command);
        if (jdbc.sql("""
                insert into family_request(actor,request_key,payload) values (?,?,?::jsonb) on conflict do nothing
                """).params(actor, key, payload).update() == 0) {
            if (!jdbc.sql("select payload=?::jsonb from family_request where actor=? and request_key=?")
                    .params(payload, actor, key).query(Boolean.class).single())
                throw new ResponseStatusException(CONFLICT, "key_reused");
            return;
        }
        if (command.action() == Action.CREATE) {
            if (joined(actor)) throw new ResponseStatusException(CONFLICT, "already_joined");
            var id = accounts.openReserve("Общий счёт");
            jdbc.sql("insert into family_account values (?,?,?)").params(id, actor, amount(command)).update();
            jdbc.sql("insert into family_member values (?,?,true)").params(id, actor).update();
            events.publishEvent(new WalletChanged(actor, "Открыт общий счёт"));
            return;
        }
        if (command.id() == null) throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        // All members serialize on the same row, including invitations, budget edits and spending.
        var group = jdbc.sql("select * from family_account where id=? for update")
                .param(command.id()).query(Group.class).optional().orElseThrow(Family::denied);
        boolean accepted = jdbc.sql("select accepted from family_member where customer_id=? and family_id=?")
                .params(actor, group.id()).query(Boolean.class).optional().orElseThrow(Family::denied);
        if (!accepted) {
            switch (command.action()) {
                case ACCEPT -> {
                    if (joined(actor)) throw new ResponseStatusException(CONFLICT, "already_joined");
                    jdbc.sql("update family_member set accepted=true where customer_id=? and family_id=?")
                            .params(actor, group.id()).update();
                    notifyMembers(group.id(), "К общему счёту присоединился участник");
                }
                case DECLINE -> remove(group.id(), actor);
                default -> throw denied();
            }
            return;
        }

        boolean owner = actor.equals(group.ownerId());
        switch (command.action()) {
            case FUND, SPEND, WITHDRAW -> {
                if (command.action() == Action.WITHDRAW && !owner) throw denied();
                move(actor, group, command);
            }
            case LIMIT -> {
                if (!owner) throw denied();
                var budget = amount(command);
                if (budget.compareTo(spent(group.id())) < 0)
                    throw new ResponseStatusException(CONFLICT, "family_limit");
                jdbc.sql("update family_account set monthly_limit=? where id=?").params(budget, group.id()).update();
                notifyMembers(group.id(), "Семейный бюджет изменён");
            }
            case LEAVE -> {
                if (owner) throw denied();
                remove(group.id(), actor);
            }
            case INVITE, REMOVE -> {
                if (!owner || command.username() == null) throw denied();
                var user = customers.registeredId(command.username().strip().toLowerCase(Locale.ROOT))
                        .filter(u -> !u.equals(actor)).orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "recipient_not_found"));
                if (command.action() == Action.REMOVE) remove(group.id(), user);
                else {
                    if (members(group.id()).size() >= 6) throw new ResponseStatusException(CONFLICT, "family_full");
                    if (jdbc.sql("insert into family_member values (?,?,false) on conflict do nothing")
                            .params(group.id(), user).update() == 0)
                        throw new ResponseStatusException(CONFLICT, "already_invited");
                    events.publishEvent(new WalletChanged(user, "Приглашение на общий счёт"));
                    notifyMembers(group.id(), "Приглашение отправлено");
                }
            }
            default -> throw denied();
        }
    }

    private void remove(UUID id, UUID user) {
        if (jdbc.sql("delete from family_member where family_id=? and customer_id=?")
                .params(id, user).update() == 0) throw denied();
        events.publishEvent(new WalletChanged(user, "Доступ к общему счёту закрыт"));
        notifyMembers(id, "Список участников общего счёта изменён");
    }

    private void move(UUID actor, Group group, Command command) {
        if (customers.paused(actor) || customers.paused(group.ownerId()))
            throw new ResponseStatusException(FORBIDDEN, "payments_paused");
        var amount = amount(command);
        var primary = accounts.current(actor).orElseThrow();
        var source = group.id();
        var target = primary;
        String label = "Вывод с общего счёта";
        if (command.action() == Action.FUND) {
            source = primary;
            target = group.id();
            label = "Пополнение общего счёта";
        } else if (command.action() == Action.SPEND) {
            if (command.category() == null || !CATEGORIES.contains(command.category()))
                throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
            if (spent(group.id()).add(amount).compareTo(group.monthlyLimit()) > 0)
                throw new ResponseStatusException(CONFLICT, "family_limit");
            target = Exchange.settlement("RUB");
            label = command.category();
        }
        accounts.lockPair(source, target);
        if (ledger.statementFor(source, 1).balance().compareTo(amount) < 0)
            throw new ResponseStatusException(CONFLICT, "insufficient_funds");
        var id = UUID.randomUUID();
        bookings.book(actor, UUID.randomUUID(), new Bookings.Booking(id, source, target, amount, label), 0, BigDecimal.ZERO);
        jdbc.sql("insert into family_entry values (?,?,?,?,?)")
                .params(id, group.id(), actor, command.action().name(), label).update();
        notifyMembers(group.id(), "Общий счёт · " + label + " · " + amount.toPlainString() + " ₽");
    }

    private void notifyMembers(UUID id, String notice) {
        jdbc.sql("select customer_id from family_member where family_id=? and accepted")
                .param(id).query(UUID.class).list().forEach(member -> events.publishEvent(new WalletChanged(member, notice)));
    }

    private static BigDecimal amount(Command command) {
        if (command.amount() == null) throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        var amount = new BigDecimal(command.amount()).setScale(2);
        if (amount.signum() <= 0 || amount.compareTo(BigDecimal.valueOf(1_000_000)) > 0)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        return amount;
    }

    private static ResponseStatusException denied() {
        return new ResponseStatusException(FORBIDDEN, "family_access");
    }
}
