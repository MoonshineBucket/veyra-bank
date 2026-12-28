package com.veyra.bank.transfer;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
public class Cashback {

    public enum Category {
        GROCERIES("Продукты", "Супермаркет", 5),
        CAFE("Кафе и рестораны", "Кофейня", 7),
        TRANSPORT("Транспорт", "Такси", 5),
        ENTERTAINMENT("Развлечения", "Кинотеатр", 10),
        HEALTH("Здоровье", "Аптека", 5),
        SHOPPING("Покупки", "Магазин одежды", 3);

        final String title;
        final String merchant;
        final int rate;

        Category(String title, String merchant, int rate) {
            this.title = title;
            this.merchant = merchant;
            this.rate = rate;
        }
    }

    private static final int MAX = 3;
    private static final int BASE = 1;
    private final Customers customers;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    public record Offer(Category id, String title, String merchant, int rate, boolean selected) {}
    public record Program(String month, int base, int maximum, List<Offer> offers) {
        int rate(Category category) {
            return offers.stream().filter(o -> o.id() == category && o.selected())
                    .mapToInt(Offer::rate).findFirst().orElse(base);
        }
    }

    private LocalDate month() {
        return jdbc.sql("select date_trunc('month',now() at time zone 'UTC')::date")
                .query(LocalDate.class).single();
    }

    public Program program(UUID owner) {
        var month = month();
        var choices = jdbc.sql("select category from cashback_choice where owner_id=? and month_start=?")
                .params(owner, month).query(String.class).list();
        return new Program(month.toString().substring(0, 7), BASE, MAX, Arrays.stream(Category.values())
                .map(c -> new Offer(c, c.title, c.merchant, c.rate, choices.contains(c.name()))).toList());
    }

    record Choice(@NotNull String month, @NotNull @Size(max = MAX) List<@NotNull Category> categories) {}

    @PutMapping("/api/v1/cashback")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void choose(Principal user, @Valid @RequestBody Choice input) {
        UUID owner = UUID.fromString(user.getName());
        customers.lockForRequest(owner);
        var month = month();
        if (!month.toString().substring(0, 7).equals(input.month()))
            throw new ResponseStatusException(CONFLICT, "cashback_changed");
        if (input.categories().stream().distinct().count() != input.categories().size())
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        jdbc.sql("delete from cashback_choice where owner_id=? and month_start=?").params(owner, month).update();
        for (var c : input.categories()) {
            jdbc.sql("insert into cashback_choice(owner_id,month_start,category) values (?,?,?)")
                    .params(owner, month, c.name()).update();
        }
        events.publishEvent(new WalletChanged(owner));
    }
}
