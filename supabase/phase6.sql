-- =====================================================================
-- DiMEM "The Ledger" — Phase 6 migration
-- Workshop job cards, Documents library, Users & roles, employee self-service.
-- Safe to run more than once. Needs phase1, phase2, phase4 and phase5 first.
-- Paste into Supabase > SQL Editor > New query > Run. RUN BEFORE deploying the code.
-- =====================================================================

-- 1. Workshop job cards ------------------------------------------------
create table if not exists job_cards (
  id uuid primary key default gen_random_uuid(),
  number text not null,
  title text not null,
  client_name text default '',
  project_id uuid references projects(id) on delete set null,
  status text not null default 'Open',      -- Open | In progress | Waiting | Done | Invoiced
  priority text not null default 'Normal',  -- Low | Normal | High | Urgent
  due_date date,
  assigned_to text default '',
  quoted numeric not null default 0,        -- amount quoted to the client (for cost comparison)
  labour_rate numeric not null default 0,   -- cost per hour used for labour cost
  description text default '',
  hours jsonb not null default '[]'::jsonb, -- [{id,date,person,hours,note}]
  created_at timestamptz default now(),
  completed_date date
);
alter table stock_moves add column if not exists job_id uuid references job_cards(id) on delete set null;
alter table job_cards enable row level security;
drop policy if exists job_cards_read on job_cards;
create policy job_cards_read on job_cards for select to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor','store_controller'));
drop policy if exists job_cards_write on job_cards;
create policy job_cards_write on job_cards for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','workshop_supervisor'))
  with check (public.my_role() in ('admin','finance_manager','project_manager','workshop_supervisor'));

-- 2. Documents library -------------------------------------------------
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text default 'Other',
  project_id uuid references projects(id) on delete set null,
  client_name text default '',
  path text not null,
  size bigint default 0,
  mime text default '',
  notes text default '',
  uploaded_by text default '',
  created_at timestamptz default now()
);
alter table documents enable row level security;
drop policy if exists documents_all on documents;
create policy documents_all on documents for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'))
  with check (public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'));

insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict (id) do nothing;
drop policy if exists documents_files_all on storage.objects;
create policy documents_files_all on storage.objects for all to authenticated
  using (bucket_id = 'documents' and public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'))
  with check (bucket_id = 'documents' and public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'));

-- 3. Users & roles: the admin can see and change everybody's role -------
alter table profiles enable row level security;
drop policy if exists profiles_self_read on profiles;
create policy profiles_self_read on profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_admin_all on profiles;
create policy profiles_admin_all on profiles for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- 4. Employee self-service ("My work") ----------------------------------
-- An employee (role = employee) is matched to their employee record by e-mail address.
create or replace function public.my_employee_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from employees where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
create or replace function public.run_is_final(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from payroll_runs where id = rid and status = 'final')
$$;
drop policy if exists employees_self_read on employees;
create policy employees_self_read on employees for select to authenticated using (id in (select public.my_employee_ids()));
drop policy if exists timesheets_self on timesheets;
create policy timesheets_self on timesheets for all to authenticated
  using (employee_id in (select public.my_employee_ids()))
  with check (employee_id in (select public.my_employee_ids()));
drop policy if exists payslips_self_read on payslips;
create policy payslips_self_read on payslips for select to authenticated
  using (employee_id in (select public.my_employee_ids()) and public.run_is_final(run_id));
drop policy if exists payroll_runs_self_read on payroll_runs;
create policy payroll_runs_self_read on payroll_runs for select to authenticated using (status = 'final' and public.my_role() = 'employee');

-- 5. Workshop supervisors / project managers may issue stock to a job card (only rows linked to a job)
drop policy if exists stock_moves_job_issue on stock_moves;
create policy stock_moves_job_issue on stock_moves for all to authenticated
  using (job_id is not null and public.my_role() in ('project_manager','workshop_supervisor'))
  with check (job_id is not null and public.my_role() in ('project_manager','workshop_supervisor'));
