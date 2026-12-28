package com.veyra.bank.ledger;

import java.util.UUID;

public interface Ledger {

    /** Full balance and the 20 most recent entries, ordered newest first. */
    default Statement statementFor(UUID accountId) {
        return statementFor(accountId, 20);
    }

    Statement statementFor(UUID accountId, Integer limit);
}
