-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table knowledge_uploads enable row level security;
alter table knowledge_uploads force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'knowledge_uploads' and policyname <> all (array['knowledge_uploads_own']::name[]) loop execute format('drop policy %I on knowledge_uploads', r.policyname); end loop; end $$;
drop policy if exists knowledge_uploads_own on knowledge_uploads;
create policy knowledge_uploads_own on knowledge_uploads for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

alter table knowledge_upload_settings enable row level security;
alter table knowledge_upload_settings force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'knowledge_upload_settings' and policyname <> all (array['knowledge_upload_settings_tenant_read']::name[]) loop execute format('drop policy %I on knowledge_upload_settings', r.policyname); end loop; end $$;
drop policy if exists knowledge_upload_settings_tenant_read on knowledge_upload_settings;
create policy knowledge_upload_settings_tenant_read on knowledge_upload_settings for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));
