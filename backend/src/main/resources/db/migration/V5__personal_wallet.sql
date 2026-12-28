alter table customer
    add column avatar varchar(12) not null default 'IRIS' check (avatar in ('IRIS','LAGOON','SUNSET','COBALT')),
    add column private_mode boolean not null default false;

create table transfer_template (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references customer(id),
    title varchar(40) not null check(length(trim(title)) > 0),
    kind varchar(10) not null check (kind in ('OWN', 'USER', 'EXCHANGE')),
    account_id uuid not null references bank_account(id),
    destination_id uuid references bank_account(id),
    username varchar(24) references customer(username),
    amount numeric(19,2) not null check(amount > 0 and amount <= 1000000),
    created_at timestamptz not null default now(),
    check ((kind = 'USER') = (username is not null)),
    check ((kind = 'USER') = (destination_id is null))
);
create unique index template_name on transfer_template(owner_id, lower(title));

create table wallet_notice (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references customer(id),
    title varchar(120) not null,
    amount numeric(19,2),
    currency varchar(3),
    created_at timestamptz not null default clock_timestamp(),
    seen boolean not null default false
);
create index notices_by_owner on wallet_notice(owner_id, created_at desc);

-- The subscription belongs to a single login, not to the device forever.
alter table login_session add column session_id uuid not null default gen_random_uuid() unique;
create table push_device (
    session_id uuid primary key references login_session(session_id) on delete cascade,
    endpoint varchar(2048) not null unique
);
create index ledger_expenses on ledger_transfer(source_id,booked_at);
