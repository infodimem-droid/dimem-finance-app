-- Phase 19: Air con & Refrigeration worksheet (price-list row 5). Run once, AFTER phase14.sql.
insert into prefab_settings (id) values (5) on conflict (id) do nothing;
