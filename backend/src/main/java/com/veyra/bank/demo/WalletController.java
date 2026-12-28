package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customer;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Card;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Ledger;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.List;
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

    @GetMapping("/wallet")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Wallet wallet(Principal principal) {
        UUID owner = UUID.fromString(principal.getName());
        var details = accounts.forOwner(owner).stream().map(this::details).toList();
        return new Wallet(true, customers.get(owner), details);
    }

    private Details details(Account account) {
        var statement = ledger.statementFor(account.id());
        return new Details(account, cards.forAccount(account.id()), statement.balance().toPlainString(),
                statement.entries().stream().map(Operation::from).toList());
    }

    @PutMapping("/accounts/{id}/card")
    @ResponseStatus(NO_CONTENT)
    void updateCard(Principal principal, @PathVariable UUID id, @Valid @RequestBody CardStatus status) {
        if (!accounts.owns(UUID.fromString(principal.getName()), id)) {
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        }
        cards.setFrozen(id, status.frozen());
    }

    record CardStatus(@NotNull Boolean frozen) {}
    record Details(Account account, Card card, String balance, List<Operation> operations) {}
    record Wallet(boolean demo, Customer customer, List<Details> accounts) {}
}
