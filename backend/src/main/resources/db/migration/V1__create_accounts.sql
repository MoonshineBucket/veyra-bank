create table bank_account (
    id uuid primary key,
    name varchar(255) not null,
    currency varchar(3) not null check (currency ~ '^[A-Z]{3}$'),
    unique (id, currency)
);
