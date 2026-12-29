package com.veyra.bank.ledger;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Insights {

    private final JdbcClient jdbc;

    public record Purchases(String merchant, String currency, BigDecimal amount) {
        public BigDecimal rubles() {
            return Exchange.convert(amount, currency, "RUB");
        }
    }

    // Include the opening demo purchases. Exclude transfers, loan repayments and savings.
    public List<Purchases> purchases(UUID owner, LocalDate month) {
        return jdbc.sql("""
                select t.description as merchant, t.currency, sum(t.amount) as amount
                from ledger_transfer t join bank_account a on a.id=t.source_id
                where a.owner_id=? and t.destination_id in (?, ?, ?)
                    and not exists(select 1 from purchase_case where purchase_id=t.id and status='REFUNDED')
                    and t.booked_at >= (?::date::timestamp at time zone 'UTC')
                    and t.booked_at < ((?::date + interval '1 month') at time zone 'UTC')
                group by t.description, t.currency
                """).params(owner, Exchange.merchant("RUB"), Exchange.merchant("USD"), Exchange.merchant("EUR"), month, month)
                .query(Purchases.class).list();
    }

    public record Earned(LocalDate day, String merchant, String points) {}

    public List<Earned> rewards(UUID owner) {
        return jdbc.sql("""
                select (booked_at at time zone 'UTC')::date as day, description as merchant, sum(bonus_delta)::text as points
                from ledger_transfer where requested_by=? and bonus_delta > 0
                    and not exists(select 1 from purchase_case where purchase_id=ledger_transfer.id and status='REFUNDED')
                    and booked_at >= ((date_trunc('month',now() at time zone 'UTC') - interval '11 months') at time zone 'UTC')
                    and booked_at <= now()
                group by 1, 2 order by 1, 2
                """).param(owner).query(Earned.class).list();
    }
}
