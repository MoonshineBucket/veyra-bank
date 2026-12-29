package com.veyra.bank.auth;

import java.util.UUID;

public record Customer(UUID id, String username, String displayName, String avatar, boolean privateMode,
                       String phone, boolean admin, boolean paymentsPaused) {

    public boolean guest() {
        return username == null;
    }
}
