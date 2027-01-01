-- Phase 17: allow the "kiosk" role (workshop clock phone). Run ONCE in the Supabase SQL editor.
-- Fixes: new row for relation "profiles" violates check constraint "profiles_role_check"
alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (lower(role) in (
  'admin','finance_manager','project_manager','estimator','workshop_supervisor','store_controller',
  'employee','contractor','viewer','kiosk'
)) not valid;   -- "not valid" = existing rows are not re-checked, so nothing can fail
