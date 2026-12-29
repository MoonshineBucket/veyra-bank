package com.veyra.bank.card;

import java.time.OffsetDateTime;
import java.util.UUID;

public record Card(UUID id, UUID accountId, String lastFour, boolean frozen, Design design, String dailyLimit,
                   String creditLimit, OffsetDateTime graceUntil, boolean overdue, boolean bankHold, boolean pinSet,
                   String singleLimit) {
    public enum Design { IRIS, LAGOON, COBALT, SUNSET }
}
