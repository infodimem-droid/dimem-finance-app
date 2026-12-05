-- =====================================================================
-- DiMEM "The Ledger" — Phase 7 migration
-- Employee categories, estimate->project links, Job Costing, email templates & log.
-- Safe to run more than once. Run phase1..phase6 first, in order.
-- Paste into Supabase > SQL Editor > New query > Run. RUN BEFORE deploying the code.
-- =====================================================================
alter table employees add column if not exists category text not null default 'Permanent Employee';

alter table steel_estimates add column if not exists client_id uuid references clients(id) on delete set null;
alter table projects add column if not exists estimate_id uuid references steel_estimates(id) on delete set null;
alter table projects add column if not exists estimate_number text default '';
alter table projects add column if not exists client_id uuid references clients(id) on delete set null;
alter table quotes add column if not exists project_id uuid references projects(id) on delete set null;
alter table quotes add column if not exists estimate_id uuid references steel_estimates(id) on delete set null;
alter table invoices add column if not exists project_id uuid references projects(id) on delete set null;
alter table invoices add column if not exists quote_ref text default '';

create table if not exists job_costs (
  id uuid primary key default gen_random_uuid(),
  link_type text not null check (link_type in ('project','quotation','invoice','job_card')),
  project_id uuid references projects(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  job_card_id uuid references job_cards(id) on delete set null,
  client_name text default '',
  project_name text default '',
  quote_ref text default '',
  invoice_ref text default '',
  job_ref text default '',
  project_status text default '',
  category text not null default 'Materials',  -- Labour | Materials | Purchases | Subcontractor | Transport | Other
  description text default '',
  supplier text default '',
  qty numeric not null default 1,
  unit_cost numeric not null default 0,
  amount numeric not null default 0,
  cost_date date not null default current_date,
  created_by text default '',
  created_at timestamptz default now()
);
alter table job_costs enable row level security;
drop policy if exists job_costs_all on job_costs;
create policy job_costs_all on job_costs for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager'))
  with check (public.my_role() in ('admin','finance_manager','project_manager'));

create table if not exists email_templates (
  kind text primary key,            -- quotation | invoice | statement | purchase_order | job_card | report
  subject text not null,
  body text not null
);
alter table email_templates enable row level security;
drop policy if exists email_templates_read on email_templates;
create policy email_templates_read on email_templates for select to authenticated using (true);
drop policy if exists email_templates_write on email_templates;
create policy email_templates_write on email_templates for all to authenticated
  using (public.my_role() in ('admin','finance_manager')) with check (public.my_role() in ('admin','finance_manager'));

create table if not exists email_log (
  id uuid primary key default gen_random_uuid(),
  doc_type text default '',
  doc_ref text default '',
  client_name text default '',
  to_addr text default '',
  cc_addr text default '',
  bcc_addr text default '',
  subject text default '',
  method text default '',           -- gmail | mail app | share | download
  status text not null default 'Prepared',  -- Prepared | Sent
  sent_by text default '',
  created_at timestamptz default now(),
  sent_at timestamptz
);
alter table email_log enable row level security;
drop policy if exists email_log_all on email_log;
create policy email_log_all on email_log for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'))
  with check (public.my_role() in ('admin','finance_manager','project_manager','estimator','workshop_supervisor'));

-- Job cards are linked to the quotation and invoice they came from (created automatically with each invoice)
alter table job_cards add column if not exists quote_id uuid references quotes(id) on delete set null;
alter table job_cards add column if not exists quote_ref text default '';
alter table job_cards add column if not exists invoice_id uuid references invoices(id) on delete set null;
alter table job_cards add column if not exists invoice_ref text default '';
alter table job_cards add column if not exists auto_created boolean not null default false;
-- Invoices are created by finance/admin; the job card made with them must be allowed for those roles (already true: job_cards_write).
