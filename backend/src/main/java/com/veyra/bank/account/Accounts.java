package com.veyra.bank.account;

import java.util.Optional;
import java.util.UUID;

public interface Accounts {

    Optional<Account> findAccountById(UUID id);
}
