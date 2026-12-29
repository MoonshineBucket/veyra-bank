package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.Customer;
import com.veyra.bank.auth.Customers;
import com.veyra.bank.card.Card;
import com.veyra.bank.card.Cards;
import com.veyra.bank.ledger.Activity;
import com.veyra.bank.ledger.Bookings;
import com.veyra.bank.ledger.Exchange;
import com.veyra.bank.ledger.Expenses;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.ledger.Insights;
import com.veyra.bank.products.Loans;
import com.veyra.bank.products.Market;
import com.veyra.bank.products.Bills;
import com.veyra.bank.products.Family;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.notifications.Devices;
import com.veyra.bank.notifications.Inbox;
import com.veyra.bank.products.Plan;
import com.veyra.bank.products.Plans;
import com.veyra.bank.transfer.Cashback;
import com.veyra.bank.transfer.Schedules;
import com.veyra.bank.transfer.Templates;
import jakarta.validation.Valid;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;
import static org.springframework.http.HttpStatus.BAD_REQUEST;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.server.resource.authentication.BearerTokenAuthentication;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.http.HttpStatus.NOT_FOUND;
import static org.springframework.http.HttpStatus.NO_CONTENT;

@Profile("demo")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
class WalletController {

    private final Customers customers;
    private final WalletAccounts accounts;
    private final Cards cards;
    private final Ledger ledger;
    private final Bookings bookings;
    private final Plans plans;
    private final Inbox inbox;
    private final Devices devices;
    private final Cashback cashback;
    private final Schedules schedules;
    private final Templates templates;
    private final Expenses expenses;
    private final Activity activity;
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final Insights insights;
    private final Loans loans;
    private final Market market;
    private final Bills bills;
    private final Purchases purchases;
    private final Family family;
    private final ApplicationEventPublisher events;

    @GetMapping("/wallet")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Wallet wallet(BearerTokenAuthentication principal) {
        UUID owner = UUID.fromString(principal.getName());
        var details = accounts.forOwner(owner).stream().map(this::details).toList();
        return new Wallet(true, customers.get(owner), details, Exchange.RATES,
                bookings.rewards(owner).toPlainString(), plans.active(owner), templates.list(owner),
                inbox.latest(owner), devices.status(principal), cashback.program(owner), schedules.list(owner),
                loans.active(owner), insights.rewards(owner), market.portfolio(owner), bills.list(owner),
                purchases.list(owner), family.overview(owner),
                json.readValue(jdbc.sql("select home_layout::text from customer where id=?").param(owner)
                        .query(String.class).single(), Layout.class));
    }

    private Details details(Account account) {
        var statement = ledger.statementFor(account.id());
        return new Details(account, cards.forAccount(account.id()), statement.balance().toPlainString(),
                statement.entries().stream().map(Operation::from).toList(), bookings.spentToday(account.id()).toPlainString(),
                expenses.daily(account.id()), expenses.monthly(account.id()));
    }

    record Results(List<Operation> items, UUID next) {}

    @PostMapping("/accounts/{id}/history")
    @Transactional(readOnly = true)
    Results history(Principal user, @PathVariable UUID id, @Valid @RequestBody Activity.Filter filter) {
        if (!accounts.owns(UUID.fromString(user.getName()), id))
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        var page = activity.search(id, filter);
        return new Results(page.items().stream().map(Operation::from).toList(), page.next());
    }

    enum Shortcut { OWN, TOP_UP, PURCHASE, phone, EXCHANGE, bill, qr, templates }
    enum Widget { recent, spending }
    record Layout(@NotNull @Size(min = 3, max = 3) List<@NotNull Shortcut> actions,
                  @NotNull @Size(max = 2) List<@NotNull Widget> widgets) {}

    @PutMapping("/home")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void home(Principal user, @Valid @RequestBody Layout layout) {
        if (layout.actions().stream().distinct().count() != 3 ||
                layout.widgets().stream().distinct().count() != layout.widgets().size())
            throw new ResponseStatusException(BAD_REQUEST, "invalid_request");
        var owner = UUID.fromString(user.getName());
        jdbc.sql("update customer set home_layout=cast(? as jsonb) where id=?")
                .params(json.writeValueAsString(layout), owner).update();
        events.publishEvent(new WalletChanged(owner));
    }

    record ProfileEdit(@NotBlank @Size(max = 32) @Pattern(regexp = "[^\\p{Cc}\\p{Cf}]+") String displayName,
                       @NotNull Card.Design avatar, @NotNull Boolean privateMode) {}

    @PutMapping("/profile")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void customize(Principal user, @Valid @RequestBody ProfileEdit edit) {
        UUID owner = UUID.fromString(user.getName());
        customers.customize(owner, edit.displayName().strip(), edit.avatar().name(), edit.privateMode());
        events.publishEvent(new WalletChanged(owner));
    }

    @PutMapping("/accounts/{id}/card")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void updateCard(Principal principal, @PathVariable UUID id, @Valid @RequestBody CardStatus status) {
        if (!accounts.owns(UUID.fromString(principal.getName()), id)) {
            throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        }
        cards.setFrozen(id, status.frozen());
        events.publishEvent(new WalletChanged(UUID.fromString(principal.getName()),
                status.frozen() ? "Карта заморожена" : "Карта разморожена"));
    }

    @PutMapping("/accounts/{id}/limit")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void updateLimit(Principal principal, @PathVariable UUID id, @Valid @RequestBody DailyLimit request) {
        var owner = UUID.fromString(principal.getName());
        if (!accounts.owns(owner, id)) throw new ResponseStatusException(NOT_FOUND, "account_not_found");
        cards.limit(id, request.amount().equals("NONE") ? null : new BigDecimal(request.amount()));
        events.publishEvent(new WalletChanged(owner, "Лимит покупок изменён"));
    }

    record DailyLimit(@NotNull @Pattern(regexp = "NONE|[0-9]{1,9}([.][0-9]{1,2})?") String amount) {}
    record CardStatus(@NotNull Boolean frozen) {}
    record Details(Account account, Card card, String balance, List<Operation> operations, String spentToday,
                   List<Expenses.Daily> expenses, List<Expenses.Month> months) {}
    record Wallet(boolean demo, Customer customer, List<Details> accounts, Map<String, Integer> rates,
                  String rewards, List<Plan> plans, List<Templates.Saved> templates,
                  List<Inbox.Notice> notices, Devices.Status push, Cashback.Program cashback,
                  List<Schedules.Plan> schedules, Loans.Loan loan, List<Insights.Earned> rewardsHistory,
                  Market.Portfolio portfolio, List<Bills.Bill> subscriptions,
                  List<Purchases.Claim> claims, Family.Overview family, Layout home) {}
}
