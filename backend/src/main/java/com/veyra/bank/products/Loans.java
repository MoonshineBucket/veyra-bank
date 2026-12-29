package com.veyra.bank.products;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Service
@RequiredArgsConstructor
public class Loans {
    private final JdbcClient jdbc;

    public record Payment(int number, LocalDate due, String amount, String interest, String remaining) {}
    public record Loan(UUID id, String principal, int months, int annualRate, int paid, String total,
                       String interest, List<Payment> schedule) {}

    static Loan quote(BigDecimal amount, Integer months) {
        if (amount.compareTo(BigDecimal.valueOf(1000)) < 0 || amount.compareTo(BigDecimal.valueOf(500000)) > 0
                || months == null || !List.of(3, 6, 12, 24).contains(months))
            throw new ResponseStatusException(BAD_REQUEST, "loan_terms");
        return calculate(null, amount.setScale(2), months, 18, 0, LocalDate.now(ZoneOffset.UTC));
    }

    private static Loan calculate(UUID id, BigDecimal principal, int months, int rate, int paid, LocalDate start) {
        var monthly = BigDecimal.valueOf(rate).divide(BigDecimal.valueOf(1200), 16, RoundingMode.HALF_UP);
        var factor = BigDecimal.ONE.add(monthly).pow(months);
        var regular = principal.multiply(monthly).multiply(factor)
                .divide(factor.subtract(BigDecimal.ONE), 2, RoundingMode.HALF_UP);
        var payments = new ArrayList<Payment>();
        var remaining = principal;
        var total = BigDecimal.ZERO;
        for (int i = 1; i <= months; i++) {
            var interest = remaining.multiply(monthly).setScale(2, RoundingMode.HALF_UP);
            // Settle all remaining cents with the final payment.
            var amount = i == months ? remaining.add(interest) : regular;
            total = total.add(amount);
            remaining = remaining.subtract(amount.subtract(interest));
            payments.add(new Payment(i, start.plusMonths(i), amount.toPlainString(), interest.toPlainString(),
                    remaining.toPlainString()));
        }
        return new Loan(id, principal.toPlainString(), months, rate, paid, total.toPlainString(),
                total.subtract(principal).toPlainString(), List.copyOf(payments));
    }

    public Loan active(UUID owner) {
        return jdbc.sql("""
                select id, principal, months, annual_rate, paid, opened from installment_loan
                where owner_id=? and paid<months
                """).param(owner).query((rs, i) -> calculate(rs.getObject(1, UUID.class), rs.getBigDecimal(2),
                        rs.getInt(3), rs.getInt(4), rs.getInt(5), rs.getObject(6, LocalDate.class))).optional().orElse(null);
    }

    UUID open(UUID owner, BigDecimal amount, Integer months) {
        var terms = quote(amount, months);
        if (active(owner) != null) throw new ResponseStatusException(CONFLICT, "loan_active");
        var id = UUID.randomUUID();
        jdbc.sql("""
                insert into installment_loan (id,owner_id,principal,months,annual_rate,opened)
                values (?,?,?,?,?,(now() at time zone 'UTC')::date)
                """).params(id, owner, amount, months, terms.annualRate()).update();
        return id;
    }

    BigDecimal pay(UUID owner, UUID id, Integer number) {
        var loan = active(owner);
        if (loan == null || !loan.id().equals(id) || number == null || loan.paid() + 1 != number)
            throw new ResponseStatusException(CONFLICT, "loan_changed");
        jdbc.sql("update installment_loan set paid=paid+1 where id=?").param(id).update();
        return new BigDecimal(loan.schedule().get(loan.paid()).amount());
    }
}
