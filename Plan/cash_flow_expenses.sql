-- Cash Flow → Other Expenses: one card per month, each card holds the accounts and the amounts to be spent.
-- Run once in the Supabase SQL editor.

create table if not exists public."web_CASHFLOW_EXPENSE_MONTHS" (
  "ID"          bigint generated always as identity primary key,
  "MONTH"       text        not null unique,            -- 'YYYY-MM'
  "CREATED_AT"  timestamptz not null default now(),
  "CREATED_BY"  text
);

create table if not exists public."web_CASHFLOW_EXPENSE_ITEMS" (
  "ID"          bigint generated always as identity primary key,
  "MONTH_ID"    bigint        not null references public."web_CASHFLOW_EXPENSE_MONTHS"("ID") on delete cascade,
  "ACCOUNT"     text          not null,
  "AMOUNT"      numeric(18,2) not null,
  "CREATED_AT"  timestamptz   not null default now(),
  "CREATED_BY"  text
);

create index if not exists web_cashflow_expense_items_month_idx on public."web_CASHFLOW_EXPENSE_ITEMS" ("MONTH_ID");

-- server only (the app uses the service role key)
alter table public."web_CASHFLOW_EXPENSE_MONTHS" enable row level security;
alter table public."web_CASHFLOW_EXPENSE_ITEMS"  enable row level security;
