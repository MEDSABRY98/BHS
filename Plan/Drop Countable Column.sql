-- Removes "IS_COUNTABLE" from bhs_PRODUCTS. Run AFTER deploying the updated web code and Apps Script.
begin;

do $$
declare used text;
begin
  -- a database function that still reads the column would break after it is dropped
  select string_agg(n.nspname || '.' || p.proname, ', ') into used
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ilike '%IS_COUNTABLE%';
  if used is not null then
    raise exception 'These functions still use IS_COUNTABLE: %', used;
  end if;
end $$;

-- keep the old values, in a schema the API does not expose
create schema backup_countable;
create table backup_countable."bhs_PRODUCTS" as
  select "ID", "PRODUCT ID", "IS_COUNTABLE" from public."bhs_PRODUCTS";

alter table public."bhs_PRODUCTS" drop column "IS_COUNTABLE";

commit;
