-- Phase 12: terms & conditions on quotations
alter table branding add column if not exists terms_enabled boolean not null default true;
alter table branding add column if not exists terms_text text not null default '';
alter table quotes add column if not exists terms jsonb;
