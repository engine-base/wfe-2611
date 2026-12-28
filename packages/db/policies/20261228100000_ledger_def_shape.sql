-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ledger_field_types enable row level security;
alter table ledger_field_types force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_field_types' and policyname <> all (array['ledger_field_types_no_direct']::name[]) loop execute format('drop policy %I on ledger_field_types', r.policyname); end loop; end $$;
drop policy if exists ledger_field_types_no_direct on ledger_field_types;
create policy ledger_field_types_no_direct on ledger_field_types for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));

alter table ledger_field_roles enable row level security;
alter table ledger_field_roles force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_field_roles' and policyname <> all (array['ledger_field_roles_no_direct']::name[]) loop execute format('drop policy %I on ledger_field_roles', r.policyname); end loop; end $$;
drop policy if exists ledger_field_roles_no_direct on ledger_field_roles;
create policy ledger_field_roles_no_direct on ledger_field_roles for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));

alter table ledger_limits enable row level security;
alter table ledger_limits force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_limits' and policyname <> all (array['ledger_limits_tenant_read']::name[]) loop execute format('drop policy %I on ledger_limits', r.policyname); end loop; end $$;
drop policy if exists ledger_limits_tenant_read on ledger_limits;
create policy ledger_limits_tenant_read on ledger_limits for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

alter table ledger_field_fills enable row level security;
alter table ledger_field_fills force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_field_fills' and policyname <> all (array['ledger_field_fills_tenant_read']::name[]) loop execute format('drop policy %I on ledger_field_fills', r.policyname); end loop; end $$;
drop policy if exists ledger_field_fills_tenant_read on ledger_field_fills;
create policy ledger_field_fills_tenant_read on ledger_field_fills for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));
