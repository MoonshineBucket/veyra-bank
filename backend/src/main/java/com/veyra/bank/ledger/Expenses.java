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
    public record Month(String month, String spent, String income, int purchases) {}

    static final String CATEGORY = """
            case
                when description='Супермаркет' then 'Продукты'
                when description in ('Мобильная связь','Интернет','ЖКХ') then 'Услуги'
                when description='Такси' then 'Транспорт'
                when description='Кофейня' then 'Кафе и рестораны'
                when description in ('Кинотеатр','Подписки') then 'Развлечения'
                when description='Аптека' then 'Здоровье'
                when description in ('Перевод Veyra','Между своими счетами') or description like 'СБП ·%' then 'Переводы'
                when description in ('Зарплата','Проценты по вкладу') then 'Доходы'
                when description like 'Обмен %' then 'Обмен валют'
                when description like 'Возврат ·%' then 'Возврат'
                when description like '%общего счёта' then 'Семья'
                when description like '%кредит%' then 'Кредиты'
                when description like '%цели' then 'Сбережения'
                when description like '%вклада' then 'Вклады'
                when description like '% × %' then 'Инвестиции'
                when description='Кешбэк' then 'Бонусы'
                when description='Пополнение' then 'Пополнения'
                else 'Покупки'
            end
            """;

    private static final String SPENDING = """
            source_id=:account
            and not exists(select 1 from purchase_case where purchase_id=t.id and status='REFUNDED')
            and (destination_id in (:merchants) or description in ('Перевод Veyra','Мобильная связь','Интернет','ЖКХ')
                 or description like 'СБП ·%')
            """;

    private JdbcClient.StatementSpec query(UUID account, String sql) {
        return jdbc.sql(sql.replace("{spending}", SPENDING).replace("{category}", CATEGORY))
                .param("account", account)
                .param("merchants", List.of(Exchange.merchant("RUB"), Exchange.merchant("USD"), Exchange.merchant("EUR")));
    }

    public List<Daily> daily(UUID account) {
        return query(account, """
                select (now() at time zone 'UTC')::date - (booked_at at time zone 'UTC')::date as age,
                       {category} as category, sum(amount)::text as amount, count(*)::int as purchases
                  from ledger_transfer t where {spending}
                   and booked_at >= (date_trunc('day', now() at time zone 'UTC') - interval '59 days') at time zone 'UTC'
                   and booked_at <= clock_timestamp()
                 group by 1, 2 order by 1, 2
                """).query(Daily.class).list();
    }

    // Seven UTC buckets let each of the six visible months compare to its predecessor.
    public List<Month> monthly(UUID account) {
        return query(account, """
                with months as (
                    select date_trunc('month',now() at time zone 'UTC') - n * interval '1 month' as first_day
                    from generate_series(0,6) n
                ), totals as (
                    select date_trunc('month', booked_at at time zone 'UTC') as first_day,
                        sum(amount) filter (where {spending}) as spent,
                        sum(amount) filter (where destination_id=:account and description in
                            ('Зарплата','Перевод Veyra','Пополнение','Кешбэк','Проценты по вкладу')) as income,
                        count(*) filter (where {spending}) as purchases
                    from ledger_transfer t
                    where (source_id=:account or destination_id=:account)
                        and booked_at >= ((select min(first_day) from months) at time zone 'UTC')
                        and booked_at <= clock_timestamp()
                    group by 1
                )
                select to_char(first_day,'YYYY-MM') as month,coalesce(spent,0.00)::text as spent,
                       coalesce(income,0.00)::text as income,coalesce(purchases,0)::int as purchases
                from months left join totals using(first_day) order by first_day
                """).query(Month.class).list();
    }
}
