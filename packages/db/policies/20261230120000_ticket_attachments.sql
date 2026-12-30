-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table attachments enable row level security;
alter table attachments force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'attachments' and policyname <> all (array['attachments_ops_read_with_grant', 'attachments_permission_write_delete', 'attachments_permission_write_insert', 'attachments_permission_write_update', 'attachments_tenant_read']::name[]) loop execute format('drop policy %I on attachments', r.policyname); end loop; end $$;
drop policy if exists attachments_tenant_read on attachments;
create policy attachments_tenant_read on attachments for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.attachment_seen(id, owner_type, owner_id, scope_id, uploaded_by)));
drop policy if exists attachments_permission_write_insert on attachments;
create policy attachments_permission_write_insert on attachments for insert with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'attachments', scope_id, 'edit')));
drop policy if exists attachments_permission_write_update on attachments;
create policy attachments_permission_write_update on attachments for update using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'attachments', scope_id, 'edit'))) with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'attachments', scope_id, 'edit')));
drop policy if exists attachments_permission_write_delete on attachments;
create policy attachments_permission_write_delete on attachments for delete using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'attachments', scope_id, 'edit')));
drop policy if exists attachments_ops_read_with_grant on attachments;
create policy attachments_ops_read_with_grant on attachments for select using (app.ops_grant_ok(attachments.tenant_id));

alter table attachment_settings enable row level security;
alter table attachment_settings force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'attachment_settings' and policyname <> all (array['attachment_settings_tenant_read']::name[]) loop execute format('drop policy %I on attachment_settings', r.policyname); end loop; end $$;
drop policy if exists attachment_settings_tenant_read on attachment_settings;
create policy attachment_settings_tenant_read on attachment_settings for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));
