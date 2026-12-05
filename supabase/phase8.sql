-- =====================================================================
-- DiMEM "The Ledger" — Phase 8 migration (Bank e-mail inbox, category rules, custom categories)
-- Safe to run more than once. Needs phase1 first (public.my_role).
-- Paste into Supabase > SQL Editor > New query > Run. RUN BEFORE deploying the code.
-- =====================================================================
create table if not exists bank_ingest (
  id int primary key default 1 check (id = 1),
  token text not null,
  last_received timestamptz
);
insert into bank_ingest (id, token)
  values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (id) do nothing;

create table if not exists category_rules (
  id uuid primary key default gen_random_uuid(),
  keyword text not null,                 -- matched anywhere in the bank description, ignoring capitals
  type text check (type in ('income','expense')),   -- null = either
  category text not null,
  auto_post boolean not null default false,         -- true = post to Transactions without review
  active boolean not null default true,
  created_at timestamptz default now()
);
create table if not exists custom_categories (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income','expense')),
  name text not null,
  unique (type, name)
);
create table if not exists bank_inbox (
  id uuid primary key default gen_random_uuid(),
  message_id text unique,
  received_at timestamptz,
  tx_date date,
  direction text,                        -- income | expense | null when not understood
  amount numeric,
  balance numeric,
  description text default '',
  subject text default '',
  raw_text text default '',
  suggested_category text default '',
  possible_duplicate boolean not null default false,
  status text not null default 'pending',   -- pending | posted | rejected
  posted_tx text,
  created_at timestamptz default now()
);
-- Allocation of income/expenses to a job (project / quotation / invoice / job card) or to general overhead
alter table transactions add column if not exists alloc_type text;
alter table transactions add column if not exists alloc_id text;
alter table transactions add column if not exists alloc_label text;
alter table job_costs add column if not exists source_tx text;
alter table bank_inbox add column if not exists alloc_type text;
alter table bank_inbox add column if not exists alloc_id text;
alter table bank_inbox add column if not exists alloc_label text;
alter table category_rules add column if not exists alloc_type text;   -- only 'overhead' (or empty = ask me)

alter table company_settings add column if not exists opening_balance numeric not null default 0;
alter table company_settings add column if not exists opening_date date;

alter table bank_ingest enable row level security;
alter table category_rules enable row level security;
alter table custom_categories enable row level security;
alter table bank_inbox enable row level security;
drop policy if exists bank_ingest_admin on bank_ingest;
create policy bank_ingest_admin on bank_ingest for select to authenticated using (public.my_role() in ('admin','finance_manager'));
drop policy if exists category_rules_all on category_rules;
create policy category_rules_all on category_rules for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));
drop policy if exists custom_categories_read on custom_categories;
create policy custom_categories_read on custom_categories for select to authenticated using (true);
drop policy if exists custom_categories_write on custom_categories;
create policy custom_categories_write on custom_categories for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));
drop policy if exists bank_inbox_all on bank_inbox;
create policy bank_inbox_all on bank_inbox for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));

-- The mailbox script calls this function with the secret token. It can ONLY add a line to the bank inbox
-- (or post it when you chose "post automatically" for a matching rule). It cannot read or change anything else.
create or replace function public.ingest_bank_email(
  p_token text, p_message_id text, p_received timestamptz, p_direction text, p_amount numeric,
  p_description text, p_balance numeric, p_date date, p_subject text, p_raw text)
returns json language plpgsql security definer set search_path = public as $$
declare tok text; cr record; new_id uuid; tx_id text; typ text; dsc text; dt date; dup boolean;
begin
  select token into tok from bank_ingest where id = 1;
  if tok is null or p_token is distinct from tok then raise exception 'invalid token'; end if;
  if p_message_id is not null and exists (select 1 from bank_inbox where message_id = p_message_id) then
    return json_build_object('status', 'duplicate');
  end if;
  typ := case when p_direction in ('income','expense') then p_direction else null end;
  dsc := coalesce(p_description, '');
  dt := coalesce(p_date, p_received::date, current_date);
  select * into cr from category_rules c
    where c.active and (c.type is null or c.type = typ) and dsc ilike '%' || c.keyword || '%'
    order by length(c.keyword) desc limit 1;
  dup := p_amount is not null and exists (select 1 from bank_inbox b where b.amount = p_amount and b.tx_date = dt and b.description = dsc);
  insert into bank_inbox (message_id, received_at, tx_date, direction, amount, balance, description, subject, raw_text, suggested_category, possible_duplicate, alloc_type, alloc_label)
    values (p_message_id, p_received, dt, typ, p_amount, p_balance, dsc, coalesce(p_subject,''), left(coalesce(p_raw,''), 3000), coalesce(cr.category, ''), dup, cr.alloc_type, case when cr.alloc_type = 'overhead' then 'General overhead' end)
    returning id into new_id;
  if cr.id is not null and cr.auto_post and typ is not null and coalesce(p_amount, 0) > 0 and not dup and (typ = 'income' or cr.alloc_type = 'overhead') then
    insert into transactions (date, type, method, category, description, amount, alloc_type, alloc_label)
      values (dt, typ, 'bank', cr.category, dsc, p_amount, cr.alloc_type, case when cr.alloc_type = 'overhead' then 'General overhead' end) returning id::text into tx_id;
    update bank_inbox set status = 'posted', posted_tx = tx_id where id = new_id;
  end if;
  update bank_ingest set last_received = now() where id = 1;
  return json_build_object('status', 'ok', 'id', new_id);
end $$;
grant execute on function public.ingest_bank_email(text, text, timestamptz, text, numeric, text, numeric, date, text, text) to anon, authenticated;
