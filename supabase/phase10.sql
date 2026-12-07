-- =====================================================================
-- DiMEM "The Ledger" — Phase 10 migration
-- (overtime, public holidays, deductions & loans, job cost sheets, purchase orders, bank matching)
-- Safe to run more than once. Run after phase1 … phase9. RUN BEFORE deploying the new code.
-- =====================================================================

-- 1. Overtime: separate overtime hours on the timesheet, and the project the hours were worked on
alter table timesheets add column if not exists ot_qty numeric not null default 0;
alter table timesheets add column if not exists project_id uuid references projects(id) on delete set null;
alter table payslips add column if not exists ot_lines jsonb not null default '[]'::jsonb;
alter table payslips add column if not exists ot_hours numeric not null default 0;

create table if not exists public_holidays (
  hdate date primary key,
  name text not null default ''
);
alter table public_holidays enable row level security;
drop policy if exists public_holidays_all on public_holidays;
create policy public_holidays_all on public_holidays for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','workshop_supervisor','employee'))
  with check (public.my_role() in ('admin','finance_manager'));
insert into public_holidays (hdate, name) values
 ('2026-01-01','New Year''s Day'),('2026-03-21','Human Rights Day'),('2026-04-03','Good Friday'),('2026-04-06','Family Day'),
 ('2026-04-27','Freedom Day'),('2026-05-01','Workers'' Day'),('2026-06-16','Youth Day'),('2026-08-10','Public holiday (Women''s Day observed)'),
 ('2026-09-24','Heritage Day'),('2026-12-16','Day of Reconciliation'),('2026-12-25','Christmas Day'),('2026-12-26','Day of Goodwill'),
 ('2027-01-01','New Year''s Day'),('2027-03-22','Public holiday (Human Rights Day observed)'),('2027-03-26','Good Friday'),('2027-03-29','Family Day'),
 ('2027-04-27','Freedom Day'),('2027-05-01','Workers'' Day'),('2027-06-16','Youth Day'),('2027-08-09','Women''s Day'),
 ('2027-09-24','Heritage Day'),('2027-12-16','Day of Reconciliation'),('2027-12-25','Christmas Day'),('2027-12-27','Public holiday (Day of Goodwill observed)')
on conflict (hdate) do nothing;

-- 2. Deductions: loans, advances, equipment, damage recovery, union, other (fixed or % ; recurring or one-time)
create table if not exists employee_deductions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  kind text not null default 'loan',          -- loan | advance | equipment | damage | union | other
  label text not null default '',
  mode text not null default 'fixed',         -- fixed | percent
  amount numeric not null default 0,          -- rand per payroll, or % of gross when mode = percent
  recurring boolean not null default true,
  start_period text not null,                 -- 'YYYY-MM'
  end_period text,                            -- optional last month
  total_owed numeric not null default 0,      -- loans / advances / equipment / damage: amount to recover (0 = no limit)
  status text not null default 'active',      -- active | stopped | completed
  note text default '',
  created_at timestamptz default now()
);
create table if not exists deduction_history (
  id uuid primary key default gen_random_uuid(),
  deduction_id uuid references employee_deductions(id) on delete cascade,
  employee_id uuid references employees(id) on delete cascade,
  run_id uuid references payroll_runs(id) on delete cascade,
  period text not null,
  amount numeric not null default 0,
  created_at timestamptz default now(),
  unique (deduction_id, run_id)
);
alter table employee_deductions enable row level security;
alter table deduction_history enable row level security;
drop policy if exists employee_deductions_all on employee_deductions;
create policy employee_deductions_all on employee_deductions for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));
drop policy if exists deduction_history_all on deduction_history;
create policy deduction_history_all on deduction_history for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));

-- 3. Job cost sheet (budget imported from the estimate, editable) and payroll allocation
create table if not exists job_budget (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  category text not null default 'Materials',
  description text default '',
  qty numeric not null default 1,
  unit text default '',
  unit_cost numeric not null default 0,
  amount numeric not null default 0,
  source text default 'manual',               -- estimate | manual
  est_ref text default '',
  sort int default 0,
  created_at timestamptz default now()
);
alter table job_budget enable row level security;
drop policy if exists job_budget_all on job_budget;
create policy job_budget_all on job_budget for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager'))
  with check (public.my_role() in ('admin','finance_manager','project_manager'));
alter table job_costs add column if not exists source_ref text;

-- 4. Purchase orders
create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  number text,
  supplier text not null default '',
  supplier_email text default '',
  supplier_address text default '',
  project_id uuid references projects(id) on delete set null,
  project_name text default '',
  po_date date not null default current_date,
  delivery_date date,
  status text not null default 'Draft',       -- Draft | Ordered | Received | Paid | Cancelled
  lines jsonb not null default '[]'::jsonb,   -- [{desc, qty, unit, cost, cat}]
  total numeric not null default 0,
  notes text default '',
  paid_tx text,
  created_by text default '',
  created_at timestamptz default now()
);
alter table purchase_orders enable row level security;
drop policy if exists purchase_orders_all on purchase_orders;
create policy purchase_orders_all on purchase_orders for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager'))
  with check (public.my_role() in ('admin','finance_manager','project_manager'));

-- 5. Bank matching and status
alter table bank_ingest add column if not exists auto_match boolean not null default true;
alter table bank_ingest add column if not exists last_error text default '';
alter table bank_inbox add column if not exists match_type text;      -- invoice | purchase_order | payroll
alter table bank_inbox add column if not exists match_id text;
alter table bank_inbox add column if not exists match_label text;
drop policy if exists bank_ingest_update on bank_ingest;
create policy bank_ingest_update on bank_ingest for update to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));
