-- Supplier emails: one or more emails per supplier ("a@x.com, b@y.com"), used by Mail Center → Supplier Statement.
-- Run once in Supabase (SQL Editor). Add the emails in DataBase → Suppliers (or the Emails column of the Excel upload).
alter table "bhs_SUPPLIERS" add column if not exists "SUPPLIER EMAIL" text;
