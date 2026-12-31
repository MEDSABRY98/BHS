-- Adds "PERIOD" (yyyy-mm) to Debit Notes and Credit Notes. Intercompany Reconcile groups by it.
-- Run in the Supabase SQL Editor BEFORE deploying the updated web code. Safe to run more than once.
begin;

alter table public."web_CREDIT_NOTES" add column if not exists "PERIOD" text;
alter table public."web_DEBIT_NOTES"  add column if not exists "PERIOD" text;

-- existing notes: the period is the month of the note date
update public."web_CREDIT_NOTES" set "PERIOD" = left("NOTE_DATE"::text, 7) where "PERIOD" is null;
update public."web_DEBIT_NOTES"  set "PERIOD" = left("NOTE_DATE"::text, 7) where "PERIOD" is null;

-- only a real month is accepted (yyyy-mm)
alter table public."web_CREDIT_NOTES" drop constraint if exists "web_CREDIT_NOTES_PERIOD_check";
alter table public."web_CREDIT_NOTES" add constraint "web_CREDIT_NOTES_PERIOD_check" check ("PERIOD" ~ '^\d{4}-(0[1-9]|1[0-2])$');
alter table public."web_DEBIT_NOTES" drop constraint if exists "web_DEBIT_NOTES_PERIOD_check";
alter table public."web_DEBIT_NOTES" add constraint "web_DEBIT_NOTES_PERIOD_check" check ("PERIOD" ~ '^\d{4}-(0[1-9]|1[0-2])$');

notify pgrst, 'reload schema';

commit;
