-- Petty Cash → Transfer Requests / Payment Vouchers
-- A transfer request or a payment voucher made from a petty cash keeps the petty cash number (PC-0001),
-- so the All Petty Cash table can show it. Run once in the Supabase SQL editor.

alter table public."web_TRANSFER_REQUESTS" add column if not exists "PETTY_CASH_ID" text;
alter table public."web_CASH_VOUCHERS"      add column if not exists "PETTY_CASH_ID" text;

create index if not exists web_transfer_requests_petty_cash_idx on public."web_TRANSFER_REQUESTS" ("PETTY_CASH_ID");
create index if not exists web_cash_vouchers_petty_cash_idx     on public."web_CASH_VOUCHERS"      ("PETTY_CASH_ID");
