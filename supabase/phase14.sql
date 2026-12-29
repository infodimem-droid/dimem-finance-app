-- =====================================================================
-- DiMEM "The Ledger" — Phase 14: link to the DiMEM Studio licence shop
-- Invoices made by the licence shop (www.dimem.co.za/studio) are imported into Invoices.
-- Safe to run more than once. Needs phase1 first (public.my_role).
-- Paste into Supabase > SQL Editor > New query > Run. RUN BEFORE deploying the code.
-- =====================================================================
alter table invoices add column if not exists source text default '';          -- 'shop' = came from the licence shop
alter table invoices add column if not exists external_ref text;               -- the shop's invoice number (DM-INV-0001)
create unique index if not exists invoices_external_ref_key on invoices (external_ref) where external_ref is not null;

-- the shop's private export address (with its token), kept once for everyone in finance
create table if not exists shop_link (
  id int primary key default 1 check (id = 1),
  url text not null default '',
  last_import timestamptz,
  last_count integer not null default 0
);
insert into shop_link (id) values (1) on conflict (id) do nothing;
alter table shop_link enable row level security;
drop policy if exists shop_link_all on shop_link;
create policy shop_link_all on shop_link for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));

-- income category used for licence sales (shows in the category lists)
insert into custom_categories (type, name) values ('income', 'Software licence sales') on conflict (type, name) do nothing;
