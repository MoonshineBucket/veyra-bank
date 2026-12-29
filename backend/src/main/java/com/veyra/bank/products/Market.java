package com.veyra.bank.products;

import com.veyra.bank.products.ProductController.Command;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

import static org.springframework.http.HttpStatus.*;

@Service
@Profile("demo")
@RequiredArgsConstructor
public class Market {
    private final JdbcClient jdbc;
    private final RublePayments payments;

    private record Stock(String symbol, String name, int base, int period) {
        BigDecimal price(LocalDate date) {
            double phase = date.toEpochDay() * 2 * Math.PI / period;
            return BigDecimal.valueOf(Math.round(base * (100 + 7 * Math.sin(phase) + 3 * Math.cos(phase * 2.4))), 2);
        }
    }

    private static final List<Stock> STOCKS = List.of(
            new Stock("LUMA", "Люма Энерго", 428, 19),
            new Stock("NORD", "Норд Орбита", 1280, 27),
            new Stock("VERD", "Верда Лаб", 235, 13));

    public record Position(String symbol, String name, String price, long units, String value) {}
    public record Point(LocalDate day, String profit) {}
    public record Portfolio(List<Position> positions, List<Point> chart, String value, String profit) {}
    private record Flow(LocalDate day, String symbol, long units, BigDecimal cost) {}

    public Portfolio portfolio(UUID owner) {
        var today = LocalDate.now(ZoneOffset.UTC);
        var first = today.minusDays(29);
        // Group the opening position into day one so the series stays bounded with a long trade history.
        var flows = jdbc.sql("""
                select greatest(traded_on, ?) as day, symbol, sum(units) as units, sum(units*price) as cost
                from stock_trade where owner_id=? group by 1,2 order by 1
                """).params(first, owner).query(Flow.class).list();
        var holdings = new HashMap<String, Long>();
        var chart = new ArrayList<Point>();
        var positions = new ArrayList<Position>();
        var invested = BigDecimal.ZERO;
        var value = BigDecimal.ZERO;
        int next = 0;
        for (LocalDate day = first; !day.isAfter(today); day = day.plusDays(1)) {
            while (next < flows.size() && flows.get(next).day().equals(day)) {
                var change = flows.get(next++);
                holdings.merge(change.symbol(), change.units(), Long::sum);
                invested = invested.add(change.cost());
            }
            value = BigDecimal.ZERO;
            for (var stock : STOCKS) {
                var count = holdings.getOrDefault(stock.symbol(), 0L);
                var price = stock.price(day);
                var held = price.multiply(BigDecimal.valueOf(count));
                value = value.add(held);
                if (day.equals(today))
                    positions.add(new Position(stock.symbol(), stock.name(), price.toPlainString(), count, held.toPlainString()));
            }
            chart.add(new Point(day, value.subtract(invested).toPlainString()));
        }
        return new Portfolio(positions, chart, value.toPlainString(), chart.getLast().profit());
    }

    UUID trade(UUID owner, Command request, BigDecimal expectedPrice) {
        Stock stock = STOCKS.stream().filter(s -> s.symbol().equals(request.code())).findFirst()
                .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "invalid_request"));
        var today = LocalDate.now(ZoneOffset.UTC);
        var price = stock.price(today);
        if (price.compareTo(expectedPrice) != 0) throw new ResponseStatusException(CONFLICT, "quote_changed");
        if (request.units() == null || request.units() < 1)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_units");
        boolean sell = request.action() == ProductController.Action.SELL;
        int units = sell ? -request.units() : request.units();
        var cost = price.multiply(BigDecimal.valueOf(units));
        if (cost.abs().compareTo(BigDecimal.valueOf(1_000_000)) > 0)
            throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
        if (sell && jdbc.sql("select coalesce(sum(units),0) from stock_trade where owner_id=? and symbol=?")
                .params(owner, stock.symbol()).query(Long.class).single() < request.units())
            throw new ResponseStatusException(CONFLICT, "insufficient_units");
        var id = payments.settle(owner, cost, (sell ? "Продажа " : "Покупка ") + stock.symbol() + " × " + request.units());
        jdbc.sql("insert into stock_trade(id,owner_id,symbol,units,price,traded_on) values (?,?,?,?,?,?)")
                .params(id, owner, stock.symbol(), units, price, today).update();
        return id;
    }
}
