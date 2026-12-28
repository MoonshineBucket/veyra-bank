package com.veyra.bank.ledger;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Bookings {

    private final JdbcClient jdbc;

    public record Booking(UUID id, UUID sourceId, UUID destinationId, BigDecimal amount, String description) {}

    public Optional<Booking> previous(UUID customer, UUID key) {
        return jdbc.sql("""
                select t.id, t.source_id, coalesce(f.destination_id, t.destination_id) as destination_id,
                       t.amount, t.description from ledger_transfer t
                left join ledger_transfer f on f.exchange_debit=t.id
                where t.requested_by = ? and t.request_key = ?
                """).params(customer, key).query(Booking.class).optional();
    }

    public BigDecimal rewards(UUID owner) {
        return jdbc.sql("select coalesce(sum(bonus_delta),0.00) from ledger_transfer where requested_by=?")
                .param(owner).query(BigDecimal.class).single();
    }

    public BigDecimal spentToday(UUID account) {
        return jdbc.sql("""
                select coalesce(sum(amount),0.00) from ledger_transfer
                where source_id=? and is_purchase and booked_at >= date_trunc('day', clock_timestamp(), 'UTC')
                """).param(account).query(BigDecimal.class).single();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void book(UUID customer, UUID key, Booking booking, boolean purchase, BigDecimal bonus) {
        jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount,
                    description, booked_at, requested_by, request_key, is_purchase, bonus_delta)
                select ?, id, ?, currency, ?, ?, clock_timestamp(), ?, ?, ?, ? from bank_account where id=?
                """).params(booking.id(), booking.destinationId(), booking.amount(), booking.description(),
                        customer, key, purchase, bonus, booking.sourceId()).update();
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void exchange(UUID owner, UUID key, Booking order, String source, String target, BigDecimal credit) {
        book(owner, key, new Booking(order.id(), order.sourceId(), Exchange.settlement(source),
                order.amount(), order.description()), false, BigDecimal.ZERO);
        jdbc.sql("""
                insert into ledger_transfer(id,source_id,destination_id,currency,amount,description,booked_at,exchange_debit)
                values (gen_random_uuid(),?,?,?,?,?,clock_timestamp(),?)
                """).params(Exchange.settlement(target), order.destinationId(), target, credit,
                        order.description(), order.id()).update();
    }

    public void creditInterest(UUID account, BigDecimal interest) {
        openingEntry(Exchange.settlement("RUB"), account, interest.toPlainString(), "Проценты по вкладу",
                OffsetDateTime.now(java.time.ZoneOffset.UTC));
    }

    public void openingEntry(UUID from, UUID to, String amount, String label, OffsetDateTime date) {
        jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount, description, booked_at)
                values (?, ?, ?, 'RUB', ?, ?, ?)
                """).params(UUID.randomUUID(), from, to, new BigDecimal(amount), label, date).update();
    }
}
