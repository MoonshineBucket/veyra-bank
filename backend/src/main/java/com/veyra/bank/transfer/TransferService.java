package com.veyra.bank.transfer;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Cards;
import com.veyra.bank.card.CardPins;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Bookings.Booking;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.transfer.TransferController.Kind;
import com.veyra.bank.transfer.TransferController.Request;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Service
@Profile("demo")
@RequiredArgsConstructor
class TransferService {

    private final Cashback cashback;
    private final Customers customers;
    private final Phones phones;
    private final WalletAccounts accounts;
    private final Bookings bookings;
    private final Ledger ledger;
    private final Cards cards;
    private final CardPins pins;
    private final ApplicationEventPublisher events;

    BigDecimal validateTemplate(UUID owner, Request request) {
        if (request.pin() != null || request.bank() != null || request.phone() != null || request.kind() == Kind.TOP_UP || request.kind() == Kind.PURCHASE)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        var amount = amount(request);
        var mine = accounts.forOwner(owner);
        var account = find(mine, request.accountId());
        posting(owner, UUID.randomUUID(), request, amount, account, mine);
        if (request.kind() == Kind.EXCHANGE && Exchange.convert(amount, account.currency(),
                find(mine, request.destinationId()).currency()).signum() == 0)
            throw new ResponseStatusException(BAD_REQUEST, "exchange_too_small");
        return amount;
    }

    private BigDecimal amount(Request request) {
        var amount = new BigDecimal(request.amount()).setScale(2);
        if (amount.signum() <= 0 || amount.compareTo(new BigDecimal("1000000.00")) > 0) {
            throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        }
        return amount;
    }

    @Transactional
    public TransferController.Receipt submit(UUID owner, UUID key, Request request) {
        var id = execute(owner, key, request);
        if (request.kind() != Kind.PURCHASE) return new TransferController.Receipt(id, null, null);
        var earned = bookings.earned(id);
        return new TransferController.Receipt(id, earned.points(), earned.rate());
    }

    // The scheduler also runs this method inside its own transaction.
    UUID execute(UUID owner, UUID key, Request request) {
        var amount = amount(request);
        customers.lockForRequest(owner);
        var mine = accounts.forOwner(owner);
        var account = find(mine, request.accountId());
        var previous = bookings.previous(owner, key);
        var id = previous.map(Booking::id).orElseGet(UUID::randomUUID);
        var posting = posting(owner, id, request, amount, account, mine);
        if (previous.isPresent()) {
            if (!previous.get().equals(posting)) throw new ResponseStatusException(CONFLICT, "key_reused");
            return id;
        }

        if (customers.paused(owner)) throw new ResponseStatusException(FORBIDDEN, "payments_paused");
        if (request.kind() == Kind.PURCHASE) {
            var card = cards.forAccount(account.id());
            if ((card.singleLimit() != null || request.cardId() != null) && !card.id().equals(request.cardId()))
                throw new ResponseStatusException(CONFLICT, "card_changed");
            if (card.pinSet()) pins.verify(account.id(), request.pin());
        }
        if (request.phone() != null && request.bank() == null) phones.verify(request.phone(), request.username());
        accounts.lockPair(posting.sourceId(), posting.destinationId());
        boolean purchase = request.kind() == Kind.PURCHASE;
        var balance = ledger.statementFor(account.id()).balance();
        if (purchase) balance = checkCard(account.id(), amount, balance);
        if (request.kind() != Kind.TOP_UP && balance.compareTo(amount) < 0) {
            throw new ResponseStatusException(CONFLICT, "insufficient_funds");
        }
        if (request.kind() == Kind.EXCHANGE) {
            var target = find(mine, request.destinationId()).currency();
            var converted = Exchange.convert(amount, account.currency(), target);
            if (converted.signum() == 0) throw new ResponseStatusException(BAD_REQUEST, "exchange_too_small");
            bookings.exchange(owner, key, posting, account.currency(), target, converted);
        } else {
            var program = purchase ? cashback.program(owner) : null;
            var rubles = purchase ? Exchange.convert(amount, account.currency(), "RUB") : BigDecimal.ZERO;
            if (purchase) program.checkBudget(request.category(), rubles);
            int rate = purchase ? program.rate(request.category()) : 0;
            if (purchase && request.expectedRate() != null && request.expectedRate() != rate)
                throw new ResponseStatusException(CONFLICT, "cashback_changed");
            var bonus = purchase ? rubles
                    .multiply(BigDecimal.valueOf(rate)).movePointLeft(2).setScale(2, RoundingMode.DOWN)
                    : BigDecimal.ZERO;
            bookings.book(owner, key, posting, rate, bonus);
        }
        events.publishEvent(new WalletChanged(owner, posting.description(),
                request.kind() == Kind.TOP_UP ? amount : amount.negate(), account.currency()));
        if (request.kind() == Kind.USER) accounts.owner(posting.destinationId())
                .ifPresent(recipient -> events.publishEvent(
                        new WalletChanged(recipient, "Входящий перевод", amount, account.currency())));
        return id;
    }

    private BigDecimal checkCard(UUID id, BigDecimal amount, BigDecimal balance) {
        var card = cards.lockForPayment(id);
        if (card.bankHold()) throw new ResponseStatusException(CONFLICT, "bank_hold");
        if (card.frozen()) throw new ResponseStatusException(CONFLICT, "card_frozen");
        if (card.singleLimit() != null && amount.compareTo(new BigDecimal(card.singleLimit())) > 0)
            throw new ResponseStatusException(CONFLICT, "single_limit");
        String limit = card.dailyLimit();
        if (limit != null && bookings.spentToday(id).add(amount).compareTo(new BigDecimal(limit)) > 0) {
            throw new ResponseStatusException(CONFLICT, "limit_exceeded");
        }
        if (card.creditLimit() == null) return balance;
        if (card.overdue()) throw new ResponseStatusException(CONFLICT, "grace_expired");
        var available = balance.add(new BigDecimal(card.creditLimit()));
        if (available.compareTo(amount) < 0) throw new ResponseStatusException(CONFLICT, "credit_limit");
        if (balance.signum() >= 0 && balance.compareTo(amount) < 0) cards.beginGrace(id);
        return available;
    }

    private Account find(List<Account> mine, UUID id) {
        return mine.stream().filter(a -> a.id().equals(id)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "account_not_found"));
    }

    private Booking posting(UUID owner, UUID id, Request request, BigDecimal amount, Account account, List<Account> mine) {
        if (((request.pin() != null || request.cardId() != null) && request.kind() != Kind.PURCHASE)
                || (request.bank() != null && request.phone() == null)
                || (request.phone() != null && request.kind() != Kind.USER))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        if (request.kind() != Kind.PURCHASE && (request.category() != null || request.expectedRate() != null))
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        if (request.kind() != Kind.PURCHASE && accounts.isCredit(account.id()))
            throw new ResponseStatusException(BAD_REQUEST, "credit_only");
        boolean own = request.kind() == Kind.OWN || request.kind() == Kind.EXCHANGE;
        if (own != (request.destinationId() != null) || (request.kind() == Kind.USER) != (request.username() != null)) {
            throw new ResponseStatusException(BAD_REQUEST, "invalid_recipient");
        }
        return switch (request.kind()) {
            case OWN, EXCHANGE -> {
                Account target = find(mine, request.destinationId());
                if (accounts.isCredit(target.id())) throw new ResponseStatusException(BAD_REQUEST, "credit_only");
                boolean fx = request.kind() == Kind.EXCHANGE;
                if (account.id().equals(target.id()) || fx == account.currency().equals(target.currency())) {
                    throw new ResponseStatusException(BAD_REQUEST, "invalid_recipient");
                }
                yield new Booking(id, account.id(), target.id(), amount,
                        fx ? "Обмен " + account.currency() + " → " + target.currency() : "Между своими счетами");
            }
            case USER -> {
                if (cards.forAccount(account.id()).singleLimit() != null)
                    throw new ResponseStatusException(BAD_REQUEST, "online_only");
                if (!account.currency().equals("RUB")) throw new ResponseStatusException(BAD_REQUEST, "rub_only");
                if (customers.get(owner).guest()) throw new ResponseStatusException(FORBIDDEN, "login_required");
                if (request.bank() != null)
                    yield new Booking(id, account.id(), Exchange.settlement("RUB"), amount,
                            phones.route(request.bank(), request.phone(), request.username()));
                var recipient = customers.registeredId(request.username().toLowerCase(Locale.ROOT))
                        .filter(other -> !other.equals(owner)).flatMap(accounts::current)
                        .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "recipient_not_found"));
                yield new Booking(id, account.id(), recipient, amount, "Перевод Veyra");
            }
            case TOP_UP -> new Booking(id, Exchange.settlement(account.currency()), account.id(), amount, "Пополнение");
            case PURCHASE -> new Booking(id, account.id(), Exchange.merchant(account.currency()), amount,
                    request.category() == null ? "Покупка по карте" : request.category().merchant);
        };
    }
}
