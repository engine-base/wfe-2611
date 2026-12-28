-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table member_skill_uses enable row level security;
alter table member_skill_uses force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'member_skill_uses' and policyname <> all (array['member_skill_uses_own']::name[]) loop execute format('drop policy %I on member_skill_uses', r.policyname); end loop; end $$;
drop policy if exists member_skill_uses_own on member_skill_uses;
create policy member_skill_uses_own on member_skill_uses for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

alter table member_skill_runs enable row level security;
alter table member_skill_runs force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'member_skill_runs' and policyname <> all (array['member_skill_runs_own']::name[]) loop execute format('drop policy %I on member_skill_runs', r.policyname); end loop; end $$;
drop policy if exists member_skill_runs_own on member_skill_runs;
create policy member_skill_runs_own on member_skill_runs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));
