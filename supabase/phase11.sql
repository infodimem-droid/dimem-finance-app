-- Phase 11: adjustable payroll period start day
alter table payroll_settings add column if not exists period_start_day int default 26;
-- employees entering their own timesheet need to read the period setting (it holds no personal data)
alter table payroll_settings enable row level security;
drop policy if exists payroll_settings_read on payroll_settings;
create policy payroll_settings_read on payroll_settings for select to authenticated using (true);
