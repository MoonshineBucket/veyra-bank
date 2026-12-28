package com.veyra.bank.auth;

import java.util.UUID;

public record Customer(UUID id, String username, String displayName) {

    public boolean guest() {
        return username == null;
    }
}
