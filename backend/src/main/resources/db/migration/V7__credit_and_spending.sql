alter table bank_account drop constraint account_kind;
alter table bank_account add constraint account_kind check (
    kind in ('CURRENT','SAVINGS','FOREIGN','EXTRA') or (kind='CREDIT' and currency='RUB'));
-- The existing account_core index allows at most one RUB credit line per owner.
alter table payment_card
    add column credit_limit numeric(19,2) check (credit_limit > 0),
    add column grace_until timestamptz,
    add check (grace_until is null or credit_limit is not null);

create table installment_loan (
    id uuid primary key,
    owner_id uuid not null references customer(id),
    opened date not null,
    principal numeric(19,2) not null check (principal between 1000 and 500000),
    months smallint not null check (months in (3,6,12,24)),
    annual_rate smallint not null check (annual_rate > 0),
    paid smallint not null default 0 check (paid between 0 and months)
);
create unique index active_loan on installment_loan(owner_id) where paid < months;

create table category_budget (
    owner_id uuid not null references customer(id),
    month_start date not null check(extract(day from month_start) = 1),
    category varchar(20) not null,
    amount numeric(19,2) not null check (amount > 0 and amount <= 1000000),
    primary key(owner_id,month_start,category)
);
create table partner_boost (
    owner_id uuid not null references customer(id),
    month_start date not null check(extract(day from month_start) = 1),
    category varchar(20) not null,
    primary key(owner_id,month_start)
);
create index reward_days on ledger_transfer(requested_by, booked_at) where bonus_delta > 0;
