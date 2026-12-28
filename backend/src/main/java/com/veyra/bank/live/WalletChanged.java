package com.veyra.bank.live;

import java.math.BigDecimal;
import java.util.UUID;

public record WalletChanged(UUID owner, String notice, BigDecimal amount, String currency) {
    public WalletChanged(UUID owner) {
        this(owner, null, null, null);
    }

    public WalletChanged(UUID owner, String notice) {
        this(owner, notice, null, null);
    }
}
