package com.veyra.bank.ledger;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.UUID;

public final class Exchange {

    private Exchange() {}

    // Fixed demo quotes, in rubles per unit. Round down so a round trip cannot generate funds.
    public static final Map<String, Integer> RATES = Map.of("RUB", 1, "USD", 90, "EUR", 100);

    public static BigDecimal convert(BigDecimal amount, String from, String to) {
        return amount.multiply(BigDecimal.valueOf(RATES.get(from)))
                .divide(BigDecimal.valueOf(RATES.get(to)), 2, RoundingMode.DOWN);
    }

    public static UUID settlement(String currency) {
        return new UUID(0, switch (currency) {
            case "RUB" -> 2;
            case "USD" -> 4;
            case "EUR" -> 5;
            default -> throw new IllegalArgumentException(currency);
        });
    }

    public static UUID merchant(String currency) {
        return new UUID(0, switch (currency) {
            case "RUB" -> 3;
            case "USD" -> 6;
            case "EUR" -> 7;
            default -> throw new IllegalArgumentException(currency);
        });
    }
}
