package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customer;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Card;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.products.Plan;
import com.veyra.bank.products.Plans;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.http.HttpStatus.NOT_FOUND;
import static org.springframework.http.HttpStatus.NO_CONTENT;

@Profile("demo")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
class WalletController {

    private final Customers customers;
    private final WalletAccounts accounts;
    private final Cards cards;
    private final Ledger ledger;
    private final Bookings bookings;
    private final Plans plans;
    private final ApplicationEventPublisher events;

    @GetMapping("/wallet")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Wallet wallet(Principal principal) {
        UUID owner = UUID.fromString(principal.getName());
        var details = accounts.forOwner(owner).stream().map(this::details).toList();
        return new Wallet(true, customers.get(owner), details, Exchange.RATES,
                bookings.rewards(owner).toPlainString(), plans.active(owner));
    }

    private Details details(Account account) {
        var statement = ledger.statementFor(account.id());
        return new Details(account, cards.forAccount(account.id()), statement.balance().toPlainString(),
                statement.entries().stream().map(Operation::from).toList(), bookings.spentToday(account.id()).toPlainString());
    }

    @PutMapping("/accounts/{id}/card")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void updateCard(Principal principal, @PathVariable UUID id, @Valid @RequestBody CardStatus status) {
        if (!accounts.owns(UUID.fromString(principal.getName()), id)) {
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        }
        cards.setFrozen(id, status.frozen());
        events.publishEvent(new WalletChanged(UUID.fromString(principal.getName())));
    }

    @PutMapping("/accounts/{id}/limit")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void updateLimit(Principal principal, @PathVariable UUID id, @Valid @RequestBody DailyLimit request) {
        var owner = UUID.fromString(principal.getName());
        if (!accounts.owns(owner, id)) throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        cards.limit(id, request.amount().equals("NONE") ? null : new BigDecimal(request.amount()));
        events.publishEvent(new WalletChanged(owner));
    }

    record DailyLimit(@NotNull @Pattern(regexp = "NONE|[0-9]{1,9}([.][0-9]{1,2})?") String amount) {}
    record CardStatus(@NotNull Boolean frozen) {}
    record Details(Account account, Card card, String balance, List<Operation> operations, String spentToday) {}
    record Wallet(boolean demo, Customer customer, List<Details> accounts, Map<String, Integer> rates,
                  String rewards, List<Plan> plans) {}
}
