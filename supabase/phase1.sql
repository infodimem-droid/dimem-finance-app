-- =====================================================================
-- DiMEM "The Ledger" — Phase 1 migration
-- Foundation (projects, roles) + Steel Costing + Contractor Payments
-- Safe to run more than once. Paste the whole file into
-- Supabase > SQL Editor > New query > Run.
-- =====================================================================

-- 0. Cash / Bank on transactions (already used by the app) --------------
alter table transactions add column if not exists method text not null default 'bank';

-- 1. Role helper ---------------------------------------------------------
-- Returns the signed-in user's role in lower case (e.g. 'admin').
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(replace(coalesce(role, ''), ' ', '_')) from public.profiles where id = auth.uid()
$$;

-- 2. Shared: projects ------------------------------------------------------
create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  code text,
  name text not null,
  client_name text,
  status text not null default 'Active',
  start_date date,
  end_date date,
  budget numeric not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

-- 3. Steel costing -------------------------------------------------------
create table if not exists steel_materials (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  code text,
  mass numeric not null default 0,       -- kg per metre (or kg each)
  price numeric not null default 0,      -- R per kg
  unit text not null default 'm',        -- 'm' or 'ea'
  len numeric not null default 0,        -- default length for 'ea' items
  source text,
  updated_at timestamptz not null default now()
);

create table if not exists steel_settings (
  id uuid primary key default gen_random_uuid(),
  markup numeric not null default 15,
  galv numeric not null default 14,
  valid_days integer not null default 30,
  terms text not null default E'1. Prices are valid for the period stated above.\n2. Payment terms: 50% deposit with order, balance on completion.\n3. Steel prices are subject to supplier price changes.\n4. Excludes any item not listed in this quotation.'
);
insert into steel_settings (markup)
select 15 where not exists (select 1 from steel_settings);

create table if not exists steel_estimates (
  id uuid primary key default gen_random_uuid(),
  number text,
  name text not null default 'New project',
  client_name text,
  client_address text,
  est_date date not null default current_date,
  rev integer not null default 0,
  status text not null default 'Draft',
  scope text,
  galv numeric not null default 14,
  vat_on boolean not null default false,
  vat_rate numeric not null default 15,
  secs jsonb not null default '[]'::jsonb,
  project_id uuid references projects(id) on delete set null,
  quote_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Contractors -----------------------------------------------------------
create table if not exists contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  trade text,
  contact text,
  phone text,
  email text,
  vat_number text,
  bank_details text,
  status text not null default 'Active',
  rating integer,                        -- 1-5 evaluation score
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists contractor_contracts (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references contractors(id) on delete cascade,
  project_id uuid references projects(id) on delete set null,
  code text,
  description text not null,
  client_name text,
  quote_ref text,
  contract_value numeric not null default 0,
  retention_pct numeric not null default 0,
  status text not null default 'In Progress',
  created_at timestamptz not null default now()
);

create table if not exists contractor_payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references contractor_contracts(id) on delete cascade,
  kind text not null default 'payment'
    check (kind in ('payment', 'variation', 'retention_release')),
  payment_date date,
  amount numeric not null default 0,     -- gross certified (payment) / extra value (variation) / released (retention_release)
  retention numeric not null default 0,  -- retention withheld on this payment
  method text not null default 'bank',
  reference text,
  note text,
  created_at timestamptz not null default now()
);

-- 5. Security (row level security) -----------------------------------------
-- Everyone signed in can READ projects. Writes are limited by role.
alter table projects enable row level security;
alter table steel_materials enable row level security;
alter table steel_settings enable row level security;
alter table steel_estimates enable row level security;
alter table contractors enable row level security;
alter table contractor_contracts enable row level security;
alter table contractor_payments enable row level security;

do $$
declare t text;
begin
  -- projects: read for all signed-in users; write for management roles
  drop policy if exists projects_read on projects;
  create policy projects_read on projects for select to authenticated using (true);
  drop policy if exists projects_write on projects;
  create policy projects_write on projects for all to authenticated
    using (public.my_role() in ('admin','finance_manager','project_manager','estimator'))
    with check (public.my_role() in ('admin','finance_manager','project_manager','estimator'));

  -- steel tables: estimators, project managers, finance and admin
  foreach t in array array['steel_materials','steel_settings','steel_estimates'] loop
    execute format('drop policy if exists %I on %I', t || '_all', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (public.my_role() in ('admin','finance_manager','project_manager','estimator'))
      with check (public.my_role() in ('admin','finance_manager','project_manager','estimator'))$p$, t || '_all', t);
  end loop;

  -- contractor tables: finance, project managers and admin
  foreach t in array array['contractors','contractor_contracts','contractor_payments'] loop
    execute format('drop policy if exists %I on %I', t || '_all', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (public.my_role() in ('admin','finance_manager','project_manager'))
      with check (public.my_role() in ('admin','finance_manager','project_manager'))$p$, t || '_all', t);
  end loop;
end $$;

-- Done. Quick check (should return 7 rows):
-- select count(*) from information_schema.tables where table_name in
--   ('projects','steel_materials','steel_settings','steel_estimates','contractors','contractor_contracts','contractor_payments');
