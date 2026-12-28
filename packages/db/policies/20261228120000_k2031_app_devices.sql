-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table push_devices enable row level security;
alter table push_devices force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'push_devices' and policyname <> all (array['push_devices_self_only_write_delete', 'push_devices_self_only_write_insert', 'push_devices_self_only_write_update', 'push_devices_self_read']::name[]) loop execute format('drop policy %I on push_devices', r.policyname); end loop; end $$;
drop policy if exists push_devices_self_read on push_devices;
create policy push_devices_self_read on push_devices for select using ((select app.member_ok()) AND (member_id IN (SELECT app.account_members(app.user_id()))));
drop policy if exists push_devices_self_only_write_insert on push_devices;
create policy push_devices_self_only_write_insert on push_devices for insert with check (app.member_ok() AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));
drop policy if exists push_devices_self_only_write_update on push_devices;
create policy push_devices_self_only_write_update on push_devices for update using (app.member_ok() AND (tenant_id = app.tenant_id() AND member_id = app.user_id())) with check (app.member_ok() AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));
drop policy if exists push_devices_self_only_write_delete on push_devices;
create policy push_devices_self_only_write_delete on push_devices for delete using (app.member_ok() AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));
