package com.veyra.bank;

import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;

import static org.assertj.core.api.Assertions.assertThat;

class ModularityTest {

    @Test
    void enforcesModuleBoundaries() {
        var modules = ApplicationModules.of(VeyraBankApplication.class);
        assertThat(modules.stream().map(module -> module.getIdentifier().toString()))
                .contains("account", "ledger", "demo", "auth", "card", "transfer", "live", "products", "notifications");
        modules.verify();
    }
}
