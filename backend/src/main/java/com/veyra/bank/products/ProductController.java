package com.veyra.bank.products;

import com.veyra.bank.card.Card;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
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

    enum Action { ISSUE, ONLINE, REISSUE, ONLINE_LIMIT, GOAL, DEPOSIT, SAVE, CLOSE, REDEEM, CREDIT, PAY_CARD, LOAN, PAY_LOAN,
        BUY, SELL, BILL, SUBSCRIBE, PAUSE, RESUME, CANCEL }
    record Command(@NotNull Action action, UUID planId, @Size(max = 40) String title,
                   @Pattern(regexp = "[0-9]{1,7}([.][0-9]{1,2})?") String amount,
                   String currency, Card.Design design, Integer months, Integer installment,
                   @Size(max = 12) String code, @Size(max = 20) String reference, Integer units) {}
    record Quote(@NotNull @Pattern(regexp = "[0-9]{1,6}([.][0-9]{1,2})?") String amount,
                 @NotNull Integer months) {}

    @PostMapping("/api/v1/products/quote")
    Loans.Loan quote(@Valid @RequestBody Quote request) {
        return Loans.quote(new BigDecimal(request.amount()), request.months());
    }

    record Result(UUID id) {}
}
