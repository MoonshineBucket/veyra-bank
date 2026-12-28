package com.veyra.bank.account;

import java.util.UUID;

public record Account(UUID id, String name, String currency) {}
