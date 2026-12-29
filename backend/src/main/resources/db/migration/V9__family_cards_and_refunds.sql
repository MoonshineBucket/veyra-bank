alter table payment_card
    add column demo_number bigint generated always as identity,
    add column demo_code char(3) not null default lpad(floor(random()*1000)::int::text,3,'0'),
    add column expires date not null default ((now() at time zone 'UTC') + interval '5 years')::date,
    add column pin_hash text,
    add column pin_failures smallint not null default 0,
    add column pin_blocked_until timestamptz;
create unique index card_demo_number on payment_card(demo_number);

create table purchase_case (
    purchase_id uuid primary key references ledger_transfer(id),
    owner_id uuid not null references customer(id),
    reason varchar(250),
    status varchar(12) not null check (status in ('OPEN','REFUNDED','DECLINED')),
    refund_id uuid unique references ledger_transfer(id),
    created_at timestamptz not null default clock_timestamp(),
    check ((status='REFUNDED') = (refund_id is not null))
);
create index purchase_cases_by_owner on purchase_case(owner_id,created_at desc);

create table family_account (
    id uuid primary key references bank_account(id),
    owner_id uuid unique not null references customer(id),
    monthly_limit numeric(19,2) not null check(monthly_limit>0 and monthly_limit<=1000000)
);
create table family_member (
    family_id uuid references family_account(id),
    customer_id uuid references customer(id),
    accepted boolean not null default false,
    primary key(family_id,customer_id)
);
create unique index one_family on family_member(customer_id) where accepted;
create table family_entry (
    transfer_id uuid primary key references ledger_transfer(id),
    family_id uuid not null references family_account(id),
    actor uuid not null references customer(id),
    kind varchar(12) not null check(kind in ('FUND','SPEND','WITHDRAW')),
    category varchar(30) not null
);
create index family_history on family_entry(family_id);
create table family_request (
    actor uuid references customer(id),
    request_key uuid,
    payload jsonb not null,
    primary key(actor,request_key)
);
