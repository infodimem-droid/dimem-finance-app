-- =====================================================================
-- DiMEM "The Ledger" — Phase 4 migration (timesheets)
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.
-- RUN THIS BEFORE you deploy the new code (needs phase1.sql first).
-- =====================================================================
create table if not exists timesheets (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  qty numeric not null default 0,   -- hours (hourly staff) or days (daily staff: 1, 0.5 ...)
  note text default '',
  created_at timestamptz default now(),
  unique (employee_id, work_date)
);
alter table timesheets enable row level security;
drop policy if exists timesheets_all on timesheets;
create policy timesheets_all on timesheets for all to authenticated
  using (public.my_role() in ('admin','finance_manager'))
  with check (public.my_role() in ('admin','finance_manager'));
