package com.veyra.bank.products;

import java.time.OffsetDateTime;
import java.util.UUID;

public record Plan(UUID id, String title, String target, String balance, OffsetDateTime maturity,
                   String interest, boolean matured) {}
