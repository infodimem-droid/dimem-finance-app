-- =====================================================================
-- DiMEM "The Ledger" — Phase 2 migration
-- Branding settings + HR & Payroll.   Safe to run more than once.
-- Paste the whole file into Supabase > SQL Editor > New query > Run.
-- (Phase 1 SQL must already have been run: it creates my_role().)
-- =====================================================================

-- 1. Branding (logo, footer photos, QR code, note wording, company + banking details)
create table if not exists branding (
  id uuid primary key default gen_random_uuid(),
  logo text not null default '',
  footer_strip text not null default '',
  qr text not null default '',
  name text not null default '',
  tagline text not null default '',
  services text not null default '',
  address text not null default '',
  contact text not null default '',
  web text not null default '',
  slogan text not null default '',
  note_enabled boolean not null default true,
  note_text text not null default '',
  bank text not null default '',
  branch_name text not null default '',
  branch_code text not null default '',
  account_number text not null default '',
  updated_at timestamptz not null default now()
);
alter table branding enable row level security;
drop policy if exists branding_read on branding;
create policy branding_read on branding for select to authenticated using (true);
drop policy if exists branding_write on branding;
create policy branding_write on branding for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- 2. HR & payroll
create table if not exists employees (
  id uuid primary key default gen_random_uuid(),
  code text,
  full_name text not null,
  job_title text,
  department text,
  start_date date,
  end_date date,
  status text not null default 'Active',
  pay_type text not null default 'monthly' check (pay_type in ('monthly','daily','hourly')),
  rate numeric not null default 0,
  paye_mode text not null default 'none' check (paye_mode in ('none','manual','auto')),
  paye_fixed numeric not null default 0,
  age_group text not null default 'under65',
  uif_applies boolean not null default true,
  phone text, email text, bank_details text, tax_number text, notes text,
  created_at timestamptz not null default now()
);

create table if not exists leave_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  kind text not null default 'Annual',
  start_date date not null,
  end_date date not null,
  days numeric not null default 1,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists payroll_settings (
  id uuid primary key default gen_random_uuid(),
  uif_emp_pct numeric not null default 1,
  uif_er_pct numeric not null default 1,
  uif_cap numeric not null default 17712,
  sdl_pct numeric not null default 0,
  paye jsonb
);

create table if not exists payroll_runs (
  id uuid primary key default gen_random_uuid(),
  period text not null unique,            -- e.g. 2026-12
  status text not null default 'draft',   -- draft | final
  created_at timestamptz not null default now()
);

create table if not exists payslips (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references payroll_runs(id) on delete cascade,
  employee_id uuid references employees(id) on delete set null,
  employee_name text not null,
  pay_type text not null default 'monthly',
  rate numeric not null default 0,
  units numeric not null default 0,
  basic numeric not null default 0,
  overtime numeric not null default 0,
  bonus numeric not null default 0,
  allowances numeric not null default 0,
  gross numeric not null default 0,
  paye numeric not null default 0,
  uif_emp numeric not null default 0,
  uif_er numeric not null default 0,
  sdl numeric not null default 0,
  other_deductions numeric not null default 0,
  net numeric not null default 0
);

-- Salary data is private: only admin and finance manager can see or change it.
do $$
declare t text;
begin
  foreach t in array array['employees','leave_records','payroll_settings','payroll_runs','payslips'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_all', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (public.my_role() in ('admin','finance_manager'))
      with check (public.my_role() in ('admin','finance_manager'))$p$, t || '_all', t);
  end loop;
end $$;
