package com.veyra.bank.ledger;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class Expenses {

    private final JdbcClient jdbc;

    public record Daily(int age, String category, String amount, int purchases) {}

    // Two complete 30-day windows, including today. Never depend on the 20-entry statement.
    public List<Daily> daily(UUID account) {
        return jdbc.sql("""
                select (now() at time zone 'UTC')::date - (booked_at at time zone 'UTC')::date as age,
                       case description
                           when 'Супермаркет' then 'Продукты'
                           when 'Мобильная связь' then 'Услуги'
                           when 'Интернет' then 'Услуги'
                           when 'ЖКХ' then 'Услуги'
                           when 'Такси' then 'Транспорт'
                           when 'Кофейня' then 'Кафе и рестораны'
                           when 'Кинотеатр' then 'Развлечения'
                           when 'Аптека' then 'Здоровье'
                           when 'Подписки' then 'Развлечения'
                           when 'Перевод Veyra' then 'Переводы'
                           else 'Покупки'
                       end as category,
                       sum(amount)::text as amount, count(*)::int as purchases
                  from ledger_transfer
                 where source_id = ?
                   and not exists(select 1 from purchase_case where purchase_id=ledger_transfer.id and status='REFUNDED')
                   and (destination_id in (?, ?, ?) or description in ('Перевод Veyra','Мобильная связь','Интернет','ЖКХ'))
                   and booked_at >= (date_trunc('day', now() at time zone 'UTC') - interval '59 days') at time zone 'UTC'
                   and booked_at <= clock_timestamp()
                 group by 1, 2 order by 1, 2
                """).params(account, Exchange.merchant("RUB"), Exchange.merchant("USD"), Exchange.merchant("EUR"))
                .query(Daily.class).list();
    }
}
