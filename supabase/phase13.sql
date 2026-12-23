-- Phase 13: Prefab estimator (prefabricated buildings). Run once in the Supabase SQL editor.
create table if not exists prefab_estimates (
  id uuid primary key default gen_random_uuid(),
  number text,
  name text default 'New prefab project',
  client_name text default '',
  client_address text default '',
  client_id uuid references clients(id) on delete set null,
  est_date date default current_date,
  rev int default 0,
  status text default 'Draft',
  scope text default '',
  data jsonb not null default '{}'::jsonb,
  project_id uuid references projects(id) on delete set null,
  quote_ref text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- one row: the editable prefab price list (library of sections and items) and defaults
create table if not exists prefab_settings (
  id int primary key default 1,
  library jsonb,
  valid_days int default 30,
  updated_at timestamptz default now()
);
insert into prefab_settings (id) values (1) on conflict (id) do nothing;

alter table projects add column if not exists prefab_estimate_id uuid references prefab_estimates(id) on delete set null;
alter table quotes add column if not exists prefab_estimate_id uuid references prefab_estimates(id) on delete set null;

alter table prefab_estimates enable row level security;
alter table prefab_settings enable row level security;
do $$
declare t text;
begin
  foreach t in array array['prefab_estimates','prefab_settings'] loop
    execute format('drop policy if exists %I on %I', t || '_all', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (public.my_role() in ('admin','finance_manager','project_manager','estimator'))
      with check (public.my_role() in ('admin','finance_manager','project_manager','estimator'))$p$, t || '_all', t);
  end loop;
end $$;
