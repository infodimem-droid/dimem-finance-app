-- Phase 18: photo at every clock-in / clock-out. Run ONCE in the Supabase SQL editor (after phase15, 16, 17).
alter table time_punches add column if not exists in_photo text;
alter table time_punches add column if not exists out_photo text;
alter table time_punches add column if not exists photo_flag text;
alter table clock_settings add column if not exists require_photo boolean not null default true;
alter table clock_settings add column if not exists photo_days int not null default 45;
alter table clock_settings add column if not exists whatsapp_number text default '';

insert into storage.buckets (id, name, public) values ('clock-photos', 'clock-photos', false) on conflict (id) do nothing;
drop policy if exists clock_photos_kiosk_insert on storage.objects;
create policy clock_photos_kiosk_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'clock-photos' and public.my_role() in ('kiosk','admin','finance_manager'));
drop policy if exists clock_photos_office_all on storage.objects;
create policy clock_photos_office_all on storage.objects for all to authenticated
  using (bucket_id = 'clock-photos' and public.my_role() in ('admin','finance_manager'))
  with check (bucket_id = 'clock-photos' and public.my_role() in ('admin','finance_manager'));

-- what the phone needs to know
create or replace function public.clock_config()
returns jsonb language plpgsql security definer set search_path = public as $$
declare s clock_settings%rowtype;
begin
  if public.my_role() not in ('kiosk','admin','finance_manager') then raise exception 'not allowed'; end if;
  select * into s from clock_settings where id = 1;
  return jsonb_build_object('require_photo', coalesce(s.require_photo, true));
end $$;
grant execute on function public.clock_config() to authenticated;

-- the phone links an uploaded photo to the punch
create or replace function public.clock_attach_photo(p_punch uuid, p_kind text, p_path text, p_flag text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() not in ('kiosk','admin','finance_manager') then raise exception 'not allowed'; end if;
  if p_kind = 'in' then update time_punches set in_photo = p_path, photo_flag = coalesce(p_flag, photo_flag) where id = p_punch;
  else update time_punches set out_photo = p_path, photo_flag = coalesce(p_flag, photo_flag) where id = p_punch; end if;
end $$;
grant execute on function public.clock_attach_photo(uuid, text, text, text) to authenticated;

create or replace function public.clock_punch(p_pin text, p_at timestamptz default null, p_device text default null)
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
    update time_punches set clock_out = at_, out_device = nullif(btrim(p_device),'') where id = o.id returning * into res;
    select coalesce(sum(hours),0) into daytot from time_punches where employee_id = e.id and work_date = d and clock_out is not null;
    return jsonb_build_object('status','out','punch_id',res.id,'name',e.full_name,'time',to_char(at_ at time zone 'Africa/Johannesburg','HH24:MI'),
      'in',to_char(res.clock_in at time zone 'Africa/Johannesburg','HH24:MI'),'hours',res.hours,'lunch',res.lunch_minutes,'day_total',daytot);
  end if;
  missed := found;   -- an earlier day was never clocked out
  insert into time_punches (employee_id, work_date, clock_in, source, in_device) values (e.id, d, at_, 'kiosk', nullif(btrim(p_device),'')) returning * into res;
  return jsonb_build_object('status','in','punch_id',res.id,'name',e.full_name,'time',to_char(at_ at time zone 'Africa/Johannesburg','HH24:MI'),'missed_out',missed);
end $$;
revoke all on function public.clock_punch(text, timestamptz, text) from public;
grant execute on function public.clock_punch(text, timestamptz, text) to authenticated;
