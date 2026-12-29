package com.veyra.bank.demo;

import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.auth.CustomerCreated;
import com.veyra.bank.card.Cards;
import com.veyra.bank.card.Card.Design;
import com.veyra.bank.ledger.Bookings;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static com.veyra.bank.account.WalletAccounts.Kind.*;

@Component
@Profile("demo")
@RequiredArgsConstructor
class DemoWalletFactory {

    private final WalletAccounts accounts;
    private final Cards cards;
    private final Bookings ledger;

    @EventListener
    void provision(CustomerCreated event) {
        var current = accounts.open(event.id(), CURRENT, "Основной счёт");
        var savings = accounts.open(event.id(), SAVINGS, "Накопительный");
        cards.issue(current, "4821", Design.IRIS);
        cards.issue(savings, "9064", Design.LAGOON);
        cards.issue(accounts.open(event.id(), FOREIGN, "Долларовый счёт", "USD"), "3145", Design.COBALT);
        cards.issue(accounts.open(event.id(), FOREIGN, "Счёт в евро", "EUR"), "7680", Design.SUNSET);

        var employer = new UUID(0, 2);
        var shop = new UUID(0, 3);
        var now = OffsetDateTime.now(ZoneOffset.UTC);
        // Six completed months add variety to the charts and net to zero on the current account.
        int[] salaries = {60000, 48000, 53500, 60500, 48000, 47000};
        int[] spending = {43000, 60000, 49500, 48000, 42500, 74000};
        for (int i = 0; i < salaries.length; i++) {
            var month = now.withDayOfMonth(1).minusMonths(6 - i);
            ledger.openingEntry(employer, current, String.valueOf(salaries[i]), "Зарплата", month);
            ledger.openingEntry(current, shop, "850", "Интернет", month.plusDays(2));
            ledger.openingEntry(current, shop, "7150", "ЖКХ", month.plusDays(5));
            ledger.openingEntry(current, shop, String.valueOf(spending[i] / 2), "Супермаркет", month.plusDays(9));
            ledger.openingEntry(current, shop, String.valueOf(spending[i] / 2 - 8000), "Магазин одежды", month.plusDays(14));
        }
        ledger.openingEntry(employer, savings, "45000.00", "Пополнение", now.minusDays(9));
        ledger.openingEntry(employer, current, "85000.00", "Зарплата", now.minusDays(5));
        ledger.openingEntry(current, shop, "1300.00", "Подписки", now.minusDays(3));
        ledger.openingEntry(current, shop, "2450.50", "Супермаркет", now.minusDays(2));
        ledger.openingEntry(current, shop, "520.00", "Такси", now.minusDays(1));
        ledger.openingEntry(current, shop, "310.00", "Кофейня", now.minusMinutes(12));
    }
}
