package com.veyra.bank.ledger;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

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
                select id, source_id, destination_id, amount, description from ledger_transfer
                where requested_by = ? and request_key = ?
                """).params(customer, key).query(Booking.class).optional();
    }

    public void book(UUID customer, UUID key, Booking booking) {
        jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount,
                    description, booked_at, requested_by, request_key)
                values (?, ?, ?, 'RUB', ?, ?, clock_timestamp(), ?, ?)
                """).params(booking.id(), booking.sourceId(), booking.destinationId(), booking.amount(),
                        booking.description(), customer, key).update();
    }

    public void openingEntry(UUID from, UUID to, String amount, String label, OffsetDateTime date) {
        jdbc.sql("""
                insert into ledger_transfer (id, source_id, destination_id, currency, amount, description, booked_at)
                values (?, ?, ?, 'RUB', ?, ?, ?)
                """).params(UUID.randomUUID(), from, to, new BigDecimal(amount), label, date).update();
    }
}
