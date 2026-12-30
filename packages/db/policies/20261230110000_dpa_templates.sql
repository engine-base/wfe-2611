-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table dpa_templates enable row level security;
alter table dpa_templates force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'dpa_templates' and policyname <> all (array['dpa_templates_ops_all']::name[]) loop execute format('drop policy %I on dpa_templates', r.policyname); end loop; end $$;
drop policy if exists dpa_templates_ops_all on dpa_templates;
create policy dpa_templates_ops_all on dpa_templates for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');

alter table dpa_uploads enable row level security;
alter table dpa_uploads force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'dpa_uploads' and policyname <> all (array['dpa_uploads_ops_all']::name[]) loop execute format('drop policy %I on dpa_uploads', r.policyname); end loop; end $$;
drop policy if exists dpa_uploads_ops_all on dpa_uploads;
create policy dpa_uploads_ops_all on dpa_uploads for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');
