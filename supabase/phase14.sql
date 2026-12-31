-- Phase 14: one "Project Costing" worksheet area (Steel, Prefab, Construction, Electrical, Mechanical).
-- Run once in the Supabase SQL editor, AFTER phase13.sql.
alter table prefab_estimates add column if not exists trade text not null default 'prefab';
create index if not exists prefab_estimates_trade_idx on prefab_estimates(trade);

-- one price-list row per trade: 1 = prefab, 2 = construction, 3 = electrical, 4 = mechanical
insert into prefab_settings (id) values (2), (3), (4) on conflict (id) do nothing;
