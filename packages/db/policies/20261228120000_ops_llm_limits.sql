-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ops_llm_limits enable row level security;
alter table ops_llm_limits force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ops_llm_limits' and policyname <> all (array['ops_llm_limits_ops_all']::name[]) loop execute format('drop policy %I on ops_llm_limits', r.policyname); end loop; end $$;
drop policy if exists ops_llm_limits_ops_all on ops_llm_limits;
create policy ops_llm_limits_ops_all on ops_llm_limits for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');
