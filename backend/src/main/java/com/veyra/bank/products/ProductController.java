package com.veyra.bank.products;

import com.veyra.bank.card.Card;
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
class ProductController {

    private final ProductService service;

    @PostMapping("/api/v1/products")
    Result change(Principal principal, @RequestHeader("Idempotency-Key") UUID key, @Valid @RequestBody Command command) {
        return new Result(service.apply(UUID.fromString(principal.getName()), key, command));
    }

    enum Action { ISSUE, GOAL, DEPOSIT, SAVE, CLOSE, REDEEM }
    record Command(@NotNull Action action, UUID planId, @Size(max = 40) String title,
                   @Pattern(regexp = "[0-9]{1,7}([.][0-9]{1,2})?") String amount,
                   String currency, Card.Design design) {}
    record Result(UUID id) {}
}
