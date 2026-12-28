package com.veyra.bank.auth;

import java.util.UUID;

public record Customer(UUID id, String username, String displayName, String avatar, boolean privateMode) {

    public boolean guest() {
        return username == null;
    }
}
