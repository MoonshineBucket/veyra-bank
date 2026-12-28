package com.veyra.bank.ledger.internal;

import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.ledger.Statement;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
class PostgresLedger implements Ledger {

    private final JdbcClient jdbc;

    @Override
    public Statement statementFor(UUID accountId) {
        // The window includes every posting before LIMIT is applied, in the same DB snapshot.
        var rows = jdbc.sql("""
                select id, booked_at, description, amount, sum(amount) over () as balance
                from (
                    select id, booked_at, description, -amount as amount
                    from ledger_transfer where source_id = :accountId
                    union all
                    select id, booked_at, description, amount
                    from ledger_transfer where destination_id = :accountId
                ) postings
                order by booked_at desc, id desc
                limit 20
                """)
                .param("accountId", accountId)
                .query((rs, rowNum) -> new Row(
                        new Statement.Entry(rs.getObject("id", UUID.class),
                                rs.getTimestamp("booked_at").toInstant(),
                                rs.getString("description"), rs.getBigDecimal("amount")),
                        rs.getBigDecimal("balance")))
                .list();

        var balance = rows.isEmpty() ? BigDecimal.ZERO.setScale(2) : rows.getFirst().balance();
        return new Statement(balance, rows.stream().map(Row::entry).toList());
    }

    private record Row(Statement.Entry entry, BigDecimal balance) {}
}
