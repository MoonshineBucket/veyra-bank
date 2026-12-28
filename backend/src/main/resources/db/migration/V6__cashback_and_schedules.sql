-- Existing bonus amounts are authoritative, including zero on pre-rewards purchases.
alter table ledger_transfer add column cashback_rate smallint check(cashback_rate between 0 and 100);
update ledger_transfer set cashback_rate = case when bonus_delta > 0 then 1 else 0 end where is_purchase;

create table cashback_choice (
    owner_id uuid not null references customer(id),
    month_start date not null check(extract(day from month_start) = 1),
    category varchar(20) not null,
    primary key(owner_id, month_start, category)
);

create table scheduled_transfer (
    id uuid primary key,
    owner_id uuid not null references customer(id),
    account_id uuid not null references bank_account(id),
    destination_id uuid references bank_account(id),
    username varchar(24) references customer(username),
    amount numeric(19,2) not null check(amount > 0 and amount <= 1000000),
    first_due timestamptz not null,
    next_due timestamptz not null,
    frequency varchar(8) not null check(frequency in ('ONCE','WEEKLY','MONTHLY')),
    status varchar(12) not null default 'ACTIVE' check(status in ('ACTIVE','DONE','FAILED','CANCELLED')),
    failure varchar(40),
    check((destination_id is null) <> (username is null))
);
create index scheduled_due on scheduled_transfer(next_due) where status='ACTIVE';
create index scheduled_owner on scheduled_transfer(owner_id, next_due);
