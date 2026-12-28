package com.veyra.bank.demo;

import com.veyra.bank.ledger.Statement;

import java.time.Instant;
import java.util.UUID;

record Operation(UUID id, Instant bookedAt, String description, String amount) {

    static Operation from(Statement.Entry entry) {
        return new Operation(entry.id(), entry.bookedAt(), entry.description(), entry.amount().toPlainString());
    }
}
