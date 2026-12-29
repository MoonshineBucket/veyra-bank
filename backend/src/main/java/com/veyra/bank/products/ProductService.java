package com.veyra.bank.products;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Card;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Bookings.Booking;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.products.ProductController.Command;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@Service
@RequiredArgsConstructor
class ProductService {

    private final Customers customers;
    private final WalletAccounts accounts;
    private final Cards cards;
    private final Ledger ledger;
    private final Bookings bookings;
    private final Plans plans;
    private final Loans loans;
    private final Market market;
    private final Bills bills;
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final ApplicationEventPublisher events;

    @Transactional
    public UUID apply(UUID owner, UUID key, Command command) {
        customers.lockForRequest(owner);
        var payload = json.writeValueAsString(command);
        var saved = jdbc.sql("""
                select result_id, jsonb_strip_nulls(payload)=jsonb_strip_nulls(cast(? as jsonb)) as matches from product_request
                where customer_id=? and request_key=?
                """).params(payload, owner, key).query((rs, i) -> {
            if (!rs.getBoolean("matches")) throw new ResponseStatusException(CONFLICT, "key_reused");
            return rs.getObject("result_id", UUID.class);
        }).optional();
        if (saved.isPresent()) return saved.get();
        if (customers.paused(owner) && command.action() != ProductController.Action.CANCEL
                && command.action() != ProductController.Action.PAUSE)
            throw new ResponseStatusException(FORBIDDEN, "payments_paused");
        var primary = accounts.current(owner).orElseThrow();
        // Product commands and /transfers have independent idempotency namespaces.
        var bookingKey = UUID.randomUUID();
        UUID result = switch (command.action()) {
            case BUY, SELL -> market.trade(owner, command, amount(command));
            case BILL, SUBSCRIBE -> bills.create(owner, command, amount(command));
            case PAUSE, RESUME, CANCEL -> bills.change(owner, command);
            case ISSUE, CREDIT, ONLINE -> issue(owner, command);
            case REISSUE, ONLINE_LIMIT -> changeOnline(owner, command);
            case PAY_CARD -> payCard(owner, primary, bookingKey, command);
            case LOAN -> {
                var value = amount(command);
                var id = loans.open(owner, value, command.months());
                var source = Exchange.settlement("RUB");
                accounts.lockPair(source, primary);
                bookings.book(owner, bookingKey, new Booking(UUID.randomUUID(), source, primary, value,
                        "Выдача кредита"), 0, BigDecimal.ZERO);
                yield id;
            }
            case PAY_LOAN -> {
                var value = loans.pay(owner, command.planId(), command.installment());
                fund(owner, primary, Exchange.settlement("RUB"), bookingKey, value, "Платёж по кредиту");
                yield command.planId();
            }
            case GOAL, DEPOSIT -> open(owner, primary, bookingKey, command);
            case SAVE, CLOSE -> changePlan(owner, primary, bookingKey, command);
            case REDEEM -> redeem(owner, primary, bookingKey);
        };
        jdbc.sql("insert into product_request (customer_id, request_key, payload, result_id) values (?, ?, cast(? as jsonb), ?)")
                .params(owner, key, payload, result).update();
        events.publishEvent(new WalletChanged(owner, switch (command.action()) {
            case BUY -> "Акции куплены";
            case SELL -> "Акции проданы";
            case BILL -> "Услуга оплачена";
            case SUBSCRIBE -> "Подписка оформлена";
            case PAUSE -> "Подписка приостановлена";
            case RESUME -> "Подписка возобновлена";
            case CANCEL -> "Подписка отменена";
            case ISSUE -> "Выпущена виртуальная карта";
            case ONLINE -> "Выпущена интернет-карта";
            case ONLINE_LIMIT -> "Изменён лимит интернет-карты";
            case REISSUE -> "Интернет-карта перевыпущена";
            case CREDIT -> "Выпущена кредитная карта";
            case PAY_CARD -> "Внесён платёж по кредитной карте";
            case LOAN -> "Кредит зачислен на основной счёт";
            case PAY_LOAN -> "Внесён платёж по кредиту";
            case GOAL -> "Создана цель";
            case DEPOSIT -> "Открыт вклад";
            case SAVE -> "Цель пополнена";
            case CLOSE -> "Сбережения возвращены на счёт";
            case REDEEM -> "Кешбэк зачислен на счёт";
        }));
        return result;
    }

    private UUID issue(UUID owner, Command request) {
        boolean credit = request.action() == ProductController.Action.CREDIT;
        if (!credit && (request.currency() == null || !Exchange.RATES.containsKey(request.currency()) || request.design() == null))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        var existing = accounts.forOwner(owner);
        if (credit && existing.stream().anyMatch(a -> accounts.isCredit(a.id())))
            throw new ResponseStatusException(CONFLICT, "credit_active");
        if (existing.size() >= 10) throw new ResponseStatusException(CONFLICT, "too_many_cards");
        String suffix = nextSuffix(owner);
        boolean online = request.action() == ProductController.Action.ONLINE;
        var account = credit ? accounts.open(owner, WalletAccounts.Kind.CREDIT, "Кредитная карта")
                : accounts.open(owner, WalletAccounts.Kind.EXTRA, online ? "Интернет-карта" : "Карта • " + suffix, request.currency());
        cards.issue(account, suffix, credit ? Card.Design.SUNSET : request.design());
        if (credit) cards.enableCredit(account);
        if (online) cards.onlineLimit(account, amount(request));
        return account;
    }

    private UUID changeOnline(UUID owner, Command request) {
        var card = accounts.forOwner(owner).stream().map(a -> cards.forAccount(a.id()))
                .filter(c -> c.id().equals(request.planId()) && c.singleLimit() != null).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "online_card_not_found"));
        if (request.action() == ProductController.Action.REISSUE)
            cards.reissue(card.accountId(), nextSuffix(owner));
        else cards.onlineLimit(card.accountId(), amount(request));
        return card.accountId();
    }

    private String nextSuffix(UUID owner) {
        var used = accounts.forOwner(owner).stream().map(account -> cards.forAccount(account.id()).lastFour()).toList();
        String suffix;
        do {
            suffix = String.valueOf(ThreadLocalRandom.current().nextInt(1000, 10000));
        } while (used.contains(suffix));
        return suffix;
    }

    private UUID payCard(UUID owner, UUID primary, UUID key, Command command) {
        var card = command.planId();
        if (card == null || !accounts.owns(owner, card) || !accounts.isCredit(card))
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        var payment = amount(command);
        var debt = ledger.statementFor(card).balance().negate();
        if (payment.compareTo(debt) > 0) throw new ResponseStatusException(CONFLICT, "overpayment");
        fund(owner, primary, card, key, payment, "Погашение кредитной карты");
        if (payment.compareTo(debt) == 0) cards.clearGrace(card);
        return card;
    }

    private UUID open(UUID owner, UUID primary, UUID key, Command request) {
        var amount = amount(request);
        if (plans.active(owner).size() >= 8) throw new ResponseStatusException(CONFLICT, "too_many_plans");
        boolean deposit = request.action() == ProductController.Action.DEPOSIT;
        String title = deposit ? "Вклад на 30 дней" : request.title();
        if (title == null || title.isBlank()) throw new ResponseStatusException(BAD_REQUEST, "title_required");
        UUID reserve = accounts.openReserve(title.strip());
        plans.open(owner, reserve, title.strip(), amount, deposit);
        if (deposit) fund(owner, primary, reserve, key, amount, "Открытие вклада");
        return reserve;
    }

    private UUID changePlan(UUID owner, UUID primary, UUID key, Command request) {
        var plan = plans.active(owner).stream().filter(p -> p.id().equals(request.planId())).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "plan_not_found"));
        var balance = new BigDecimal(plan.balance());
        if (request.action() == ProductController.Action.SAVE) {
            var value = amount(request);
            if (plan.maturity() != null || balance.add(value).compareTo(new BigDecimal(plan.target())) > 0) {
                throw new ResponseStatusException(CONFLICT, "goal_exceeded");
            }
            fund(owner, primary, plan.id(), key, value, "Пополнение цели");
        } else {
            accounts.lockPair(primary, plan.id());
            if (balance.signum() > 0) {
                var label = plan.maturity() == null ? "Закрытие цели" : "Закрытие вклада";
                bookings.book(owner, key, new Booking(UUID.randomUUID(), plan.id(), primary, balance, label),
                        0, BigDecimal.ZERO);
            }
            if (plan.matured() && new BigDecimal(plan.interest()).signum() > 0) {
                bookings.creditInterest(primary, new BigDecimal(plan.interest()));
            }
            plans.close(plan.id());
        }
        return plan.id();
    }

    private void fund(UUID owner, UUID primary, UUID reserve, UUID key, BigDecimal amount, String label) {
        accounts.lockPair(primary, reserve);
        if (ledger.statementFor(primary).balance().compareTo(amount) < 0)
            throw new ResponseStatusException(CONFLICT, "insufficient_funds");
        bookings.book(owner, key, new Booking(UUID.randomUUID(), primary, reserve, amount, label),
                0, BigDecimal.ZERO);
    }

    private UUID redeem(UUID owner, UUID primary, UUID key) {
        var rewards = bookings.rewards(owner);
        if (rewards.signum() <= 0) throw new ResponseStatusException(CONFLICT, "no_rewards");
        var id = UUID.randomUUID();
        var source = Exchange.settlement("RUB");
        accounts.lockPair(source, primary);
        bookings.book(owner, key, new Booking(id, source, primary, rewards, "Кешбэк"), 0, rewards.negate());
        return id;
    }

    private BigDecimal amount(Command request) {
        if (request.amount() == null) throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        var value = new BigDecimal(request.amount()).setScale(2);
        if (value.signum() <= 0 || value.compareTo(BigDecimal.valueOf(1_000_000)) > 0)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        return value;
    }
}
