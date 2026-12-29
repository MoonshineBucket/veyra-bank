package com.veyra.bank.ledger;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.BAD_REQUEST;

@Service
@RequiredArgsConstructor
public class Activity {
    private final JdbcClient jdbc;
    private static final int PAGE_SIZE = 30;
    private static final String AMOUNT = "[0-9]{1,12}([.][0-9]{1,2})?";
    public enum Type { ALL, IN, OUT, PURCHASE, CASHBACK, REFUND }
    public record Filter(@Size(max = 80) String query, Type type, LocalDate from, LocalDate to,
                         @Pattern(regexp = AMOUNT) String min, @Pattern(regexp = AMOUNT) String max,
                         UUID before) {}
    public record Page(List<Statement.Entry> items, UUID next) {}

    public Page search(UUID account, Filter filter) {
        if ((filter.from() != null && filter.to() != null && filter.from().isAfter(filter.to()))
                || (filter.min() != null && filter.max() != null &&
                    new BigDecimal(filter.min()).compareTo(new BigDecimal(filter.max())) > 0))
            throw new ResponseStatusException(BAD_REQUEST, "filter_range");
        var conditions = new ArrayList<String>();
        conditions.add("(source_id=:account or destination_id=:account)");
        conditions.add(switch (filter.type() == null ? Type.ALL : filter.type()) {
            case ALL -> "true";
            case IN -> "destination_id=:account";
            case OUT -> "source_id=:account";
            case PURCHASE -> "source_id=:account and is_purchase";
            case CASHBACK -> "source_id=:account and is_purchase and bonus_delta>0 and not exists " +
                    "(select 1 from purchase_case where purchase_id=t.id and status='REFUNDED')";
            case REFUND -> "destination_id=:account and exists (select 1 from purchase_case where refund_id=t.id)";
        });
        if (filter.from() != null) conditions.add("booked_at >= (cast(:start as timestamp) at time zone 'UTC')");
        if (filter.to() != null) conditions.add("booked_at < ((cast(:end as date)+1)::timestamp at time zone 'UTC')");
        if (filter.min() != null) conditions.add("amount >= cast(:minimum as numeric)");
        if (filter.max() != null) conditions.add("amount <= cast(:maximum as numeric)");
        if (filter.before() != null) conditions.add("""
                (booked_at,id) < (select booked_at,id from ledger_transfer
                    where id=:cursor and (source_id=:account or destination_id=:account))
                """);
        if (filter.query() != null && !filter.query().isBlank()) {
            conditions.add("strpos(lower(concat_ws(' ',description," + Expenses.CATEGORY +
                    ",amount::text)),lower(:term)) > 0");
        }
        var entries = jdbc.sql("""
                select id, booked_at, description, case when source_id=:account then -amount else amount end as amount,
                       case when source_id=:account and is_purchase then bonus_delta end as cashback,
                       cashback_rate
                  from ledger_transfer t where
                """ + String.join(" and ", conditions) + " order by booked_at desc,id desc limit :size")
                .param("account", account).param("size", PAGE_SIZE + 1)
                .param("cursor", filter.before()).param("start", filter.from()).param("end", filter.to())
                .param("minimum", filter.min()).param("maximum", filter.max())
                .param("term", filter.query() == null ? "" : filter.query().strip().replace(',', '.'))
                .query((rs, i) -> new Statement.Entry(rs.getObject("id", UUID.class),
                        rs.getTimestamp("booked_at").toInstant(), rs.getString("description"),
                        rs.getBigDecimal("amount"), rs.getBigDecimal("cashback"),
                        rs.getObject("cashback_rate", Integer.class))).list();
        if (entries.size() <= PAGE_SIZE) return new Page(entries, null);
        return new Page(entries.subList(0, PAGE_SIZE), entries.get(PAGE_SIZE - 1).id());
    }
}
