package com.veyra.bank.account.internal;

import com.veyra.bank.account.Accounts;
import org.springframework.data.repository.Repository;

import java.util.UUID;

interface AccountRepository extends Repository<BankAccount, UUID>, Accounts {}
