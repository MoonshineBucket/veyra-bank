alter table bank_account drop constraint bank_account_kind_check, drop constraint account_product;
alter table bank_account add constraint account_kind check (kind in ('CURRENT','SAVINGS','FOREIGN','EXTRA'));
create unique index account_core on bank_account(owner_id,kind,currency) where kind <> 'EXTRA';
alter table bank_account add column opened_at timestamptz not null default clock_timestamp();

alter table payment_card
    add column design varchar(12) not null default 'IRIS' check (design in ('IRIS','LAGOON','SUNSET','COBALT')),
    add column daily_limit numeric(19,2) check (daily_limit >= 0);
update payment_card set design = 'LAGOON' where last_four = '9064';

-- Preserve existing RUB statements. Each currency has its own settlement and merchant accounts.
insert into bank_account(id,name,currency) values
    ('00000000-0000-0000-0000-000000000004','Обмен USD','USD'),
    ('00000000-0000-0000-0000-000000000005','Обмен EUR','EUR'),
    ('00000000-0000-0000-0000-000000000006','Магазин USD','USD'),
    ('00000000-0000-0000-0000-000000000007','Магазин EUR','EUR');

insert into bank_account(id,owner_id,kind,name,currency)
select gen_random_uuid(), c.id, 'FOREIGN', f.name, f.currency
from customer c cross join (values ('Долларовый счёт','USD'),('Счёт в евро','EUR')) as f(name,currency);
insert into payment_card (id,account_id,last_four,design)
select gen_random_uuid(),id,case when currency='USD' then '3145' else '7680' end,
       case when currency='USD' then 'COBALT' else 'SUNSET' end
from bank_account where kind='FOREIGN';

alter table ledger_transfer
    add column exchange_debit uuid unique references ledger_transfer(id),
    add column is_purchase boolean not null default false,
    add column bonus_delta numeric(19,2) not null default 0;
update ledger_transfer set is_purchase = true where requested_by is not null and description = 'Покупка по карте';
create index purchases_by_date on ledger_transfer(source_id,booked_at) where is_purchase;

create table savings_plan (
    id uuid primary key references bank_account(id),
    owner_id uuid not null references customer(id),
    title varchar(40) not null,
    target numeric(19,2) not null check (target > 0),
    opened_at timestamptz not null default now(),
    maturity timestamptz,
    closed_at timestamptz
);
create index active_plans on savings_plan(owner_id) where closed_at is null;

create table product_request (
    customer_id uuid not null references customer(id),
    request_key uuid not null,
    payload jsonb not null,
    result_id uuid not null,
    primary key(customer_id,request_key)
);
