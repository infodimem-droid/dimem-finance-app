-- =====================================================================
-- DiMEM "The Ledger" — Phase 3 migration (sectioned quotations / tenders)
-- Adds a "layout" setting to quotes and invoices. Safe to run more than once.
-- Paste into Supabase > SQL Editor > New query > Run.
-- RUN THIS BEFORE you deploy the new code.
-- =====================================================================
alter table quotes   add column if not exists layout text not null default 'detailed';
alter table invoices add column if not exists layout text not null default 'detailed';
