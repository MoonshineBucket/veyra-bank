package com.veyra.bank.demo;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.CardPins;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@RestController
@Profile("demo")
@RequestMapping("/api/v1/accounts/{id}")
@RequiredArgsConstructor
class CardController {
    private final Customers customers;
    private final WalletAccounts accounts;
    private final CardPins pins;
    private final ApplicationEventPublisher events;

    record Challenge(@Pattern(regexp="[0-9]{4}") String pin) {
        @Override public String toString() { return "Challenge[redacted]"; }
    }
    record Change(@Pattern(regexp="[0-9]{4}") String previous,
                  @NotNull @Pattern(regexp="[0-9]{4}") String pin) {
        @Override public String toString() { return "Change[redacted]"; }
    }

    private UUID authorize(Principal principal, UUID account) {
        var owner = UUID.fromString(principal.getName());
        customers.lockForRequest(owner);
        if (!accounts.owns(owner, account)) throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        return owner;
    }

    @PostMapping("/details")
    @Transactional
    CardPins.Details details(Principal principal, @PathVariable UUID id, @Valid @RequestBody Challenge input) {
        authorize(principal, id);
        return pins.details(id, input.pin());
    }

    @PutMapping("/pin")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void change(Principal principal, @PathVariable UUID id, @Valid @RequestBody Change input) {
        var owner = authorize(principal, id);
        pins.change(id, input.previous(), input.pin());
        events.publishEvent(new WalletChanged(owner, "PIN виртуальной карты изменён"));
    }
}
