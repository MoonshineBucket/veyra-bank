package com.veyra.bank.transfer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.UUID;

@Profile("demo")
@RestController
@RequiredArgsConstructor
class TransferController {

    private final TransferService transfers;

    @PostMapping("/api/v1/transfers")
    Receipt submit(Principal user, @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Request request) {
        return transfers.submit(UUID.fromString(user.getName()), key, request);
    }

    enum Kind { OWN, USER, TOP_UP, PURCHASE, EXCHANGE }

    record Request(@NotNull Kind kind, @NotNull UUID accountId, UUID destinationId,
                   @Pattern(regexp = "[A-Za-z][A-Za-z0-9_]{2,23}") String username,
                   @NotNull @Pattern(regexp = "[0-9]{1,10}([.][0-9]{1,2})?") String amount,
                   Cashback.Category category, Integer expectedRate, @Size(max = 40) String phone,
                   @Size(max = 16) String bank, @Pattern(regexp = "[0-9]{4}") String pin, UUID cardId) {
        @Override public String toString() { return "Request[" + kind + "]"; }
    }

    record Receipt(UUID id, String cashback, Integer rate) {}
}
