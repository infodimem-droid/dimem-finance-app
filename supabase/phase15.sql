-- =====================================================================
-- Phase 15: Workshop clock (kiosk phone) -> timesheets.   Run ONCE in Supabase SQL editor.
-- =====================================================================
alter table employees add column if not exists punch_pin text;
create unique index if not exists employees_punch_pin_uq on employees(punch_pin) where punch_pin is not null and punch_pin <> '';

create table if not exists clock_settings (
  id int primary key default 1,
  lunch_minutes int not null default 60,          -- deducted from every shift ...
  lunch_after_hours numeric not null default 4.5, -- ... that is at least this many hours long
  min_gap_minutes int not null default 2,         -- a 2nd punch inside this time is ignored (double tap)
  updated_at timestamptz default now(),
  constraint clock_settings_one check (id = 1)
);
insert into clock_settings (id) values (1) on conflict (id) do nothing;

create table if not exists time_punches (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  lunch_minutes int,            -- lunch used for this shift (copied from settings when the punch is made; can be edited)
  hours numeric,                -- net hours = (out - in) - lunch
  source text default 'kiosk',
  note text default '',
  created_at timestamptz default now()
);
create index if not exists time_punches_emp_date on time_punches(employee_id, work_date);
create index if not exists time_punches_date on time_punches(work_date);

create table if not exists punch_attempts (id bigserial primary key, at timestamptz default now(), ok boolean);

alter table clock_settings enable row level security;
alter table time_punches enable row level security;
alter table punch_attempts enable row level security;
do $$
declare t text;
begin
  foreach t in array array['clock_settings','time_punches'] loop
    execute format('drop policy if exists %I on %I', t || '_all', t);
    execute format($p$create policy %I on %I for all to authenticated
      using (public.my_role() in ('admin','finance_manager'))
      with check (public.my_role() in ('admin','finance_manager'))$p$, t || '_all', t);
  end loop;
end $$;

-- ---- post one employee-day into the timesheet ----
create or replace function public.post_timesheet(p_emp uuid, p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare e employees%rowtype; tot numeric; hpd numeric; q numeric; ot numeric; wk boolean; hol boolean; nt text;
begin
  select * into e from employees where id = p_emp;
  if not found then return; end if;
  if not exists (select 1 from time_punches where employee_id = p_emp and work_date = p_date and clock_out is not null) then
    delete from timesheets where employee_id = p_emp and work_date = p_date and coalesce(note,'') like 'Clock:%' and qty = 0;
    return;
  end if;
  select coalesce(sum(hours),0) into tot from time_punches where employee_id = p_emp and work_date = p_date and clock_out is not null;
  hpd := coalesce(e.hours_per_week,40) / nullif(coalesce(e.days_per_week,5),0);
  hpd := coalesce(hpd, 8);
  wk := extract(isodow from p_date) < 6;
  hol := exists (select 1 from public_holidays where hdate = p_date);
  if wk and not hol then
    if e.pay_type = 'daily' then
      q := case when tot >= hpd*0.75 then 1 when tot >= hpd*0.25 then 0.5 else 0 end;
    else q := least(tot, hpd); end if;
    ot := greatest(0, tot - hpd);
  else
    ot := 0;
    if e.pay_type = 'daily' then q := round(tot / hpd, 4); else q := tot; end if;
  end if;
  select 'Clock: ' || string_agg(to_char(clock_in at time zone 'Africa/Johannesburg','HH24:MI') || '-' || to_char(clock_out at time zone 'Africa/Johannesburg','HH24:MI'), ', ' order by clock_in)
         || ' (' || round(tot,2) || ' h net, lunch ' || max(coalesce(lunch_minutes,0)) || ' min)'
    into nt from time_punches where employee_id = p_emp and work_date = p_date and clock_out is not null;
  insert into timesheets (employee_id, work_date, qty, ot_qty, note) values (p_emp, p_date, round(q,2), round(ot,2), nt)
  on conflict (employee_id, work_date) do update set qty = excluded.qty, ot_qty = excluded.ot_qty, note = excluded.note;
end $$;

-- ---- compute net hours on every change ----
create or replace function public.time_punches_calc()
returns trigger language plpgsql security definer set search_path = public as $$
declare s clock_settings%rowtype; gross numeric;
begin
  select * into s from clock_settings where id = 1;
  new.work_date := (new.clock_in at time zone 'Africa/Johannesburg')::date;
  if new.lunch_minutes is null then new.lunch_minutes := coalesce(s.lunch_minutes, 60); end if;
  if new.clock_out is not null then
    gross := extract(epoch from (new.clock_out - new.clock_in)) / 3600.0;
    new.hours := round(greatest(0, gross - case when gross >= coalesce(s.lunch_after_hours,4.5) then new.lunch_minutes / 60.0 else 0 end)::numeric, 2);
  else
    new.hours := null;
  end if;
  return new;
end $$;
drop trigger if exists time_punches_calc_t on time_punches;
create trigger time_punches_calc_t before insert or update on time_punches for each row execute function public.time_punches_calc();

create or replace function public.time_punches_post()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.post_timesheet(old.employee_id, old.work_date); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.post_timesheet(new.employee_id, new.work_date); end if;
  return null;
end $$;
drop trigger if exists time_punches_post_t on time_punches;
create trigger time_punches_post_t after insert or update or delete on time_punches for each row execute function public.time_punches_post();

-- ---- the kiosk phone calls this with the employee's code ----
create or replace function public.clock_punch(p_pin text, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e employees%rowtype; o time_punches%rowtype; s clock_settings%rowtype; at_ timestamptz; d date; res time_punches%rowtype; daytot numeric; missed boolean := false;
begin
  if public.my_role() not in ('kiosk','admin','finance_manager') then raise exception 'not allowed'; end if;
  select * into s from clock_settings where id = 1;
  at_ := least(coalesce(p_at, now()), now() + interval '1 minute');
  d := (at_ at time zone 'Africa/Johannesburg')::date;
  delete from punch_attempts where at < now() - interval '1 day';
  if (select count(*) from punch_attempts where ok = false and at > now() - interval '2 minutes') >= 5 then
    return jsonb_build_object('status','locked');
  end if;
  select * into e from employees where punch_pin = btrim(p_pin) and coalesce(status,'Active') = 'Active' limit 1;
  if not found or coalesce(btrim(p_pin),'') = '' then
    insert into punch_attempts (ok) values (false);
    return jsonb_build_object('status','invalid');
  end if;
  insert into punch_attempts (ok) values (true);
  select * into o from time_punches where employee_id = e.id and clock_out is null order by clock_in desc limit 1;
  if found and o.work_date = d and at_ >= o.clock_in then
    if at_ - o.clock_in < make_interval(mins => coalesce(s.min_gap_minutes,2)) then
      return jsonb_build_object('status','too_soon','name',e.full_name,'time',to_char(o.clock_in at time zone 'Africa/Johannesburg','HH24:MI'));
    end if;
    update time_punches set clock_out = at_ where id = o.id returning * into res;
    select coalesce(sum(hours),0) into daytot from time_punches where employee_id = e.id and work_date = d and clock_out is not null;
    return jsonb_build_object('status','out','name',e.full_name,'time',to_char(at_ at time zone 'Africa/Johannesburg','HH24:MI'),
      'in',to_char(res.clock_in at time zone 'Africa/Johannesburg','HH24:MI'),'hours',res.hours,'lunch',res.lunch_minutes,'day_total',daytot);
  end if;
  missed := found;   -- an earlier day was never clocked out
  insert into time_punches (employee_id, work_date, clock_in, source) values (e.id, d, at_, 'kiosk') returning * into res;
  return jsonb_build_object('status','in','name',e.full_name,'time',to_char(at_ at time zone 'Africa/Johannesburg','HH24:MI'),'missed_out',missed);
end $$;
revoke all on function public.clock_punch(text, timestamptz) from public;
grant execute on function public.clock_punch(text, timestamptz) to authenticated;

-- ---- the kiosk phone's login: create the user in Supabase > Authentication > Users (tick "Auto confirm"),
-- ---- then run this with that e-mail (or set the role "Kiosk" in the Ledger > Users tab):
-- update profiles set role = 'kiosk' where id = (select id from auth.users where email = 'kiosk@dimem.co.za');
