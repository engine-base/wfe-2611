-- K-2021 スキル（画面 /ai/skills・行為 A81／運営が配る口・行為 A59・D-200.9）
--   運営が配ったスキル（distributions の kind_id = 'skill'・版は distribution_versions.snapshot・会社への配りは tenant_distributions）を
--   会社の人が読み、1 人ずつ「自分のAI で使う」を選び、管理者が「全員に使わせない」を選び、自分のAI が「使った」を残す。
--   ① 表 member_skill_uses（1 人ずつの使う）・member_skill_runs（使った記録・足すだけ）。読めるのは自分の行だけ・書くのは関数だけ
--   ② 会社の側の関数 5 つ（読む・自分の切り替え・全員の切り替え・使った記録を読む・足す）と中で使う 2 つ（人の確かめ・1 行の形）
--   ③ 運営の側の関数 4 つ（一覧・作る・版を出す・プランで配る）と中で使う 1 つ（1 行の形）
--   凍結の表（skills・skill_versions・skill_attachments）は使わない。今ある表の列・行・制約は変えない。
--   やり直しても同じ結果になる書き方（if not exists・create or replace）。

-- ---------------------------------------------------------------- ① 表
create table if not exists member_skill_uses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  distribution_id uuid not null references distributions(id),
  in_use boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);
create unique index if not exists member_skill_uses_uq on member_skill_uses (tenant_id, member_id, distribution_id);
create index if not exists member_skill_uses_distribution_idx on member_skill_uses (distribution_id);
create index if not exists member_skill_uses_member_idx on member_skill_uses (member_id);
drop trigger if exists member_skill_uses_updated_at on member_skill_uses;
create trigger member_skill_uses_updated_at before update on member_skill_uses for each row execute function app.set_updated_at();

create table if not exists member_skill_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  distribution_id uuid not null references distributions(id),
  ticket_id uuid not null references tickets(id),
  note text not null,
  used_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists member_skill_runs_recent_idx
  on member_skill_runs (tenant_id, member_id, distribution_id, used_at desc, id desc);
create index if not exists member_skill_runs_ticket_idx on member_skill_runs (ticket_id);
create index if not exists member_skill_runs_member_idx on member_skill_runs (member_id);
create index if not exists member_skill_runs_distribution_idx on member_skill_runs (distribution_id);

revoke all on member_skill_uses, member_skill_runs from kaname_app;
grant select on member_skill_uses, member_skill_runs to kaname_app;

alter table member_skill_uses enable row level security;
alter table member_skill_uses force row level security;
alter table member_skill_runs enable row level security;
alter table member_skill_runs force row level security;
drop policy if exists member_skill_uses_own on member_skill_uses;
create policy member_skill_uses_own on member_skill_uses for select
  using ((select app.member_ok()) and (tenant_id = app.tenant_id() and member_id = app.user_id()));
drop policy if exists member_skill_runs_own on member_skill_runs;
create policy member_skill_runs_own on member_skill_runs for select
  using ((select app.member_ok()) and (tenant_id = app.tenant_id() and member_id = app.user_id()));

insert into target_kinds (key, label) values
  ('member_skill_uses', 'member_skill_uses'), ('member_skill_runs', 'member_skill_runs')
on conflict do nothing;

-- ---------------------------------------------------------------- ② 会社の側
-- 自分のAI を持つ人か（閲覧のみの人・ゲストは false）
create or replace function app.member_skill_can() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.user_id() is not null and app.tenant_id() is not null and coalesce(app.member_ok(), false)
     and not exists (select 1 from tenant_memberships m
                      where m.member_id = app.user_id() and m.tenant_id = app.tenant_id()
                        and m.role = 'viewer' and m.status = 'active' and m.deleted_at is null)
$$;

-- 配りの 1 行 → SkillItem（鍵 11）。今の会社の行でなければ null
create or replace function app.member_skill_row(p_td uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', d.id,
    'key', d.key,
    'name', coalesce(d.name, d.key),
    'summary', coalesce(v.snapshot->>'summary', ''),
    'does', coalesce(v.snapshot->>'does', ''),
    -- none・approval のどちらでもなければ approval（外に出る側に倒す）
    'out', case when v.snapshot->>'out' = 'none' then 'none' else 'approval' end,
    'service', case when jsonb_typeof(v.snapshot->'service') = 'object' then jsonb_build_object(
        'name', coalesce(v.snapshot->'service'->>'name', ''),
        'linked', exists (select 1 from credentials c
                           where c.tenant_id = td.tenant_id and c.name = v.snapshot->'service'->>'credential_name'
                             and c.deleted_at is null and c.revoked_at is null
                             and (c.layer = 'workspace' or (c.layer = 'personal' and c.owner_member_id = app.user_id()))))
      else null end,
    'version', coalesce(td.version_in_use, d.current_version),
    'released_at', to_char(v.released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'in_use', coalesce((select u.in_use from member_skill_uses u
                         where u.tenant_id = td.tenant_id and u.member_id = app.user_id() and u.distribution_id = d.id), false),
    'workspace_off', td.enabled is false)
    from tenant_distributions td
    join distributions d on d.id = td.distribution_id
    left join distribution_versions v
      on v.distribution_id = d.id and v.version = coalesce(td.version_in_use, d.current_version)
   where td.id = p_td and td.tenant_id = app.tenant_id()
$$;

-- 読む：今の会社に配られたスキルの一覧と meta
create or replace function app.member_skills() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_rows jsonb;
begin
  if not app.member_skill_can() then return jsonb_build_object('error', 'forbidden'); end if;
  select coalesce(jsonb_agg(app.member_skill_row(td.id) order by d.created_at, d.id), '[]'::jsonb) into v_rows
    from tenant_distributions td
    join distributions d on d.id = td.distribution_id
   where td.tenant_id = app.tenant_id() and td.deleted_at is null
     and d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null;
  return jsonb_build_object(
    'data', v_rows,
    'meta', jsonb_build_object(
      'count', jsonb_array_length(v_rows),
      'using', (select count(*) from jsonb_array_elements(v_rows) e
                 where (e->>'in_use')::boolean and not (e->>'workspace_off')::boolean),
      'can_manage', coalesce(app.is_admin(app.user_id()), false)));
end $$;

-- 自分のAI で使うかを切り替える
create or replace function app.member_skill_set(p_id uuid, p_use boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_td tenant_distributions; v_row jsonb; v_now boolean;
begin
  if not app.member_skill_can() then return jsonb_build_object('error', 'forbidden'); end if;
  select td.* into v_td
    from tenant_distributions td
    join distributions d on d.id = td.distribution_id
   where td.tenant_id = app.tenant_id() and td.distribution_id = p_id and td.deleted_at is null
     and d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null
     for share of td;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  v_row := app.member_skill_row(v_td.id);
  if p_use then
    if v_td.enabled is false then return jsonb_build_object('error', 'workspace_off'); end if;
    if v_row->'service' <> 'null'::jsonb and not (v_row->'service'->>'linked')::boolean then
      return jsonb_build_object('error', 'no_login');
    end if;
  end if;
  v_now := (v_row->>'in_use')::boolean;
  if v_now is not distinct from p_use then return jsonb_build_object('ok', true, 'row', v_row); end if;
  insert into member_skill_uses (tenant_id, member_id, distribution_id, in_use, created_by, updated_by)
  values (app.tenant_id(), app.user_id(), p_id, p_use, app.user_id(), app.user_id())
  on conflict (tenant_id, member_id, distribution_id)
    do update set in_use = excluded.in_use, updated_by = excluded.updated_by;
  perform app.record_audit('skill.use', 'tenant_distributions', v_td.id::text, 'C2', jsonb_build_object('use', p_use));
  return jsonb_build_object('ok', true, 'row', app.member_skill_row(v_td.id));
end $$;

-- ワークスペースの全員に使わせないを切り替える（管理者だけ）。1 人ずつの「使う」の行は変えない
create or replace function app.workspace_skill_set(p_id uuid, p_off boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_td tenant_distributions;
begin
  if not app.member_skill_can() or not coalesce(app.is_admin(app.user_id()), false) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select td.* into v_td
    from tenant_distributions td
    join distributions d on d.id = td.distribution_id
   where td.tenant_id = app.tenant_id() and td.distribution_id = p_id and td.deleted_at is null
     and d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null
     for update of td;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if (v_td.enabled is false) is distinct from p_off then
    update tenant_distributions
       set enabled = not p_off, disabled_by = case when p_off then app.user_id() end, updated_by = app.user_id()
     where id = v_td.id;
    perform app.record_audit('skill.workspace_off', 'tenant_distributions', v_td.id::text, 'C2', jsonb_build_object('off', p_off));
  end if;
  return jsonb_build_object('ok', true, 'row', app.member_skill_row(v_td.id));
end $$;

-- 使った記録の 1 行 → SkillRun（鍵 5）。関数の中だけで使う形なので、足す・読むの 2 か所で同じ式を書く
-- 使った記録を足す（自分のAI がスキルをチケットに使った時）
create or replace function app.member_skill_run_add(p_id uuid, p_ticket uuid, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_td tenant_distributions; v_row jsonb; v_title text; v_run member_skill_runs;
begin
  if not app.member_skill_can() then return jsonb_build_object('error', 'forbidden'); end if;
  select td.* into v_td
    from tenant_distributions td
    join distributions d on d.id = td.distribution_id
   where td.tenant_id = app.tenant_id() and td.distribution_id = p_id and td.deleted_at is null
     and d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null
     for share of td;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  select t.title into v_title from tickets t
   where t.id = p_ticket and t.tenant_id = app.tenant_id() and t.deleted_at is null and app.ticket_visible(t.id);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  v_row := app.member_skill_row(v_td.id);
  if v_td.enabled is false then return jsonb_build_object('error', 'workspace_off'); end if;
  if v_row->'service' <> 'null'::jsonb and not (v_row->'service'->>'linked')::boolean then
    return jsonb_build_object('error', 'no_login');
  end if;
  if not (v_row->>'in_use')::boolean then return jsonb_build_object('error', 'not_using'); end if;
  insert into member_skill_runs (tenant_id, member_id, distribution_id, ticket_id, note, created_by)
  values (app.tenant_id(), app.user_id(), p_id, p_ticket, btrim(p_note), app.user_id())
  returning * into v_run;
  perform app.record_audit('skill.used', 'tickets', p_ticket::text, 'C2', jsonb_build_object('distribution_id', p_id));
  return jsonb_build_object('ok', true, 'row', jsonb_build_object(
    'id', v_run.id, 'ticket_id', v_run.ticket_id, 'ticket_title', coalesce(v_title, ''), 'note', v_run.note,
    'used_at', to_char(v_run.used_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
end $$;

-- 使った記録を読む（本人の分・消していない見えるチケットの分・新しい順）
create or replace function app.member_skill_runs(p_id uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_rows jsonb;
begin
  if not app.member_skill_can() then return jsonb_build_object('error', 'forbidden'); end if;
  if not exists (select 1 from tenant_distributions td join distributions d on d.id = td.distribution_id
                  where td.tenant_id = app.tenant_id() and td.distribution_id = p_id and td.deleted_at is null
                    and d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null) then
    return jsonb_build_object('error', 'not_found');
  end if;
  select coalesce(jsonb_agg(x.j order by x.used_at desc, x.id desc), '[]'::jsonb) into v_rows
    from (select r.used_at, r.id, jsonb_build_object(
                   'id', r.id, 'ticket_id', r.ticket_id, 'ticket_title', coalesce(t.title, ''), 'note', r.note,
                   'used_at', to_char(r.used_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) as j
            from member_skill_runs r
            join tickets t on t.id = r.ticket_id and t.deleted_at is null
           where r.tenant_id = app.tenant_id() and r.member_id = app.user_id() and r.distribution_id = p_id
             and app.ticket_visible(t.id)
           order by r.used_at desc, r.id desc
           limit greatest(coalesce(p_limit, 1), 1)) x;
  return jsonb_build_object('data', v_rows);
end $$;

-- ---------------------------------------------------------------- ③ 運営の側
-- 配るもの（スキル）の 1 行 → OpsSkillRow（鍵 12）
create or replace function app.skill_row_for_ops(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', d.id,
    'key', d.key,
    'name', coalesce(d.name, d.key),
    'state', case when d.plan_ids is null then 'draft' when cardinality(d.plan_ids) > 0 then 'live' else 'stopped' end,
    'version', d.current_version,
    'summary', coalesce(v.snapshot->>'summary', ''),
    'does', coalesce(v.snapshot->>'does', ''),
    'out', case when v.snapshot->>'out' = 'none' then 'none' else 'approval' end,
    'service', case when jsonb_typeof(v.snapshot->'service') = 'object' then v.snapshot->'service' else null end,
    'plan_ids', coalesce(to_jsonb(d.plan_ids), '[]'::jsonb),
    'places', (select count(*) from tenant_distributions td where td.distribution_id = d.id and td.deleted_at is null),
    'last_released_at', to_char(v.released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    from distributions d
    left join distribution_versions v on v.distribution_id = d.id and v.version = d.current_version
   where d.id = p_id
$$;

create or replace function app.ops_skills() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('distribute');
  return (select coalesce(jsonb_agg(app.skill_row_for_ops(d.id) order by d.created_at, d.id), '[]'::jsonb)
            from distributions d
           where d.tenant_id = app.ops_tenant_id() and d.kind_id = 'skill' and d.deleted_at is null);
end $$;

-- 作る：下書き（配るプランは null）・版 1
create or replace function app.ops_skill_create(p_key text, p_name text, p_snapshot jsonb, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_id uuid;
begin
  perform app.ops_require('distribute');
  -- 同じ key は消した物も数える（表の一意の決まり (tenant_id, key) と同じ）
  if exists (select 1 from distributions d where d.tenant_id = app.ops_tenant_id() and d.key = p_key) then
    return jsonb_build_object('error', 'same_key');
  end if;
  insert into distributions (tenant_id, kind_id, key, name, current_version, plan_ids, is_locked, created_by, updated_by)
  values (app.ops_tenant_id(), 'skill', p_key, p_name, 1, null, false, app.user_id(), app.user_id())
  returning id into v_id;
  insert into distribution_versions (distribution_id, version, snapshot, released_at, released_by, change_reason)
  values (v_id, 1, p_snapshot, now(), app.user_id(), btrim(p_reason));
  perform app.record_ops_audit(app.ops_tenant_id(), 'skill.create', 'distributions', v_id::text, null,
    jsonb_build_object('target_label', p_name, 'reason', btrim(p_reason)));
  return jsonb_build_object('data', app.skill_row_for_ops(v_id));
end $$;

-- 新しい版を出す：名前と中身が今の版と同じなら出さない
create or replace function app.ops_skill_release(p_id uuid, p_name text, p_snapshot jsonb, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare d distributions; v_name text; v_now jsonb; v_next int;
begin
  perform app.ops_require('distribute');
  select x.* into d from distributions x
   where x.id = p_id and x.tenant_id = app.ops_tenant_id() and x.kind_id = 'skill' and x.deleted_at is null
     for update;
  if not found then raise exception 'スキルが無い' using errcode = 'no_data_found'; end if;
  v_name := coalesce(p_name, d.name);
  select v.snapshot into v_now from distribution_versions v where v.distribution_id = d.id and v.version = d.current_version;
  if v_name is not distinct from d.name and v_now is not distinct from p_snapshot then
    return jsonb_build_object('error', 'same');
  end if;
  v_next := coalesce(d.current_version, 0) + 1;
  insert into distribution_versions (distribution_id, version, snapshot, released_at, released_by, change_reason)
  values (d.id, v_next, p_snapshot, now(), app.user_id(), btrim(p_reason));
  update distributions set name = v_name, current_version = v_next, updated_by = app.user_id() where id = d.id;
  perform app.record_ops_audit(app.ops_tenant_id(), 'skill.release', 'distributions', d.id::text, null,
    jsonb_build_object('target_label', v_name, 'version', v_next, 'reason', btrim(p_reason)));
  return jsonb_build_object('data', app.skill_row_for_ops(d.id));
end $$;

-- プランで配る：配るプランの会社に行を足し、外れた会社の行に消した印。前から在る行・1 人ずつの値・使った記録は変えない
create or replace function app.ops_skill_deal(p_id uuid, p_plans uuid[], p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare d distributions; v_plans uuid[]; v_added int; v_removed int;
begin
  perform app.ops_require('distribute');
  select x.* into d from distributions x
   where x.id = p_id and x.tenant_id = app.ops_tenant_id() and x.kind_id = 'skill' and x.deleted_at is null
     for update;
  if not found then raise exception 'スキルが無い' using errcode = 'no_data_found'; end if;
  -- 同じ id は 1 つに数える（渡された順は残す）
  v_plans := coalesce(array(select u.x from unnest(coalesce(p_plans, '{}'::uuid[])) with ordinality u(x, o)
                             group by u.x order by min(u.o)), '{}'::uuid[]);
  if exists (select 1 from unnest(v_plans) u(x)
              where u.x is null or not exists (select 1 from plans p
                                where p.id = u.x and p.tenant_id = app.ops_tenant_id() and p.deleted_at is null)) then
    return jsonb_build_object('error', 'bad_plan');
  end if;
  update distributions set plan_ids = v_plans, updated_by = app.user_id() where id = d.id;
  update tenant_distributions td set deleted_at = now(), updated_by = app.user_id()
   where td.distribution_id = d.id and td.deleted_at is null
     and not coalesce(app.tenant_plan_id(td.tenant_id) = any (v_plans), false);
  get diagnostics v_removed = row_count;
  insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled, created_by, updated_by)
  select t.id, d.id, null, true, app.user_id(), app.user_id()
    from tenants t
   where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
     and coalesce(app.tenant_plan_id(t.id) = any (v_plans), false)
     and not exists (select 1 from tenant_distributions td
                      where td.tenant_id = t.id and td.distribution_id = d.id and td.deleted_at is null);
  get diagnostics v_added = row_count;
  perform app.record_ops_audit(app.ops_tenant_id(), 'skill.deal', 'distributions', d.id::text, null,
    jsonb_build_object('target_label', coalesce(d.name, d.key), 'plan_ids', to_jsonb(v_plans),
                       'added', v_added, 'removed', v_removed, 'reason', btrim(p_reason)));
  return jsonb_build_object('data', app.skill_row_for_ops(d.id),
                            'meta', jsonb_build_object('added', v_added, 'removed', v_removed));
end $$;

-- ---------------------------------------------------------------- 権限
revoke all on function
  app.member_skill_can(), app.member_skill_row(uuid), app.member_skills(), app.member_skill_set(uuid, boolean),
  app.workspace_skill_set(uuid, boolean), app.member_skill_runs(uuid, int), app.member_skill_run_add(uuid, uuid, text),
  app.skill_row_for_ops(uuid), app.ops_skills(), app.ops_skill_create(text, text, jsonb, text),
  app.ops_skill_release(uuid, text, jsonb, text), app.ops_skill_deal(uuid, uuid[], text)
from public;
grant execute on function
  app.member_skills(), app.member_skill_set(uuid, boolean), app.workspace_skill_set(uuid, boolean),
  app.member_skill_runs(uuid, int), app.member_skill_run_add(uuid, uuid, text),
  app.ops_skills(), app.ops_skill_create(text, text, jsonb, text),
  app.ops_skill_release(uuid, text, jsonb, text), app.ops_skill_deal(uuid, uuid[], text)
to kaname_app;

insert into app.schema_migrations (name) values ('20261228202100_member_skills_use.sql') on conflict do nothing;
