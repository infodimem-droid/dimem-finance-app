-- =====================================================================
-- DiMEM "The Ledger" — Phase 9 migration (Payroll, HR & SARS compliance)
-- Safe to run more than once. Run AFTER phase1..phase8. Paste in Supabase > SQL Editor > New query > Run.
-- =====================================================================
-- Employee master record: everything SARS / UIF / COIDA / BCEA need
alter table employees add column if not exists surname text;
alter table employees add column if not exists first_names text;
alter table employees add column if not exists initials text;
alter table employees add column if not exists id_type text default 'rsa';          -- rsa | passport | other
alter table employees add column if not exists id_number text;
alter table employees add column if not exists passport_country text;
alter table employees add column if not exists birth_date date;
alter table employees add column if not exists gender text;
alter table employees add column if not exists nature_of_person text default 'A';   -- SARS: A, B, C (director), M
alter table employees add column if not exists res_unit text;
alter table employees add column if not exists res_street text;
alter table employees add column if not exists res_suburb text;
alter table employees add column if not exists res_city text;
alter table employees add column if not exists res_postal_code text;
alter table employees add column if not exists res_country text default 'South Africa';
alter table employees add column if not exists bank_name text;
alter table employees add column if not exists bank_branch text;
alter table employees add column if not exists bank_account text;
alter table employees add column if not exists bank_account_type text default 'Cheque';
alter table employees add column if not exists pay_method text default 'EFT';
alter table employees add column if not exists hours_per_week numeric default 40;
alter table employees add column if not exists days_per_week numeric default 5;
alter table employees add column if not exists leave_days_per_year numeric default 15;
alter table employees add column if not exists leave_opening numeric default 0;
alter table employees add column if not exists termination_reason text;
alter table employees add column if not exists retirement_type text default 'pension';  -- pension | provident | ra
alter table employees add column if not exists retirement_ee numeric default 0;
alter table employees add column if not exists retirement_er numeric default 0;
alter table employees add column if not exists medical_members int default 0;
alter table employees add column if not exists medical_ee numeric default 0;
alter table employees add column if not exists medical_er numeric default 0;
alter table employees add column if not exists tax_directive text;
alter table employees add column if not exists recurring jsonb default '[]'::jsonb;      -- standing monthly items

-- Employer (company) statutory details
create table if not exists employer_details (
  id int primary key default 1 check (id = 1),
  company_name text, trading_name text, registration_no text,
  paye_ref text, sdl_ref text, uif_ref text, coida_ref text, sic_code text, trade_class text,
  addr_unit text, addr_street text, addr_suburb text, addr_city text, addr_postal_code text, province text,
  phone text, email text,
  contact_person text, contact_position text, contact_phone text, contact_email text,
  director_name text, director_id text, director_email text,
  bank_name text, bank_branch text, bank_account text
);
insert into employer_details (id) values (1) on conflict (id) do nothing;

-- Payroll settings: medical credit and retirement limits
alter table payroll_settings add column if not exists med_credit_main numeric default 376;
alter table payroll_settings add column if not exists med_credit_extra numeric default 254;
alter table payroll_settings add column if not exists ret_cap_pct numeric default 27.5;
alter table payroll_settings add column if not exists ret_cap_amt numeric default 430000;

-- Payslips: itemised lines and statutory breakdown
alter table payslips add column if not exists items jsonb default '[]'::jsonb;
alter table payslips add column if not exists taxable numeric default 0;
alter table payslips add column if not exists nontax numeric default 0;
alter table payslips add column if not exists fringe numeric default 0;
alter table payslips add column if not exists ret_ee numeric default 0;
alter table payslips add column if not exists ret_er numeric default 0;
alter table payslips add column if not exists med_ee numeric default 0;
alter table payslips add column if not exists med_er numeric default 0;
alter table payslips add column if not exists med_credit numeric default 0;
alter table payslips add column if not exists item_ded numeric default 0;
alter table payroll_runs add column if not exists pay_date date;

-- Saved / edited payroll, HR and SARS documents (EMP201, IRP5, reports...)
create table if not exists hr_documents (
  id uuid primary key default gen_random_uuid(),
  doc_key text unique not null,            -- e.g. emp201|2026-11|  or  irp5|2027|<employee id>
  doc_type text not null,
  period text,
  employee_id uuid,
  title text,
  data jsonb not null,
  updated_by text,
  updated_at timestamptz default now()
);
do $$
declare t text;
begin
  foreach t in array array['employer_details','hr_documents'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_finance', t);
    execute format('create policy %I on %I for all to authenticated using (public.my_role() in (''admin'',''finance_manager'')) with check (public.my_role() in (''admin'',''finance_manager''))', t || '_finance', t);
  end loop;
end $$;
