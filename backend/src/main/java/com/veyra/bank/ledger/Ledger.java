package com.veyra.bank.ledger;

import java.util.UUID;

public interface Ledger {

    /** Full balance and the 20 most recent entries, ordered newest first. */
    Statement statementFor(UUID accountId);
}
