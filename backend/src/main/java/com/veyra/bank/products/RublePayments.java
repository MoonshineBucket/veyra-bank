package com.veyra.bank.products;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Ledger;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.UUID;

import static org.springframework.http.HttpStatus.CONFLICT;

@Service
@Profile("demo")
@RequiredArgsConstructor
class RublePayments {
    private final WalletAccounts accounts;
    private final Ledger ledger;
    private final Bookings bookings;

    // Called with the customer's request lock in the enclosing product or billing transaction.
    UUID settle(UUID owner, BigDecimal debit, String description) {
        UUID primary = accounts.current(owner).orElseThrow();
        UUID reserve = Exchange.settlement("RUB");
        accounts.lockPair(primary, reserve);
        boolean credit = debit.signum() < 0;
        if (!credit && ledger.statementFor(primary, 1).balance().compareTo(debit) < 0)
            throw new ResponseStatusException(CONFLICT, "insufficient_funds");
        var id = UUID.randomUUID();
        var entry = new Bookings.Booking(id, credit ? reserve : primary, credit ? primary : reserve,
                debit.abs(), description);
        bookings.book(owner, UUID.randomUUID(), entry, 0, BigDecimal.ZERO);
        return id;
    }
}
