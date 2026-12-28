create table customer (
    id uuid primary key,
    username varchar(24) unique,
    password_hash text,
    display_name varchar(42) not null,
    created_at timestamptz not null default now(),
    check ((username is null) = (password_hash is null)),
    check (username ~ '^[a-z][a-z0-9_]{2,23}$')
);

create table login_session (
    token_hash bytea primary key,
    customer_id uuid not null references customer(id) on delete cascade,
    expires_at timestamptz not null
);
create index session_customer_idx on login_session(customer_id);

-- The original public statement and settlement accounts have no customer.
alter table bank_account
    add column owner_id uuid references customer(id),
    add column kind varchar(12) check (kind in ('CURRENT', 'SAVINGS')),
    add constraint account_owner_kind check ((owner_id is null) = (kind is null)),
    add constraint account_product unique (owner_id, kind);

create table payment_card (
    id uuid primary key,
    account_id uuid not null unique references bank_account(id),
    last_four varchar(4) not null check (last_four ~ '^[0-9]{4}$'),
    frozen boolean not null default false
);

alter table ledger_transfer
    add column requested_by uuid references customer(id),
    add column request_key uuid,
    add constraint request_identity check ((requested_by is null) = (request_key is null)),
    add constraint request_once unique (requested_by, request_key);
