alter table customer
    add column is_admin boolean not null default false,
    add column payments_paused boolean not null default false,
    add check (not is_admin or username is not null);
alter table payment_card add column bank_hold boolean not null default false;

create table phone_alias (
    owner_id uuid primary key references customer(id),
    phone varchar(16) not null unique check (phone ~ '^[+][1-9][0-9]{7,14}$')
);
create table phone_lookup (
    owner_id uuid primary key references customer(id),
    started_at timestamptz not null default now(),
    attempts int not null default 1
);

create table stock_trade (
    id uuid primary key references ledger_transfer(id),
    owner_id uuid not null references customer(id),
    symbol varchar(8) not null,
    units int not null check (units <> 0),
    price numeric(19,2) not null check (price > 0),
    traded_on date not null default (now() at time zone 'UTC')::date
);
create index trade_history on stock_trade(owner_id,traded_on);

create table recurring_bill (
    id uuid primary key,
    owner_id uuid not null references customer(id),
    service varchar(12) not null,
    reference varchar(20) not null,
    amount numeric(19,2) not null check (amount > 0 and amount <= 1000000),
    started date not null,
    next_due date not null,
    reminded boolean not null default false,
    status varchar(10) not null check (status in ('ACTIVE','PAUSED','FAILED','CANCELLED'))
);
create index bills_due on recurring_bill(next_due) where status='ACTIVE';
create unique index live_bills on recurring_bill(owner_id, service, reference) where status <> 'CANCELLED';

create table support_message (
    id bigint generated always as identity primary key,
    owner_id uuid not null references customer(id),
    sender varchar(10) not null check(sender in ('CUSTOMER','BOT','OPERATOR')),
    body varchar(600) not null,
    created_at timestamptz not null default clock_timestamp()
);
create index chat_owner on support_message(owner_id,id desc);
create table staff_audit (
    id bigint generated always as identity primary key,
    actor uuid not null references customer(id),
    customer_id uuid not null references customer(id),
    action varchar(30) not null,
    target uuid not null,
    created_at timestamptz not null default clock_timestamp()
);
create index staff_history on staff_audit(customer_id,id desc);
