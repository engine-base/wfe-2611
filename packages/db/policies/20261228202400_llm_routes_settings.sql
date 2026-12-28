-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table llm_route_kinds enable row level security;
alter table llm_route_kinds force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'llm_route_kinds' and policyname <> all (array['llm_route_kinds_all_read']::name[]) loop execute format('drop policy %I on llm_route_kinds', r.policyname); end loop; end $$;
drop policy if exists llm_route_kinds_all_read on llm_route_kinds;
create policy llm_route_kinds_all_read on llm_route_kinds for select using (coalesce(current_setting('app.user_id', true), '') <> '' AND (true));

alter table llm_providers enable row level security;
alter table llm_providers force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'llm_providers' and policyname <> all (array['llm_providers_all_read']::name[]) loop execute format('drop policy %I on llm_providers', r.policyname); end loop; end $$;
drop policy if exists llm_providers_all_read on llm_providers;
create policy llm_providers_all_read on llm_providers for select using (coalesce(current_setting('app.user_id', true), '') <> '' AND (true));

alter table llm_keys enable row level security;
alter table llm_keys force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'llm_keys' and policyname <> all (array['llm_keys_no_direct']::name[]) loop execute format('drop policy %I on llm_keys', r.policyname); end loop; end $$;
drop policy if exists llm_keys_no_direct on llm_keys;
create policy llm_keys_no_direct on llm_keys for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));
