-- =====================================================================
-- DiMEM "The Ledger" — Phase 5 migration (Stock & Inventory, Assets)
-- Safe to run more than once. Needs phase1.sql first.
-- Paste into Supabase > SQL Editor > New query > Run. RUN BEFORE deploying the code.
-- =====================================================================
create table if not exists stock_items (
  id uuid primary key default gen_random_uuid(),
  code text default '',
  name text not null,
  category text default '',
  unit text default 'each',
  location text default '',
  min_qty numeric not null default 0,
  cost numeric not null default 0,          -- average cost per unit
  notes text default '',
  created_at timestamptz default now()
);
create table if not exists stock_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references stock_items(id) on delete cascade,
  move_date date not null default current_date,
  kind text not null default 'in',          -- in | out | adjust
  qty numeric not null,                     -- signed: in = +, out = -, adjust = +/-
  unit_cost numeric not null default 0,
  project_id uuid references projects(id) on delete set null,
  ref text default '',
  created_at timestamptz default now()
);
create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  code text default '',
  name text not null,
  category text default '',
  serial text default '',
  purchase_date date,
  purchase_cost numeric not null default 0,
  location text default '',
  assigned_to text default '',
  status text not null default 'Active',    -- Active | In repair | Retired
  service_interval_days integer not null default 0,
  last_service date,
  next_service date,
  notes text default '',
  created_at timestamptz default now()
);
alter table stock_items enable row level security;
alter table stock_moves enable row level security;
alter table assets enable row level security;

drop policy if exists stock_items_read on stock_items;
create policy stock_items_read on stock_items for select to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','store_controller','workshop_supervisor'));
drop policy if exists stock_items_write on stock_items;
create policy stock_items_write on stock_items for all to authenticated
  using (public.my_role() in ('admin','finance_manager','store_controller'))
  with check (public.my_role() in ('admin','finance_manager','store_controller'));
drop policy if exists stock_moves_read on stock_moves;
create policy stock_moves_read on stock_moves for select to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','store_controller','workshop_supervisor'));
drop policy if exists stock_moves_write on stock_moves;
create policy stock_moves_write on stock_moves for all to authenticated
  using (public.my_role() in ('admin','finance_manager','store_controller'))
  with check (public.my_role() in ('admin','finance_manager','store_controller'));

drop policy if exists assets_read on assets;
create policy assets_read on assets for select to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','workshop_supervisor','store_controller'));
drop policy if exists assets_write on assets;
create policy assets_write on assets for all to authenticated
  using (public.my_role() in ('admin','finance_manager','workshop_supervisor'))
  with check (public.my_role() in ('admin','finance_manager','workshop_supervisor'));
