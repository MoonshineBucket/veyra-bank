package com.veyra.bank.card;

import java.util.UUID;

public record Card(UUID id, UUID accountId, String lastFour, boolean frozen, Design design, String dailyLimit) {
    public enum Design { IRIS, LAGOON, COBALT, SUNSET }
}
