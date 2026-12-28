-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table disclosure_settings enable row level security;
alter table disclosure_settings force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'disclosure_settings' and policyname <> all (array['disclosure_settings_ops_all']::name[]) loop execute format('drop policy %I on disclosure_settings', r.policyname); end loop; end $$;
drop policy if exists disclosure_settings_ops_all on disclosure_settings;
create policy disclosure_settings_ops_all on disclosure_settings for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');
