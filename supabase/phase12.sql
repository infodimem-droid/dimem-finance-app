-- Phase 12: terms & conditions on quotations
alter table branding add column if not exists terms_enabled boolean not null default true;
alter table branding add column if not exists terms_text text not null default '';
alter table quotes add column if not exists terms jsonb;
-- new letterhead texts
alter table branding add column if not exists logo_tagline text;
alter table branding add column if not exists est_line text;

-- letters (formal letters typed and printed from the app)
create table if not exists letters (
  id uuid primary key default gen_random_uuid(),
  ref text, letter_date date, category text, subject text, your_ref text,
  recipient jsonb, salutation text, body text, closing text, signatory jsonb, cc text, enclosures text,
  created_at timestamptz not null default now()
);
alter table letters enable row level security;
drop policy if exists letters_all on letters;
create policy letters_all on letters for all to authenticated
  using (public.my_role() in ('admin','finance_manager','project_manager'))
  with check (public.my_role() in ('admin','finance_manager','project_manager'));
