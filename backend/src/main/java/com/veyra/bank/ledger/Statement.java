package com.veyra.bank.ledger;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record Statement(BigDecimal balance, List<Entry> entries) {

    public Statement {
        entries = List.copyOf(entries);
    }

    public record Entry(UUID id, Instant bookedAt, String description, BigDecimal amount,
                        BigDecimal cashback, Integer rate) {}
}
