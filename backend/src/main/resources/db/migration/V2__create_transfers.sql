-- Each booked transfer produces two equal and opposite movements in a single currency.
create table ledger_transfer (
    id uuid primary key,
    source_id uuid not null,
    destination_id uuid not null,
    currency varchar(3) not null,
    amount numeric(19, 2) not null check (amount > 0 and amount <> 'NaN'::numeric),
    description varchar(255) not null,
    booked_at timestamptz not null,
    check (source_id <> destination_id),
    foreign key (source_id, currency) references bank_account (id, currency),
    foreign key (destination_id, currency) references bank_account (id, currency)
);

create index ledger_transfer_source_idx on ledger_transfer (source_id);
create index ledger_transfer_destination_idx on ledger_transfer (destination_id);
