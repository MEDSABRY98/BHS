-- One transfer request / payment voucher can be linked to many petty cash.
create table if not exists public."web_PETTY_CASH_LINKS" (
  "ID"            bigint generated always as identity primary key,
  "PETTY_CASH_ID" text not null,
  "KIND"          text not null check ("KIND" in ('transfer', 'voucher')),
  "REF_NO"        text not null,
  "CREATED_AT"    timestamptz not null default now(),
  unique ("PETTY_CASH_ID", "KIND", "REF_NO")
);
create index if not exists "web_PETTY_CASH_LINKS_PC_IDX" on public."web_PETTY_CASH_LINKS" ("PETTY_CASH_ID");
create index if not exists "web_PETTY_CASH_LINKS_REF_IDX" on public."web_PETTY_CASH_LINKS" ("KIND", "REF_NO");
alter table public."web_PETTY_CASH_LINKS" enable row level security;

-- Bring over links made with the old single column (only if petty_cash_links.sql was run before)
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'web_TRANSFER_REQUESTS' and column_name = 'PETTY_CASH_ID') then
    insert into public."web_PETTY_CASH_LINKS" ("PETTY_CASH_ID", "KIND", "REF_NO")
    select "PETTY_CASH_ID", 'transfer', "REQUEST_NO" from public."web_TRANSFER_REQUESTS" where "PETTY_CASH_ID" is not null
    on conflict do nothing;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'web_CASH_VOUCHERS' and column_name = 'PETTY_CASH_ID') then
    insert into public."web_PETTY_CASH_LINKS" ("PETTY_CASH_ID", "KIND", "REF_NO")
    select "PETTY_CASH_ID", 'voucher', "ID" from public."web_CASH_VOUCHERS" where "PETTY_CASH_ID" is not null
    on conflict do nothing;
  end if;
end $$;
