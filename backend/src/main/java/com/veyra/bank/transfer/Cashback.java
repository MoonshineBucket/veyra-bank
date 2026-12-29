package com.veyra.bank.transfer;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.ledger.Insights;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.Comparator;
import java.util.EnumMap;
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

        static Category forMerchant(String merchant) {
            if (merchant.equals("Подписки")) return ENTERTAINMENT;
            return Arrays.stream(values()).filter(c -> c.merchant.equals(merchant)).findFirst().orElse(SHOPPING);
        }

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
    private final Insights insights;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    public record Offer(Category id, String title, String merchant, int rate, boolean selected,
                        String spent, String budget) {}

    public record Program(String month, int base, int maximum, List<Offer> offers, int boost,
                          List<Category> partners, Category partner) {
        int rate(Category category) {
            int ordinary = offers.stream().filter(o -> o.id() == category && o.selected())
                    .mapToInt(Offer::rate).findFirst().orElse(base);
            return ordinary + (category != null && partner == category ? boost : 0);
        }

        void checkBudget(Category category, BigDecimal rubles) {
            var offer = offers.stream().filter(o -> o.id() == (category == null ? Category.SHOPPING : category))
                    .findFirst().orElseThrow();
            if (offer.budget() != null && new BigDecimal(offer.spent()).add(rubles).compareTo(new BigDecimal(offer.budget())) > 0)
                throw new ResponseStatusException(CONFLICT, "budget_exceeded");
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
        var spent = new EnumMap<Category, BigDecimal>(Category.class);
        for (var item : insights.purchases(owner, month))
            spent.merge(Category.forMerchant(item.merchant()), item.rubles(), BigDecimal::add);
        var budgets = new EnumMap<Category, String>(Category.class);
        jdbc.sql("select category, amount::text from category_budget where owner_id=? and month_start=?")
                .params(owner, month).query((rs, i) -> java.util.Map.entry(Category.valueOf(rs.getString(1)), rs.getString(2)))
                .list().forEach(b -> budgets.put(b.getKey(), b.getValue()));
        var partner = jdbc.sql("select category from partner_boost where owner_id=? and month_start=?")
                .params(owner, month).query(String.class).optional().map(Category::valueOf).orElse(null);
        var offers = Arrays.stream(Category.values())
                .map(c -> new Offer(c, c.title, c.merchant, c.rate, choices.contains(c.name()),
                        spent.getOrDefault(c, BigDecimal.ZERO.setScale(2)).toPlainString(), budgets.get(c))).toList();
        var partners = Arrays.stream(Category.values()).sorted(Comparator.comparing(
                (Category c) -> spent.getOrDefault(c, BigDecimal.ZERO)).reversed()).limit(3).toList();
        return new Program(month.toString().substring(0, 7), BASE, MAX, offers, 3, partners, partner);
    }

    record Budget(@NotNull String month, @NotNull Category category,
                  @Pattern(regexp = "[0-9]{1,7}([.][0-9]{1,2})?") String amount) {}
    record Activation(@NotNull String month, @NotNull Category category) {}

    private LocalDate lockMonth(UUID owner, String requested) {
        customers.lockForRequest(owner);
        var current = month();
        if (!current.toString().substring(0, 7).equals(requested))
            throw new ResponseStatusException(CONFLICT, "cashback_changed");
        return current;
    }

    @PutMapping("/api/v1/budgets")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void budget(Principal user, @Valid @RequestBody Budget input) {
        var owner = UUID.fromString(user.getName());
        var month = lockMonth(owner, input.month());
        if (input.amount() == null) {
            jdbc.sql("delete from category_budget where owner_id=? and month_start=? and category=?")
                    .params(owner, month, input.category().name()).update();
        } else {
            var amount = new BigDecimal(input.amount());
            if (amount.signum() <= 0 || amount.compareTo(BigDecimal.valueOf(1000000)) > 0)
                throw new ResponseStatusException(BAD_REQUEST, "invalid_amount");
            jdbc.sql("""
                    insert into category_budget(owner_id,month_start,category,amount) values (?,?,?,?)
                    on conflict (owner_id,month_start,category) do update set amount=excluded.amount
                    """).params(owner, month, input.category().name(), amount).update();
        }
        events.publishEvent(new WalletChanged(owner));
    }

    @PutMapping("/api/v1/cashback/partner")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void activate(Principal user, @Valid @RequestBody Activation input) {
        var owner = UUID.fromString(user.getName());
        var month = lockMonth(owner, input.month());
        var program = program(owner);
        if (program.partner() == input.category()) return;
        if (program.partner() != null || !program.partners().contains(input.category()))
            throw new ResponseStatusException(CONFLICT, "partner_changed");
        jdbc.sql("insert into partner_boost(owner_id,month_start,category) values (?,?,?)")
                .params(owner, month, input.category().name()).update();
        events.publishEvent(new WalletChanged(owner, "Акция подключена · " + input.category().merchant));
    }

    record Choice(@NotNull String month, @NotNull @Size(max = MAX) List<@NotNull Category> categories) {}

    @PutMapping("/api/v1/cashback")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void choose(Principal user, @Valid @RequestBody Choice input) {
        UUID owner = UUID.fromString(user.getName());
        var month = lockMonth(owner, input.month());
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
