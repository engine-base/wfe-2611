-- K-2032 運営の「配るもの」をスキル・フック・テンプレの 3 つにする（画面 /ops/skills・行為 A59・関門 C2・D-200.15）
--   ① 表（スキーマ app・アプリの役は直に触れない）：ops_catalog_items＝配るもの 1 件の下書き・タグ・フックの入り切り・rev／ops_skill_tags＝タグのマスター
--   ② 1 行の形・一覧・作る・直す（下書き）・版を出す・止める／効かせる・タグのマスターを保存する
--   ③ フックを効かせる：app.skill_hook_state（スキル 1 つと会社 1 つに、いま効いている物）を、K-2021 と K-2022 の関数 5 つが見る
--      （5 つは前の中身のまま、フックを見る所だけを足した）
--   配るものの行は distributions（kind_id＝skill・hook・template）・版は distribution_versions・会社への配りは tenant_distributions。今ある行は変えない。
--   やり直しても同じ結果になる書き方

-- ---------------------------------------------------------------- ① 表
create table if not exists app.ops_catalog_items (
  distribution_id uuid primary key references distributions(id) on delete cascade,
  -- まだ出していない直し { name, plan_ids, content, note, at }。無ければ null
  draft jsonb,
  tag_ids uuid[] not null default '{}'::uuid[],
  -- フックが効いているか（かけた後だけ使う）
  hook_on boolean not null default true,
  stopped_at timestamptz,
  rev integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create table if not exists app.ops_skill_tags (
  id uuid primary key default gen_random_uuid(),
  -- 画面が中身を出し分ける印（goal＝目標の立て方の型）。人が足したタグは null
  mark text unique,
  name text not null,
  color_key text not null,
  position integer not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
revoke all on app.ops_catalog_items, app.ops_skill_tags from public, kaname_app;
insert into app.ops_skill_tags (mark, name, color_key, position) values ('goal', '目標', 'blue', 0) on conflict (mark) do nothing;

-- ---------------------------------------------------------------- ③ フックが効いているか
create or replace function app.skill_hook_state(p_skill uuid, p_tenant uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with h as (
    select v.snapshot as s, d.created_at, d.id
      from distributions d
      join app.ops_catalog_items i on i.distribution_id = d.id and i.hook_on
      join distribution_versions v on v.distribution_id = d.id and v.version = d.current_version
     where d.tenant_id = app.ops_tenant_id() and d.kind_id = 'hook' and d.deleted_at is null
       and (v.snapshot->>'scope' = 'all'
            or (v.snapshot->>'scope' = 'workspace' and v.snapshot->>'target_id' = p_tenant::text)
            or (v.snapshot->>'scope' = 'skill' and v.snapshot->>'target_id' = p_skill::text))
  ), q as (
    -- 決まった時間（日本の時刻）。終わりが始まりより前なら夜をまたぐ
    select h.*, (h.s->>'from')::time as f, (h.s->>'to')::time as t, (now() at time zone 'Asia/Tokyo')::time as n
      from h where h.s->>'action' = 'quiet' and h.s->>'from' is not null and h.s->>'to' is not null
  )
  select jsonb_build_object(
    'block', exists (select 1 from h where s->>'action' = 'block'),
    'approve', exists (select 1 from h where s->>'action' = 'approve'),
    'quiet', exists (select 1 from q where case when f <= t then n >= f and n < t else n >= f or n < t end),
    'note', coalesce((select string_agg('運営の決まり：'
        || case s->>'action' when 'block' then '実行できません。' when 'approve' then '実行の前に人の承認が要ります。'
                             else coalesce(s->>'from', '') || '〜' || coalesce(s->>'to', '') || ' の間は外に出しません。' end
        || coalesce(s->>'message', ''), E'\n' order by created_at, id) from h), ''))
$$;

-- 前の関数（K-2021・K-2022）に、フックを見る所だけを足す

create or replace function app.member_skill_row(p_td uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', d.id,
    'key', d.key,
    'name', coalesce(d.name, d.key),
    'summary', coalesce(v.snapshot->>'summary', ''),
    'does', coalesce(nullif(app.skill_hook_state(d.id, td.tenant_id)->>'note', '') || E'\n\n', '') || coalesce(v.snapshot->>'does', ''),
    -- none・approval のどちらでもなければ approval（外に出る側に倒す）
    'out', case when v.snapshot->>'out' = 'none' and not (app.skill_hook_state(d.id, td.tenant_id)->>'approve')::boolean then 'none' else 'approval' end,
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
    if (app.skill_hook_state(p_id, app.tenant_id())->>'block')::boolean then return jsonb_build_object('error', 'hook_stop'); end if;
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

create or replace function app.member_skill_run_add(p_id uuid, p_ticket uuid, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_td tenant_distributions; v_row jsonb; v_title text; v_run member_skill_runs; v_hook jsonb;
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
  v_hook := app.skill_hook_state(p_id, app.tenant_id());
  if (v_hook->>'block')::boolean or ((v_hook->>'quiet')::boolean and v_row->>'out' = 'approval') then
    return jsonb_build_object('error', 'hook_stop');
  end if;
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

create or replace function app.ticket_skill_set(p_ticket uuid, p_skill uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(p_ticket) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.ticket_repeat_can(p_ticket) then return jsonb_build_object('error', 'forbidden'); end if;
  if t.completed_at is not null
     or exists (select 1 from ticket_stages s where s.id = t.stage_id and s.key = 'done') then
    return jsonb_build_object('error', 'done');
  end if;
  if p_skill is null then
    delete from app.ticket_skills where ticket_id = p_ticket;
  else
    -- 今の会社で使えるスキルか（運営が配るスキルで、今の会社に配られていて、管理者が切っていない）
    if not exists (
         select 1 from distributions d
           join tenant_distributions td on td.distribution_id = d.id and td.tenant_id = v_tenant
                                       and td.deleted_at is null and td.enabled is not false
          where d.id = p_skill and d.kind_id = 'skill' and d.deleted_at is null and d.tenant_id = app.ops_tenant_id())
       or (app.skill_hook_state(p_skill, v_tenant)->>'block')::boolean then
      return jsonb_build_object('error', 'skill_off');
    end if;
    insert into app.ticket_skills (ticket_id, tenant_id, distribution_id, updated_by)
      values (p_ticket, v_tenant, p_skill, v_me)
      on conflict (ticket_id) do update set distribution_id = excluded.distribution_id, updated_at = now(), updated_by = v_me;
  end if;
  perform app.record_audit('ticket_skill.set', 'tickets', p_ticket::text, 'C2', jsonb_build_object('skill_id', p_skill));
  return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
end $$;

create or replace function app.ticket_brief_items(p_ticket uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare t tickets%rowtype; v_kind text; v_prio text; v_lines text[]; f record; v_val text; v_skill text;
begin
  select * into t from tickets where id = p_ticket;
  if t.id is null then return ''; end if;
  select k.name into v_kind from ticket_kinds k where k.id = t.kind_id;
  -- 段の名前は自分の会社の優先度のマスタから（消した段も行は残るので引ける・引けなければ key の字）
  select p.name into v_prio from ticket_priorities p where p.tenant_id = t.tenant_id and p.key = t.priority;
  v_lines := array[
    '- 題名: ' || t.title,
    '- 種別: ' || coalesce(v_kind, ''),
    '- 期限: ' || coalesce(to_char(t.due_on, 'YYYY-MM-DD'), 'なし'),
    '- 優先度: ' || coalesce(v_prio, t.priority, '')
      || case when nullif(btrim(coalesce(t.priority_reason, '')), '') is not null then '（理由：' || t.priority_reason || '）' else '' end];
  -- ★ K-2022：使うスキル（名前と、今使っている版の「何をするか」）
  select coalesce(nullif(btrim(d.name), ''), d.key)
         || coalesce('［' || nullif(app.skill_hook_state(d.id, t.tenant_id)->>'note', '') || '］', '')
         || case when nullif(btrim(coalesce(dv.snapshot->>'does', '')), '') is not null
                 then '（' || (dv.snapshot->>'does') || '）' else '' end
    into v_skill
    from app.ticket_skills k
    join distributions d on d.id = k.distribution_id
    left join tenant_distributions td on td.distribution_id = d.id and td.tenant_id = t.tenant_id and td.deleted_at is null
    left join distribution_versions dv on dv.distribution_id = d.id and dv.version = coalesce(td.version_in_use, d.current_version)
   where k.ticket_id = t.id;
  if v_skill is not null then v_lines := v_lines || ('- 使うスキル: ' || v_skill); end if;
  for f in
    select cf.id, cf.name, cf.field_type, cf.options, v.value
      from custom_fields cf join ticket_field_values v on v.field_id = cf.id and v.ticket_id = t.id and v.deleted_at is null
     where cf.tenant_id = t.tenant_id and cf.deleted_at is null
       and (not exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.deleted_at is null)
            or exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.kind_id = t.kind_id and ck.deleted_at is null))
     order by cf.position, cf.created_at, cf.id
  loop
    v_val := case f.field_type
      when 'check' then case when f.value = 'true'::jsonb then 'はい' when f.value = 'false'::jsonb then 'いいえ' end
      when 'money' then case when jsonb_typeof(f.value) = 'number' then to_char((f.value #>> '{}')::numeric, 'FM999,999,999,999,999,990') || ' 円' end
      when 'select' then (select o->>'name' from jsonb_array_elements(f.options) o where o->>'id' = f.value #>> '{}' limit 1)
      when 'multi_select' then (select string_agg(o->>'name', '、' order by (o->>'position')::numeric, o->>'id')
                                  from jsonb_array_elements(f.options) o
                                 where jsonb_typeof(f.value) = 'array' and f.value @> to_jsonb(o->>'id'))
      else case when jsonb_typeof(f.value) in ('string', 'number') then f.value #>> '{}' end
    end;
    if coalesce(btrim(v_val), '') = '' then continue; end if;
    v_lines := v_lines || ('- ' || f.name || ': ' || v_val);
  end loop;
  return array_to_string(v_lines, E'\n');
end $$;

-- ---------------------------------------------------------------- ② 運営の側
-- 1 行の形。content・versions は画面が版を切り替えるのに使う
create or replace function app.catalog_row(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', d.id, 'kind', d.kind_id, 'name', coalesce(d.name, d.key),
    'state', case
      when coalesce(d.current_version, 0) = 0 or (d.kind_id = 'skill' and d.plan_ids is null) then 'draft'
      when d.kind_id = 'hook' then case when coalesce(i.hook_on, true) then 'live' else 'stopped' end
      when cardinality(coalesce(d.plan_ids, '{}'::uuid[])) = 0 then 'stopped' else 'live' end,
    'version', coalesce(d.current_version, 0),
    'plan_ids', coalesce(to_jsonb(d.plan_ids), '[]'::jsonb),
    'tag_ids', coalesce(to_jsonb(i.tag_ids), '[]'::jsonb),
    'using', (select count(*) from tenant_distributions td where td.distribution_id = d.id and td.deleted_at is null),
    'rev', coalesce(i.rev, 0),
    'stopped_at', to_char(i.stopped_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'created_at', to_char(d.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'draft', i.draft,
    'versions', coalesce((select jsonb_agg(jsonb_build_object(
        'version', v.version, 'at', to_char(v.released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'note', coalesce(v.change_reason, ''), 'content', coalesce(v.snapshot, '{}'::jsonb)) order by v.version desc)
      from distribution_versions v where v.distribution_id = d.id), '[]'::jsonb))
    from distributions d left join app.ops_catalog_items i on i.distribution_id = d.id
   where d.id = p_id
$$;

create or replace function app.catalog_all() returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(app.catalog_row(d.id) order by d.created_at, d.id) from distributions d
      where d.tenant_id = app.ops_tenant_id() and d.kind_id in ('skill', 'hook', 'template') and d.deleted_at is null), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'mark', t.mark, 'name', t.name, 'color_key', t.color_key)
      order by t.position, t.id) from app.ops_skill_tags t), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.name, p.key)) order by p.price_monthly nulls last, p.created_at, p.id)
      from plans p where p.tenant_id = app.ops_tenant_id() and p.deleted_at is null), '[]'::jsonb),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'plan_id', app.tenant_plan_id(t.id)) order by t.name, t.id)
      from tenants t where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()), '[]'::jsonb))
$$;

create or replace function app.ops_catalog() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('distribute');
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', null));
end $$;

-- 同じ種類の中の同じ名前（出していない直しの名前も見る）
create or replace function app.catalog_name_taken(p_kind text, p_name text, p_self uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from distributions d left join app.ops_catalog_items i on i.distribution_id = d.id
    where d.tenant_id = app.ops_tenant_id() and d.kind_id = p_kind and d.deleted_at is null and d.id is distinct from p_self
      and btrim(p_name) in (btrim(coalesce(d.name, d.key)), btrim(i.draft->>'name')))
$$;

create or replace function app.catalog_plans_ok(p_plans uuid[]) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select not exists (select 1 from unnest(p_plans) x where not exists (
    select 1 from plans p where p.id = x and p.tenant_id = app.ops_tenant_id() and p.deleted_at is null))
$$;
create or replace function app.catalog_tags_ok(p_tags uuid[]) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select not exists (select 1 from unnest(p_tags) x where not exists (select 1 from app.ops_skill_tags t where t.id = x))
$$;
-- 中身が指す id（スキルの使えるテンプレ・フックのかける先）が在るか
create or replace function app.catalog_refs_ok(p_kind text, p_content jsonb) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case p_kind
    when 'skill' then not exists (select 1 from jsonb_array_elements_text(coalesce(p_content->'templates', '[]'::jsonb)) x
      where not exists (select 1 from distributions d where d.id::text = x and d.kind_id = 'template' and d.deleted_at is null
                          and d.tenant_id = app.ops_tenant_id()))
    when 'hook' then case p_content->>'scope'
      when 'all' then true
      when 'skill' then exists (select 1 from distributions d where d.id::text = p_content->>'target_id' and d.kind_id = 'skill'
                                  and d.deleted_at is null and d.tenant_id = app.ops_tenant_id())
      else exists (select 1 from tenants t where t.id::text = p_content->>'target_id' and t.deleted_at is null and t.id <> app.ops_tenant_id()) end
    else true end
$$;

-- 作る：下書き（版 0・配るプランは下書きの中）
create or replace function app.ops_catalog_add(p_kind text, p_name text, p_plans uuid[], p_tags uuid[], p_content jsonb, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_id uuid := gen_random_uuid();
begin
  perform app.ops_require('distribute');
  perform pg_advisory_xact_lock(hashtext('ops_catalog_names'));
  if app.catalog_name_taken(p_kind, p_name, null) then return jsonb_build_object('error', 'same_name'); end if;
  if not app.catalog_plans_ok(p_plans) then return jsonb_build_object('error', 'bad_plan'); end if;
  if not app.catalog_tags_ok(p_tags) then return jsonb_build_object('error', 'bad_tag'); end if;
  if not app.catalog_refs_ok(p_kind, p_content) then return jsonb_build_object('error', 'bad_ref'); end if;
  insert into distributions (id, tenant_id, kind_id, key, name, current_version, plan_ids, is_locked, created_by, updated_by)
  values (v_id, app.ops_tenant_id(), p_kind, p_kind || '_' || replace(v_id::text, '-', ''), p_name, 0, null, false, app.user_id(), app.user_id());
  insert into app.ops_catalog_items (distribution_id, draft, tag_ids, rev, updated_by)
  values (v_id, jsonb_build_object('name', p_name, 'plan_ids', to_jsonb(p_plans), 'content', p_content, 'note', p_note, 'at', now()),
          p_tags, 1, app.user_id());
  perform app.record_ops_audit(app.ops_tenant_id(), 'catalog.create', 'distributions', v_id::text, null,
    jsonb_build_object('target_label', p_name, 'kind', p_kind));
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', v_id));
end $$;

-- 直す：渡された欄だけを次の版の下書きに入れる（null は変えない）。タグだけは下書きにせず、その場で替える
create or replace function app.ops_catalog_edit(p_id uuid, p_rev integer, p_name text, p_plans uuid[], p_tags uuid[], p_content jsonb, p_note text,
  p_kind text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare d distributions; i app.ops_catalog_items; v_draft jsonb;
begin
  perform app.ops_require('distribute');
  perform pg_advisory_xact_lock(hashtext('ops_catalog_names'));
  select x.* into d from distributions x where x.id = p_id and x.tenant_id = app.ops_tenant_id()
     and x.kind_id in ('skill', 'hook', 'template') and x.deleted_at is null for update;
  if not found then raise exception '配るものが無い' using errcode = 'no_data_found'; end if;
  insert into app.ops_catalog_items (distribution_id) values (d.id) on conflict do nothing;
  select x.* into i from app.ops_catalog_items x where x.distribution_id = d.id for update;
  if i.rev <> p_rev then return jsonb_build_object('error', 'rev'); end if;
  -- 種類の違う中身（p_kind＝口が読み取った中身の種類）は入れない
  if p_content is not null and p_kind is distinct from d.kind_id then return jsonb_build_object('error', 'bad_ref'); end if;
  if p_name is not null and app.catalog_name_taken(d.kind_id, p_name, d.id) then return jsonb_build_object('error', 'same_name'); end if;
  if p_plans is not null and not app.catalog_plans_ok(p_plans) then return jsonb_build_object('error', 'bad_plan'); end if;
  if p_tags is not null and not app.catalog_tags_ok(p_tags) then return jsonb_build_object('error', 'bad_tag'); end if;
  if p_content is not null and not app.catalog_refs_ok(d.kind_id, p_content) then return jsonb_build_object('error', 'bad_ref'); end if;
  v_draft := i.draft;
  if p_name is not null or p_plans is not null or p_content is not null or p_note is not null then
    v_draft := coalesce(i.draft, jsonb_build_object('name', coalesce(d.name, d.key), 'plan_ids', coalesce(to_jsonb(d.plan_ids), '[]'::jsonb),
        'content', coalesce((select v.snapshot from distribution_versions v where v.distribution_id = d.id and v.version = d.current_version), '{}'::jsonb),
        'note', ''))
      || jsonb_strip_nulls(jsonb_build_object('name', p_name, 'plan_ids', to_jsonb(p_plans), 'note', p_note))
      || case when p_content is null then '{}'::jsonb else jsonb_build_object('content', p_content) end
      || jsonb_build_object('at', now());
  end if;
  update app.ops_catalog_items set draft = v_draft, tag_ids = coalesce(p_tags, tag_ids), rev = rev + 1, updated_at = now(), updated_by = app.user_id()
   where distribution_id = d.id;
  -- まだ 1 度も出していない物は、行の名前も一緒に替える
  if coalesce(d.current_version, 0) = 0 and p_name is not null then
    update distributions set name = p_name, updated_by = app.user_id() where id = d.id;
  end if;
  perform app.record_ops_audit(app.ops_tenant_id(), 'catalog.edit', 'distributions', d.id::text, null,
    jsonb_build_object('target_label', coalesce(p_name, d.name, d.key), 'kind', d.kind_id));
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', d.id));
end $$;

-- 配るプランの会社に配りの行を足し、外れた会社の行に消した印（K-2021 の配る口と同じ決まり）
create or replace function app.catalog_deal(p_id uuid, p_plans uuid[]) returns void
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
begin
  update tenant_distributions td set deleted_at = now(), updated_by = app.user_id()
   where td.distribution_id = p_id and td.deleted_at is null
     and not coalesce(app.tenant_plan_id(td.tenant_id) = any (p_plans), false);
  insert into tenant_distributions (tenant_id, distribution_id, version_in_use, enabled, created_by, updated_by)
  select t.id, p_id, null, true, app.user_id(), app.user_id() from tenants t
   where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
     and coalesce(app.tenant_plan_id(t.id) = any (p_plans), false)
     and not exists (select 1 from tenant_distributions td where td.tenant_id = t.id and td.distribution_id = p_id and td.deleted_at is null);
end $$;

-- 版を出す：下書き（無ければ今の中身）を次の版にして配る。フックは、出した時から効く（止めていたフックは止めたまま）
create or replace function app.ops_catalog_release(p_id uuid, p_rev integer) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare d distributions; i app.ops_catalog_items; v_c jsonb; v_name text; v_plans uuid[]; v_next int; v_note text; v_f jsonb;
begin
  perform app.ops_require('distribute');
  select x.* into d from distributions x where x.id = p_id and x.tenant_id = app.ops_tenant_id()
     and x.kind_id in ('skill', 'hook', 'template') and x.deleted_at is null for update;
  if not found then raise exception '配るものが無い' using errcode = 'no_data_found'; end if;
  insert into app.ops_catalog_items (distribution_id) values (d.id) on conflict do nothing;
  select x.* into i from app.ops_catalog_items x where x.distribution_id = d.id for update;
  if i.rev <> p_rev then return jsonb_build_object('error', 'rev'); end if;
  v_c := coalesce(i.draft->'content', (select v.snapshot from distribution_versions v where v.distribution_id = d.id and v.version = d.current_version));
  v_name := coalesce(i.draft->>'name', d.name, d.key);
  v_plans := case when i.draft is null then coalesce(d.plan_ids, '{}'::uuid[])
                  else array(select x::uuid from jsonb_array_elements_text(i.draft->'plan_ids') x) end;
  v_f := v_c->'folder';
  if v_c is null or not app.catalog_refs_ok(d.kind_id, v_c)
     or (d.kind_id <> 'hook' and (cardinality(v_plans) = 0 or not app.catalog_plans_ok(v_plans)))
     or (d.kind_id = 'skill' and (coalesce(v_f->>'slug', '') !~ '^[a-z0-9-]{1,64}$' or btrim(coalesce(v_f->>'description', '')) = ''
                                  or char_length(v_f->>'description') > 1024))
     or (d.kind_id = 'hook' and (btrim(coalesce(v_c->>'message', '')) = ''
                                 or (v_c->>'action' = 'quiet' and (v_c->>'from' is null or v_c->>'to' is null)))) then
    return jsonb_build_object('error', 'not_ready');
  end if;
  v_next := coalesce(d.current_version, 0) + 1;
  v_note := coalesce(nullif(btrim(i.draft->>'note'), ''),
    case when v_next = 1 then case d.kind_id when 'hook' then '最初にかけた' else '最初に配った' end
         when i.stopped_at is not null then '作り直して、もう一度配った'
         when i.draft is null then '中身は前の版のまま、新しい版として出した' else '直した中身を出した' end);
  insert into distribution_versions (distribution_id, version, snapshot, released_at, released_by, change_reason)
  values (d.id, v_next, v_c, now(), app.user_id(), v_note);
  update distributions set name = v_name, current_version = v_next, plan_ids = case when kind_id = 'hook' then null else v_plans end,
         updated_by = app.user_id() where id = d.id;
  update app.ops_catalog_items set draft = null, stopped_at = case when d.kind_id = 'hook' then stopped_at end,
         rev = rev + 1, updated_at = now(), updated_by = app.user_id() where distribution_id = d.id;
  if d.kind_id <> 'hook' then perform app.catalog_deal(d.id, v_plans); end if;
  perform app.record_ops_audit(app.ops_tenant_id(), 'catalog.release', 'distributions', d.id::text, null,
    jsonb_build_object('target_label', v_name, 'kind', d.kind_id, 'version', v_next));
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', d.id));
end $$;

-- 止める（p_on false）・効かせる（true はフックだけ。スキルとテンプレは版を出すと、もう一度配る）
create or replace function app.ops_catalog_switch(p_id uuid, p_rev integer, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare d distributions; i app.ops_catalog_items;
begin
  perform app.ops_require('distribute');
  select x.* into d from distributions x where x.id = p_id and x.tenant_id = app.ops_tenant_id()
     and x.kind_id in ('skill', 'hook', 'template') and x.deleted_at is null for update;
  if not found then raise exception '配るものが無い' using errcode = 'no_data_found'; end if;
  insert into app.ops_catalog_items (distribution_id) values (d.id) on conflict do nothing;
  select x.* into i from app.ops_catalog_items x where x.distribution_id = d.id for update;
  if i.rev <> p_rev then return jsonb_build_object('error', 'rev'); end if;
  if coalesce(d.current_version, 0) = 0 or (d.kind_id = 'skill' and d.plan_ids is null) or (p_on and d.kind_id <> 'hook') then
    return jsonb_build_object('error', 'not_live');
  end if;
  -- スキルが使っているテンプレ（配っている版か、出していない直しの中）は止められない
  if d.kind_id = 'template' and exists (
      select 1 from distributions s left join app.ops_catalog_items si on si.distribution_id = s.id
        left join distribution_versions v on v.distribution_id = s.id and v.version = s.current_version
       where s.tenant_id = app.ops_tenant_id() and s.kind_id = 'skill' and s.deleted_at is null
         and ((cardinality(coalesce(s.plan_ids, '{}'::uuid[])) > 0 and v.snapshot->'templates' ? d.id::text)
              or si.draft->'content'->'templates' ? d.id::text)) then
    return jsonb_build_object('error', 'in_use');
  end if;
  if d.kind_id <> 'hook' then
    -- 次に版を出す時の配るプランを、下書きに残してから外す
    update app.ops_catalog_items set draft = coalesce(draft, jsonb_build_object('name', coalesce(d.name, d.key),
        'plan_ids', coalesce(to_jsonb(d.plan_ids), '[]'::jsonb), 'note', '', 'at', now(),
        'content', (select v.snapshot from distribution_versions v where v.distribution_id = d.id and v.version = d.current_version)))
     where distribution_id = d.id;
    update distributions set plan_ids = '{}'::uuid[], updated_by = app.user_id() where id = d.id;
    perform app.catalog_deal(d.id, '{}'::uuid[]);
  end if;
  update app.ops_catalog_items set hook_on = p_on, stopped_at = case when p_on then null else now() end,
         rev = rev + 1, updated_at = now(), updated_by = app.user_id() where distribution_id = d.id;
  perform app.record_ops_audit(app.ops_tenant_id(), case when p_on then 'catalog.start' else 'catalog.stop' end, 'distributions', d.id::text, null,
    jsonb_build_object('target_label', coalesce(d.name, d.key), 'kind', d.kind_id));
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', d.id));
end $$;

-- タグのマスターを保存する：渡した並びがそのまま全部（無い id は消えて、付いていたスキルから外れる）。印の付いたタグは消せない
create or replace function app.ops_catalog_tags_save(p_tags jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_last uuid; r record;
begin
  perform app.ops_require('distribute');
  perform pg_advisory_xact_lock(hashtext('ops_catalog_tags'));
  if exists (select 1 from app.ops_skill_tags t where t.mark is not null
              and not exists (select 1 from jsonb_array_elements(p_tags) e where e->>'id' = t.id::text))
     or exists (select 1 from jsonb_array_elements(p_tags) e where not app.color_key_ok(e->>'color_key'))
     or exists (select 1 from jsonb_array_elements(p_tags) e where e->>'id' is not null
                 and not exists (select 1 from app.ops_skill_tags t where t.id::text = e->>'id')) then
    return jsonb_build_object('error', 'bad_tag');
  end if;
  update app.ops_catalog_items i set rev = i.rev + 1,
         tag_ids = array(select x from unnest(i.tag_ids) x where exists (select 1 from jsonb_array_elements(p_tags) e where e->>'id' = x::text))
   where exists (select 1 from unnest(i.tag_ids) x where not exists (select 1 from jsonb_array_elements(p_tags) e where e->>'id' = x::text));
  delete from app.ops_skill_tags t where not exists (select 1 from jsonb_array_elements(p_tags) e where e->>'id' = t.id::text);
  for r in select e, n from jsonb_array_elements(p_tags) with ordinality x(e, n) loop
    if r.e->>'id' is null then
      insert into app.ops_skill_tags (name, color_key, position, updated_by)
      values (r.e->>'name', r.e->>'color_key', r.n, app.user_id()) returning id into v_last;
    else
      update app.ops_skill_tags set name = r.e->>'name', color_key = r.e->>'color_key', position = r.n, updated_at = now(), updated_by = app.user_id()
       where id = (r.e->>'id')::uuid;
    end if;
  end loop;
  perform app.record_ops_audit(app.ops_tenant_id(), 'catalog.tags', 'distributions', app.ops_tenant_id()::text, null,
    jsonb_build_object('count', jsonb_array_length(p_tags)));
  return jsonb_build_object('data', app.catalog_all() || jsonb_build_object('changed_id', v_last));
end $$;

-- ---------------------------------------------------------------- 権限
revoke all on function app.skill_hook_state(uuid, uuid), app.catalog_row(uuid), app.catalog_all(), app.catalog_name_taken(text, text, uuid),
  app.catalog_plans_ok(uuid[]), app.catalog_tags_ok(uuid[]), app.catalog_refs_ok(text, jsonb), app.catalog_deal(uuid, uuid[]),
  app.ops_catalog(), app.ops_catalog_add(text, text, uuid[], uuid[], jsonb, text),
  app.ops_catalog_edit(uuid, integer, text, uuid[], uuid[], jsonb, text, text), app.ops_catalog_release(uuid, integer),
  app.ops_catalog_switch(uuid, integer, boolean), app.ops_catalog_tags_save(jsonb) from public;
grant execute on function app.ops_catalog(), app.ops_catalog_add(text, text, uuid[], uuid[], jsonb, text),
  app.ops_catalog_edit(uuid, integer, text, uuid[], uuid[], jsonb, text, text), app.ops_catalog_release(uuid, integer),
  app.ops_catalog_switch(uuid, integer, boolean), app.ops_catalog_tags_save(jsonb) to kaname_app;

insert into app.schema_migrations (name) values ('20261228203200_ops_catalog.sql') on conflict do nothing;
