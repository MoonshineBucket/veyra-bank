-- A non-null per-purchase ceiling identifies a dedicated online card.
alter table payment_card add column single_limit numeric(19,2)
    check(single_limit is null or (single_limit > 0 and single_limit <= 1000000 and credit_limit is null));

alter table customer add column home_layout jsonb not null
    default '{"actions":["OWN","TOP_UP","PURCHASE"],"widgets":["recent","spending"]}'::jsonb;

create index transfer_outgoing_history on ledger_transfer(source_id,booked_at desc,id desc);
create index transfer_incoming_history on ledger_transfer(destination_id,booked_at desc,id desc);
