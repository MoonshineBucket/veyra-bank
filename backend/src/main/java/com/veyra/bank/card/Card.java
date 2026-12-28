package com.veyra.bank.card;

import java.util.UUID;

public record Card(UUID id, UUID accountId, String lastFour, boolean frozen) {}
