package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.Accounts;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.ledger.Statement;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Profile("demo")
@RestController
@RequiredArgsConstructor
class DemoStatementController {

    private static final UUID DEMO_ACCOUNT_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");

    private final Accounts accounts;
    private final Ledger ledger;

    @GetMapping("/api/v1/demo/statement")
    StatementResponse statement() {
        var account = accounts.findAccountById(DEMO_ACCOUNT_ID)
                .orElseThrow(() -> new IllegalStateException("Demo account is missing"));
        var statement = ledger.statementFor(account.id());
        return new StatementResponse(true, account, statement.balance().toPlainString(),
                statement.entries().stream().map(Operation::from).toList());
    }

    record StatementResponse(boolean demo, Account account, String balance, List<Operation> operations) {}

    record Operation(UUID id, Instant bookedAt, String description, String amount) {

        static Operation from(Statement.Entry entry) {
            return new Operation(entry.id(), entry.bookedAt(), entry.description(), entry.amount().toPlainString());
        }
    }
}
