package com.veyra.bank.products;

import com.veyra.bank.ledger.Ledger;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Plans {

    private final JdbcClient jdbc;
    private final Ledger ledger;

    private record Row(UUID id, String title, BigDecimal target, OffsetDateTime maturity, boolean matured) {}

    public List<Plan> active(UUID owner) {
        return jdbc.sql("""
                select id, title, target, maturity, coalesce(maturity <= now(),false) as matured
                from savings_plan where owner_id=? and closed_at is null order by opened_at
                """).param(owner).query(Row.class).list().stream().map(row -> {
            BigDecimal balance = ledger.statementFor(row.id()).balance();
            BigDecimal interest = row.maturity() == null ? BigDecimal.ZERO.setScale(2)
                    : balance.multiply(new BigDecimal("0.12")).multiply(BigDecimal.valueOf(30))
                        .divide(BigDecimal.valueOf(365), 2, RoundingMode.HALF_UP);
            return new Plan(row.id(), row.title(), row.target().toPlainString(), balance.toPlainString(),
                    row.maturity(), interest.toPlainString(), row.matured());
        }).toList();
    }

    void open(UUID owner, UUID id, String title, BigDecimal target, boolean deposit) {
        jdbc.sql("""
                insert into savings_plan (id,owner_id,title,target,maturity)
                values (?,?,?,?,case when ? then now() + interval '720 hours' end)
                """).params(id, owner, title, target, deposit).update();
    }

    void close(UUID id) {
        jdbc.sql("update savings_plan set closed_at=now() where id=?").param(id).update();
    }
}
