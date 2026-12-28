package com.veyra.bank.transfer;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Bookings.Booking;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.transfer.TransferController.Kind;
import com.veyra.bank.transfer.TransferController.Request;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Service
@Profile("demo")
@RequiredArgsConstructor
class TransferService {

    private static final UUID DEMO_FUNDER = new UUID(0, 2);
    private static final UUID DEMO_MERCHANT = new UUID(0, 3);

    private final Customers customers;
    private final WalletAccounts accounts;
    private final Bookings bookings;
    private final Ledger ledger;
    private final Cards cards;

    @Transactional
    public UUID submit(UUID owner, UUID key, Request request) {
        var amount = new BigDecimal(request.amount()).setScale(2);
        if (amount.signum() <= 0 || amount.compareTo(new BigDecimal("1000000.00")) > 0) {
            throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        }
        // Serialize retries by customer even when a client reuses a key with another source account.
        customers.lockForRequest(owner);
        if (!accounts.owns(owner, request.accountId())) {
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        }

        var previous = bookings.previous(owner, key);
        var id = previous.map(Booking::id).orElseGet(UUID::randomUUID);
        var posting = posting(owner, id, request, amount);
        if (previous.isPresent()) {
            if (!previous.get().equals(posting)) throw new ResponseStatusException(CONFLICT, "key_reused");
            return id;
        }

        accounts.lockPair(posting.sourceId(), posting.destinationId());
        if (request.kind() == Kind.PURCHASE && cards.isFrozenForPayment(posting.sourceId())) {
            throw new ResponseStatusException(CONFLICT, "card_frozen");
        }
        if (request.kind() != Kind.TOP_UP && ledger.statementFor(posting.sourceId()).balance().compareTo(amount) < 0) {
            throw new ResponseStatusException(CONFLICT, "insufficient_funds");
        }
        bookings.book(owner, key, posting);
        return id;
    }

    private Booking posting(UUID owner, UUID id, Request request, BigDecimal amount) {
        var account = request.accountId();
        if ((request.kind() == Kind.OWN) != (request.destinationId() != null)
                || (request.kind() == Kind.USER) != (request.username() != null)) {
            throw new ResponseStatusException(BAD_REQUEST, "invalid_recipient");
        }
        return switch (request.kind()) {
            case OWN -> {
                if (account.equals(request.destinationId()) || !accounts.owns(owner, request.destinationId())) {
                    throw new ResponseStatusException(BAD_REQUEST, "invalid_recipient");
                }
                yield new Booking(id, account, request.destinationId(), amount, "Между своими счетами");
            }
            case USER -> {
                if (customers.get(owner).guest()) throw new ResponseStatusException(FORBIDDEN, "login_required");
                var recipient = customers.registeredId(request.username().toLowerCase(Locale.ROOT))
                        .filter(other -> !other.equals(owner)).flatMap(accounts::current)
                        .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "recipient_not_found"));
                yield new Booking(id, account, recipient, amount, "Перевод Veyra");
            }
            case TOP_UP -> new Booking(id, DEMO_FUNDER, account, amount, "Пополнение");
            case PURCHASE -> new Booking(id, account, DEMO_MERCHANT, amount, "Покупка по карте");
        };
    }
}
