-- 20261228102900 プランの形を広げる：上限の行・知らせる %・人数の上限なし・案で名前を変える・おすすめの付け替え
--   （K-2029・関門 C2・D-128.72・D-156.3・D-200。2026-12-27 23:28・23:41 の決め：数・値・種類を決め打ちにしない）
--   列：plan_versions.quotas（上限の行の並び・0〜20 行 { key, label, amount, unit, note }）・plan_versions.notify_percent（1〜100 か null）。
--   今ある版の行・プランの行は 1 つも書き換えない（update・insert を書かない。今ある版は quotas・notify_percent とも null のまま）。
--   ① app.plan_quotas_ok(jsonb)：上限の行の並びの形（2 層目の守り）
--   ② app.plan_version_shape(プラン, 版)：その版の { member_limit, quotas, notify_percent }
--   ③ app.plan_shape(プラン, 会社, 日)：その会社にその日に効く版の { version, quotas, notify_percent }（知らせを出す側の葉が読む）
--   ④ 案を作る・直す・同じかの比べ　⑤ 記録の payload　⑥ 新しいプランの案　⑦ 案の 1 行　⑧ 決める　⑨ 影響　⑩ 一覧と 1 行
--   ⑪ app.ops_plan_recommend(鍵)：おすすめを 1 つだけに付け替える　⑫ 記録（おすすめを替えた行を足す）
--   どれも search_path に pg_temp。public から外す。口が呼ぶ物だけアプリの接続（kaname_app）に渡す。もう 1 度当てても壊れない

alter table plan_versions add column if not exists quotas jsonb;
alter table plan_versions add column if not exists notify_percent integer;
alter table plan_versions drop constraint if exists plan_versions_notify_percent_ck;
alter table plan_versions add constraint plan_versions_notify_percent_ck check (notify_percent between 1 and 100) not valid;
alter table plan_versions validate constraint plan_versions_notify_percent_ck;
alter table plan_versions drop constraint if exists plan_versions_quotas_ck;
alter table plan_versions add constraint plan_versions_quotas_ck
  check (quotas is null or jsonb_typeof(quotas) = 'array') not valid;
alter table plan_versions validate constraint plan_versions_quotas_ck;

-- ① 上限の行の並びの形。null は真（持たない）
create or replace function app.plan_quotas_ok(p jsonb) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 20 then false
    else not exists (
           select 1 from jsonb_array_elements(p) e
            where case
              when jsonb_typeof(e) <> 'object' then true
              else exists (select 1 from jsonb_object_keys(e) k where k not in ('key', 'label', 'amount', 'unit', 'note'))
                or coalesce(jsonb_typeof(e -> 'key'), '') <> 'string'
                or (e ->> 'key') !~ '^[a-z][a-z0-9_]{0,39}$'
                or coalesce(jsonb_typeof(e -> 'label'), '') <> 'string'
                or btrim(e ->> 'label') = '' or char_length(e ->> 'label') > 40
                or coalesce(jsonb_typeof(e -> 'amount'), 'null') not in ('null', 'number')
                or (jsonb_typeof(e -> 'amount') = 'number'
                    and ((e ->> 'amount') !~ '^[0-9]{1,10}$' or (e ->> 'amount')::numeric > 2000000000))
                or coalesce(jsonb_typeof(e -> 'unit'), 'string') <> 'string'
                or char_length(coalesce(e ->> 'unit', '')) > 20
                or coalesce(jsonb_typeof(e -> 'note'), 'string') <> 'string'
                or char_length(coalesce(e ->> 'note', '')) > 200
                or (coalesce(jsonb_typeof(e -> 'amount'), 'null') = 'null' and btrim(coalesce(e ->> 'note', '')) = '')
              end)
      and (select count(*) = count(distinct x ->> 'key') and count(*) = count(distinct btrim(x ->> 'label'))
             from jsonb_array_elements(p) x)
  end
$$;
revoke all on function app.plan_quotas_ok(jsonb) from public;

-- ② 版の形。版の行が無ければプランの行の値（上限の行は無し・知らせる % は決めていない）
create or replace function app.plan_version_shape(p_plan uuid, p_version integer) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v jsonb;
begin
  select jsonb_build_object('member_limit', coalesce(pv.member_limit, (pv.snapshot ->> 'member_limit')::integer),
                            'quotas', coalesce(pv.quotas, '[]'::jsonb),
                            'notify_percent', pv.notify_percent)
    into v
    from plan_versions pv
   where pv.plan_id = p_plan and pv.version = p_version
   limit 1;
  if v is not null then
    return v;
  end if;
  return (select jsonb_build_object('member_limit', (pl.limits ->> 'members')::integer,
                                    'quotas', '[]'::jsonb,
                                    'notify_percent', null)
            from plans pl where pl.id = p_plan);
end $$;
revoke all on function app.plan_version_shape(uuid, integer) from public;

-- ③ その会社にその日に効く版の形（app.plan_terms が選ぶ版）。プランが無ければ null
create or replace function app.plan_shape(p_plan uuid, p_tenant uuid, p_day date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_terms jsonb;
  v_version integer;
begin
  v_terms := app.plan_terms(p_plan, p_tenant, p_day);
  if v_terms is null then
    return null;
  end if;
  v_version := (v_terms ->> 'version')::integer;
  return jsonb_build_object('version', v_version) || (app.plan_version_shape(p_plan, v_version) - 'member_limit');
end $$;
revoke all on function app.plan_shape(uuid, uuid, date) from public;
grant execute on function app.plan_shape(uuid, uuid, date) to kaname_app;

-- ④ 案の体の上限の行・知らせる %：確かめて、changes に重ねる分だけを返す（鍵が無ければ空）
create or replace function app.plan_proposal_shape(p jsonb) returns jsonb
language plpgsql immutable security definer set search_path = public, app, pg_temp as $$
declare
  v jsonb := '{}'::jsonb;
begin
  if p ? 'quotas' then
    if jsonb_typeof(p -> 'quotas') <> 'array' or not app.plan_quotas_ok(p -> 'quotas') then
      raise exception '上限の行の決まりの外' using errcode = 'invalid_parameter_value';
    end if;
    v := v || jsonb_build_object('quotas', p -> 'quotas');
  end if;
  if p ? 'notify_percent' then
    if jsonb_typeof(p -> 'notify_percent') = 'null' then
      v := v || '{"notify_percent": null}'::jsonb;
    elsif jsonb_typeof(p -> 'notify_percent') = 'number' and (p ->> 'notify_percent') ~ '^[0-9]{1,3}$'
          and (p ->> 'notify_percent')::integer between 1 and 100 then
      v := v || jsonb_build_object('notify_percent', (p ->> 'notify_percent')::integer);
    else
      raise exception '知らせる %% の決まりの外' using errcode = 'invalid_parameter_value';
    end if;
  end if;
  return v;
end $$;
revoke all on function app.plan_proposal_shape(jsonb) from public;

-- ④ 案の体の名前：確かめて、今と違う名前だけを返す（鍵が無い・今と同じなら null）。ほかのプラン・待っている新しいプランの案と同じなら 23505
create or replace function app.plan_proposal_name(p_plan uuid, p jsonb) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_name text;
begin
  if not (p ? 'name') then
    return null;
  end if;
  if jsonb_typeof(p -> 'name') <> 'string' then
    raise exception '名前の決まりの外' using errcode = 'invalid_parameter_value';
  end if;
  v_name := btrim(p ->> 'name');
  if v_name = '' or char_length(v_name) > 40 then
    raise exception '名前の決まりの外' using errcode = 'invalid_parameter_value';
  end if;
  if v_name = (select pl.name from plans pl where pl.id = p_plan) then
    return null;
  end if;
  if exists (select 1 from plans pl
              where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null and pl.id <> p_plan and pl.name = v_name)
     or exists (select 1 from ops_plan_proposals q join plans pl on pl.id = q.plan_id
                 where q.tenant_id = app.ops_tenant_id() and q.deleted_at is null and q.state = 'waiting'
                   and q.from_version is null and q.plan_id <> p_plan
                   and coalesce(q.changes ->> 'name', pl.name) = v_name) then
    raise exception '同じ名前のプランがもうある' using errcode = 'unique_violation';
  end if;
  return v_name;
end $$;
revoke all on function app.plan_proposal_name(uuid, jsonb) from public;

-- ④ 値段と人数が今のプランと同じか（人数の上限なし＝jsonb の null は、今の版も上限なしなら同じ）
create or replace function app.plan_proposal_same(p_plan uuid, p_changes jsonb) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce((p_changes ->> 'price_monthly')::numeric = round(coalesce(p.price_monthly, 0))
                  and case when p_changes ? 'member_limit' and jsonb_typeof(p_changes -> 'member_limit') = 'null'
                           then (app.plan_version_shape(p.id, coalesce(p.current_version, 1)) ->> 'member_limit') is null
                           else (p_changes ->> 'member_limit')::integer = coalesce((p.limits ->> 'members')::integer, 0)
                      end, false)
    from plans p where p.id = p_plan
$$;
revoke all on function app.plan_proposal_same(uuid, jsonb) from public;
grant execute on function app.plan_proposal_same(uuid, jsonb) to kaname_app;

-- ④ 名前・上限の行・知らせる % が今の版と同じか（changes に鍵が在る物だけを比べる。名前の鍵が在れば違う）
create or replace function app.plan_proposal_shape_same(p_plan uuid, p_changes jsonb) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select not (p_changes ? 'name')
         and (not (p_changes ? 'quotas') or p_changes -> 'quotas' = s.shape -> 'quotas')
         and (not (p_changes ? 'notify_percent') or p_changes -> 'notify_percent' = s.shape -> 'notify_percent')
    from plans p
    cross join lateral (select app.plan_version_shape(p.id, coalesce(p.current_version, 1)) as shape) s
   where p.id = p_plan
$$;
revoke all on function app.plan_proposal_shape_same(uuid, jsonb) from public;

-- ⑤ 記録の payload（名前・上限の行の数・知らせる % は、案に鍵が在る時だけ。行の名前・説明の字は入れない）
create or replace function app.plan_proposal_audit_payload(p_plan uuid, p_changes jsonb, p_reason text) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
           'reason', p_reason,
           'price', jsonb_build_object('from', round(coalesce(p.price_monthly, 0))::integer, 'to', p_changes -> 'price_monthly'),
           'members', jsonb_build_object('from', coalesce((p.limits ->> 'members')::integer, 0), 'to', p_changes -> 'member_limit'),
           'plan_key', p.key)
         || case when p_changes ? 'name'
                 then jsonb_build_object('name', jsonb_build_object('from', p.name, 'to', p_changes -> 'name'))
                 else '{}'::jsonb end
         || case when p_changes ? 'quotas'
                 then jsonb_build_object('quotas', jsonb_build_object('from', jsonb_array_length(s.shape -> 'quotas'),
                                                                      'to', jsonb_array_length(p_changes -> 'quotas')))
                 else '{}'::jsonb end
         || case when p_changes ? 'notify_percent'
                 then jsonb_build_object('notify_percent', jsonb_build_object('from', s.shape -> 'notify_percent',
                                                                              'to', p_changes -> 'notify_percent'))
                 else '{}'::jsonb end
    from plans p
    cross join lateral (select app.plan_version_shape(p.id, coalesce(p.current_version, 1)) as shape) s
   where p.id = p_plan
$$;
revoke all on function app.plan_proposal_audit_payload(uuid, jsonb, text) from public;
grant execute on function app.plan_proposal_audit_payload(uuid, jsonb, text) to kaname_app;

-- ④ 案を作る（20261128032500 の本体に、人数の上限なし・名前・上限の行・知らせる % を足す）
create or replace function app.ops_plan_proposal_create(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid; v_plan record; v_changes jsonb; v_policy text; v_days integer; v_id uuid; v_trial integer; v_name text;
begin
  v_me := app.ops_require('plan_propose');
  select * into v_plan from plans
   where tenant_id = app.ops_tenant_id() and key = p ->> 'plan_key' and deleted_at is null;
  if not found then raise exception 'プランが無い' using errcode = 'no_data_found'; end if;
  v_policy := p ->> 'existing_policy';
  v_days := (p ->> 'notice_days')::integer;
  if (v_policy = 'after_days' and v_days is null) or (v_policy = 'keep' and v_days is not null)
     or v_policy is null or v_policy not in ('after_days', 'keep') then
    return jsonb_build_object('error', 'invalid');
  end if;
  v_name := app.plan_proposal_name(v_plan.id, p);
  v_changes := jsonb_build_object('price_monthly', (p ->> 'price_monthly')::integer,
                                  'member_limit', (p ->> 'member_limit')::integer)
    || case when p ? 'trial_days' then jsonb_build_object('trial_days', (p ->> 'trial_days')::integer) else '{}'::jsonb end
    || app.plan_proposal_shape(p)
    || case when v_name is not null then jsonb_build_object('name', v_name) else '{}'::jsonb end;
  if exists (select 1 from ops_plan_proposals q
              where q.plan_id = v_plan.id and q.state in ('draft', 'waiting') and q.deleted_at is null) then
    return jsonb_build_object('error', 'open_exists');
  end if;
  v_trial := coalesce((select pv.trial_days from plans cp
                    join plan_versions pv on pv.plan_id = cp.id and pv.version = coalesce(cp.current_version, 1)
                   where cp.id = v_plan.id), 0);
  if app.plan_proposal_same(v_plan.id, v_changes)
     and coalesce((v_changes ->> 'trial_days')::integer, v_trial) = v_trial
     and app.plan_proposal_shape_same(v_plan.id, v_changes) then
    return jsonb_build_object('error', 'no_change');
  end if;

  insert into ops_plan_proposals (plan_id, from_version, to_version, changes, existing_policy, notice_days, new_from,
                                  reason, proposed_by, state, created_by, updated_by)
  values (v_plan.id, coalesce(v_plan.current_version, 1), coalesce(v_plan.current_version, 1) + 1, v_changes,
          v_policy, v_days, nullif(p ->> 'new_from', '')::date, p ->> 'reason', v_me, 'draft', app.user_id(), app.user_id())
  returning id into v_id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.propose', 'ops_plan_proposals', v_id::text, null,
                               app.plan_proposal_audit_payload(v_plan.id, v_changes, p ->> 'reason'));
  return jsonb_build_object('data', app.ops_plan_proposal_row(v_id));
end $$;
revoke all on function app.ops_plan_proposal_create(jsonb) from public;
grant execute on function app.ops_plan_proposal_create(jsonb) to kaname_app;

-- ④ 案を直す（同じ足し方。今の名前と同じ名前を送ると、changes から名前を外す）
create or replace function app.ops_plan_proposal_update(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid; q record; v_changes jsonb; v_policy text; v_days integer; v_new_from date; v_reason text; v_trial integer;
  v_name text;
begin
  v_me := app.ops_require('plan_propose');
  select * into q from ops_plan_proposals
   where id = p_id and tenant_id = app.ops_tenant_id() and deleted_at is null
   for update;
  if not found then raise exception '案が無い' using errcode = 'no_data_found'; end if;
  if q.proposed_by <> v_me then return jsonb_build_object('error', 'not_owner'); end if;
  if q.state not in ('draft', 'returned') then return jsonb_build_object('error', 'state'); end if;

  v_name := app.plan_proposal_name(q.plan_id, p);
  v_changes := q.changes
    || case when p ? 'price_monthly' then jsonb_build_object('price_monthly', (p ->> 'price_monthly')::integer) else '{}'::jsonb end
    || case when p ? 'member_limit' then jsonb_build_object('member_limit', (p ->> 'member_limit')::integer) else '{}'::jsonb end
    || case when p ? 'trial_days' then jsonb_build_object('trial_days', (p ->> 'trial_days')::integer) else '{}'::jsonb end
    || app.plan_proposal_shape(p);
  if p ? 'name' then
    v_changes := case when v_name is null then v_changes - 'name' else v_changes || jsonb_build_object('name', v_name) end;
  end if;
  v_policy := coalesce(p ->> 'existing_policy', q.existing_policy);
  v_days := case when p ? 'notice_days' then (p ->> 'notice_days')::integer
                 when p ? 'existing_policy' and v_policy = 'keep' then null
                 else q.notice_days end;
  if (v_policy = 'after_days' and v_days is null) or (v_policy = 'keep' and v_days is not null) then
    return jsonb_build_object('error', 'invalid');
  end if;
  v_new_from := case when p ? 'new_from' then nullif(p ->> 'new_from', '')::date else q.new_from end;
  v_reason := coalesce(p ->> 'reason', q.reason);
  v_trial := coalesce((select pv.trial_days from plans cp
                    join plan_versions pv on pv.plan_id = cp.id and pv.version = coalesce(cp.current_version, 1)
                   where cp.id = q.plan_id), 0);
  if app.plan_proposal_same(q.plan_id, v_changes)
     and coalesce((v_changes ->> 'trial_days')::integer, v_trial) = v_trial
     and app.plan_proposal_shape_same(q.plan_id, v_changes) then
    return jsonb_build_object('error', 'no_change');
  end if;

  update ops_plan_proposals
     set changes = v_changes, existing_policy = v_policy, notice_days = v_days, new_from = v_new_from, reason = v_reason,
         state = 'draft', decided_by = null, decided_at = null, return_reason = null, updated_by = app.user_id()
   where id = p_id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.update', 'ops_plan_proposals', p_id::text, null,
                               app.plan_proposal_audit_payload(q.plan_id, v_changes, v_reason));
  return jsonb_build_object('data', app.ops_plan_proposal_row(p_id));
end $$;
revoke all on function app.ops_plan_proposal_update(uuid, jsonb) from public;
grant execute on function app.ops_plan_proposal_update(uuid, jsonb) to kaname_app;

-- ⑥ 新しいプランの案（20261226002000 の本体に、人数の上限なし・上限の行・知らせる % を足す）
create or replace function app.ops_plan_add_propose(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_base plans%rowtype;
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_reason text := btrim(coalesce(p ->> 'reason', ''));
  v_price integer := (p ->> 'price_monthly')::integer;
  v_members integer := (p ->> 'member_limit')::integer;
  v_trial integer := coalesce((p ->> 'trial_days')::integer, 0);
  v_shape jsonb;
  v_plan uuid;
  v_key text;
  v_id uuid;
begin
  v_me := app.ops_require('plan_propose');
  -- 人数は鍵が要る。値が null なら上限なし・数なら 1〜10,000
  if v_name = '' or char_length(v_name) > 40 or v_reason = '' or char_length(v_reason) > 1000
     or v_price is null or v_price < 0 or v_price > 10000000
     or not (p ? 'member_limit') or (v_members is not null and (v_members < 1 or v_members > 10000))
     or v_trial < 0 or v_trial > 365 then
    raise exception '値の決まりの外' using errcode = 'invalid_parameter_value';
  end if;
  v_shape := app.plan_proposal_shape(p);
  select * into v_base from plans
   where tenant_id = app.ops_tenant_id() and key = p ->> 'base_plan_key' and deleted_at is null;
  if not found then
    raise exception '元にするプランが無い' using errcode = 'no_data_found';
  end if;
  -- 同じ名前：生きているプラン・待っている新しいプランの案（同時に 2 つ出した後の方もここで断る＝プランの表を先に掴む）
  perform 1 from plans where tenant_id = app.ops_tenant_id() and deleted_at is null for update;
  if exists (select 1 from plans pl where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null and pl.name = v_name)
     or exists (select 1 from ops_plan_proposals q join plans pl on pl.id = q.plan_id
                 where q.tenant_id = app.ops_tenant_id() and q.deleted_at is null and q.state = 'waiting'
                   and q.from_version is null and pl.name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;

  v_plan := gen_random_uuid();
  v_key := 'p' || substr(replace(v_plan::text, '-', ''), 1, 8);
  insert into plans (id, tenant_id, key, name, price_monthly, limits, current_version, created_by, updated_by, deleted_at)
  values (v_plan, app.ops_tenant_id(), v_key, v_name, v_price,
          case when v_members is null then '{}'::jsonb else jsonb_build_object('members', v_members) end
          || jsonb_build_object('facts', coalesce(v_base.limits -> 'facts', '[]'::jsonb),
                                'summary', v_base.limits -> 'summary',
                                'base_key', v_base.key,
                                'pending_add', true),
          null, app.user_id(), app.user_id(), now());

  insert into ops_plan_proposals (plan_id, from_version, to_version, changes, existing_policy, notice_days, new_from,
                                  reason, proposed_by, state, submitted_at, created_by, updated_by)
  values (v_plan, null, 1,
          jsonb_build_object('price_monthly', v_price, 'member_limit', v_members, 'trial_days', v_trial,
                             'name', v_name, 'base_plan_key', v_base.key) || v_shape,
          'keep', null, null, v_reason, v_me, 'waiting', now(), app.user_id(), app.user_id())
  returning id into v_id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.add', 'ops_plan_proposals', v_id::text, null,
    jsonb_build_object('reason', v_reason,
                       'price', jsonb_build_object('from', null, 'to', v_price),
                       'members', jsonb_build_object('from', null, 'to', v_members),
                       'plan_key', v_key, 'base_plan_key', v_base.key));
  return jsonb_build_object('data', app.ops_plan_proposal_row(v_id));
end $$;
revoke all on function app.ops_plan_add_propose(jsonb) from public;
grant execute on function app.ops_plan_add_propose(jsonb) to kaname_app;

-- ⑦ 案の 1 行（20261226002000 の本体に、名前・上限の行・知らせる % の前後を足す。name_before は答えに出さない）
create or replace function app.ops_plan_proposal_row(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_decide boolean;
  v_alone boolean;
  v jsonb;
begin
  v_me := app.ops_require('any');
  select 'plan_decide' = any(m.caps) into v_decide from ops_members m where m.id = v_me;
  select count(*) = 1 into v_alone
    from ops_members m
   where m.tenant_id = app.ops_tenant_id() and m.revoked_at is null and m.deleted_at is null
     and 'plan_decide' = any(m.caps);

  select jsonb_build_object(
           'id', q.id,
           'plan_key', p.key,
           'plan_name', p.name,
           'from_version', q.from_version,
           'to_version', q.to_version,
           'before', jsonb_build_object('price_monthly', pv.snapshot->'price_monthly',
                                        'member_limit', pv.snapshot->'member_limit')
                     || case when q.changes ? 'trial_days' and not (q.changes ? 'base_plan_key')
                             then jsonb_build_object('trial_days', coalesce(pv.trial_days, 0)) else '{}'::jsonb end
                     || case when q.changes ? 'name' and not (q.changes ? 'base_plan_key')
                             then jsonb_build_object('name', coalesce(q.changes->>'name_before', p.name)) else '{}'::jsonb end
                     || case when q.changes ? 'quotas' and not (q.changes ? 'base_plan_key')
                             then jsonb_build_object('quotas', sh.shape->'quotas') else '{}'::jsonb end
                     || case when q.changes ? 'notify_percent' and not (q.changes ? 'base_plan_key')
                             then jsonb_build_object('notify_percent', sh.shape->'notify_percent') else '{}'::jsonb end,
           'changes', jsonb_build_object('price_monthly', q.changes->'price_monthly',
                                         'member_limit', q.changes->'member_limit')
                      || case when q.changes ? 'trial_days'
                              then jsonb_build_object('trial_days', q.changes->'trial_days') else '{}'::jsonb end
                      || case when q.changes ? 'name'
                              then jsonb_build_object('name', q.changes->'name') else '{}'::jsonb end
                      || case when q.changes ? 'quotas'
                              then jsonb_build_object('quotas', q.changes->'quotas') else '{}'::jsonb end
                      || case when q.changes ? 'notify_percent'
                              then jsonb_build_object('notify_percent', q.changes->'notify_percent') else '{}'::jsonb end
                      || case when q.changes ? 'base_plan_key'
                              then jsonb_build_object('name', q.changes->'name',
                                                      'base_plan_key', q.changes->'base_plan_key',
                                                      'base_plan_name', (select b.name from plans b
                                                                          where b.tenant_id = app.ops_tenant_id()
                                                                            and b.key = q.changes->>'base_plan_key'
                                                                          order by b.deleted_at nulls first limit 1))
                              else '{}'::jsonb end,
           'existing_policy', q.existing_policy,
           'notice_days', q.notice_days,
           'new_from', q.new_from,
           'reason', q.reason,
           'state', q.state,
           'proposer', jsonb_build_object('member_id', po.member_id, 'name', pm.display_name),
           'decider', case when q.decided_by is null then null
                           else jsonb_build_object('member_id', dop.member_id, 'name', dm.display_name) end,
           'return_reason', q.return_reason,
           'created_at', q.created_at,
           'submitted_at', q.submitted_at,
           'decided_at', q.decided_at,
           'can_edit', q.proposed_by = v_me and q.state in ('draft', 'returned') and not (q.changes ? 'base_plan_key'),
           'can_decide', q.state = 'waiting' and coalesce(v_decide, false)
                         and (q.proposed_by <> v_me or coalesce(v_alone, false)))
    into v
    from ops_plan_proposals q
    join plans p on p.id = q.plan_id
    left join plan_versions pv on pv.plan_id = q.plan_id and pv.version = q.from_version
    cross join lateral (select app.plan_version_shape(q.plan_id, q.from_version) as shape) sh
    left join ops_members po on po.id = q.proposed_by
    left join members pm on pm.id = po.member_id
    left join ops_members dop on dop.id = q.decided_by
    left join members dm on dm.id = dop.member_id
   where q.id = p_id and q.tenant_id = app.ops_tenant_id() and q.deleted_at is null;
  if v is null then
    raise exception '案が無い' using errcode = 'no_data_found';
  end if;
  return v;
end $$;
revoke all on function app.ops_plan_proposal_row(uuid) from public;
grant execute on function app.ops_plan_proposal_row(uuid) to kaname_app;

-- ⑨ 影響（20261128032600 の本体。案の後の人数は「鍵が在れば案の値（上限なしの null も）・無ければ元の版の値」）
create or replace function app.ops_plan_impact(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_plan_id uuid;
  v_from_version integer;
  v_changes jsonb;
  v_policy text;
  v_days int;
  v_new_from date;
  v_state text;
  v_decided_at timestamptz;
  v_from_terms jsonb;
  v_after_price bigint;
  v_after_members int;
  v_immediate boolean;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_from date;
  v_month date;
  v_month_text text;
  v_customers int;
  v_stopped int;
  v_diff bigint;
  v_rows jsonb;
begin
  perform app.ops_require('any');
  perform app.ops_plan_caps_ok();
  select p.plan_id, p.from_version, p.changes, p.existing_policy, p.notice_days, p.new_from, p.state, p.decided_at
    into v_plan_id, v_from_version, v_changes, v_policy, v_days, v_new_from, v_state, v_decided_at
    from ops_plan_proposals p
   where p.id = p_id and p.deleted_at is null and p.tenant_id = app.ops_tenant_id();
  if v_plan_id is null then
    raise exception '案が無い' using errcode = 'no_data_found';
  end if;
  v_from_terms := app.plan_version_terms(v_plan_id, v_from_version);
  v_after_price := coalesce((v_changes->>'price_monthly')::bigint, (v_from_terms->>'price_monthly')::bigint);
  v_after_members := case when v_changes ? 'member_limit' then (v_changes->>'member_limit')::int
                          else (v_from_terms->>'member_limit')::int end;
  v_from := case when v_state = 'decided' and v_decided_at is not null
                 then (v_decided_at at time zone 'Asia/Tokyo')::date
                 else v_today end;
  v_immediate := app.plan_immediate(v_plan_id, v_from_version, v_after_price::integer, v_after_members, v_from);
  v_month := app.plan_existing_from(v_policy, v_days, v_immediate, v_from);
  v_month_text := to_char(v_month, 'YYYY-MM');

  with c as (
    select t.id, t.name, app.tenant_stopped(t.id) as stopped, app.tenant_seat_count(t.id) as members,
           coalesce((app.plan_terms(v_plan_id, t.id, v_from)->>'price_monthly')::bigint, 0) as now_price
      from tenants t
     where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
       and app.tenant_plan_id(t.id) = v_plan_id
  )
  select count(*)::int,
         count(*) filter (where c.stopped)::int,
         coalesce(sum(v_after_price - c.now_price) filter (where not c.stopped), 0)::bigint,
         coalesce(jsonb_agg(jsonb_build_object(
           'workspace', jsonb_build_object('id', c.id, 'name', c.name),
           'members', c.members,
           'now_price', c.now_price,
           'after_price', case when c.stopped then null else v_after_price end,
           'from_month', case when c.stopped then null else v_month_text end,
           'stopped', c.stopped) order by c.name, c.id), '[]'::jsonb)
    into v_customers, v_stopped, v_diff, v_rows
    from c;

  return jsonb_build_object(
    'customers', v_customers,
    'stopped', v_stopped,
    'monthly_revenue_diff', case when v_month is null then 0 else v_diff end,
    'immediate', v_immediate,
    'existing_from', v_month_text,
    'new_from', v_new_from,
    'by_workspace', v_rows);
end $$;
revoke all on function app.ops_plan_impact(uuid) from public;
grant execute on function app.ops_plan_impact(uuid) to kaname_app;

-- ⑧ 決める（20261128032600 の本体に、上限の行・知らせる %・人数の上限なし・名前を足す）
create or replace function app.ops_plan_decide(p_id uuid, p_notice_body text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  q ops_plan_proposals%rowtype;
  v_plan plans%rowtype;
  v_from_terms jsonb;
  v_shape jsonb;
  v_after_price integer;
  v_after_members integer;
  v_after_trial integer;
  v_after_quotas jsonb;
  v_after_notify integer;
  v_from_price integer;
  v_from_members integer;
  v_immediate boolean;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_existing date;
  v_targets uuid[];
  v_version uuid;
  v_notice uuid;
  v_new_name text;
begin
  v_me := app.ops_require('plan_decide');
  select * into q from ops_plan_proposals p
   where p.id = p_id and p.tenant_id = app.ops_tenant_id() and p.deleted_at is null
   for update;
  if q.id is null then
    raise exception '案が無い' using errcode = 'no_data_found';
  end if;
  if q.state <> 'waiting' then
    return jsonb_build_object('error', 'state');
  end if;
  if q.proposed_by = v_me and app.plan_deciders_besides(v_me) > 0 then
    return jsonb_build_object('error', 'self');
  end if;

  select * into v_plan from plans pl where pl.id = q.plan_id for update;
  -- 名前を変える案・新しいプランの案：決める時に同じ名前のほかのプランが在れば、何も書かずに断る
  v_new_name := q.changes->>'name';
  if q.changes ? 'name' and exists (select 1 from plans pl
                                     where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null
                                       and pl.id <> q.plan_id and pl.name = v_new_name) then
    raise exception '同じ名前のプランがもうある' using errcode = 'unique_violation';
  end if;

  v_from_terms := app.plan_version_terms(q.plan_id, q.from_version);
  v_from_price := (v_from_terms->>'price_monthly')::integer;
  v_from_members := (v_from_terms->>'member_limit')::integer;
  -- 元の形：新しいプランの案は、元にするプランの今の版。ほかは案の元の版
  if q.from_version is null then
    select app.plan_version_shape(b.id, coalesce(b.current_version, 1)) into v_shape
      from plans b
     where b.tenant_id = app.ops_tenant_id() and b.key = q.changes->>'base_plan_key'
     order by b.deleted_at nulls first
     limit 1;
  else
    v_shape := app.plan_version_shape(q.plan_id, q.from_version);
  end if;
  v_shape := coalesce(v_shape, '{"quotas": [], "notify_percent": null}'::jsonb);
  v_after_price := coalesce((q.changes->>'price_monthly')::integer, v_from_price);
  v_after_members := case when q.changes ? 'member_limit' then (q.changes->>'member_limit')::integer else v_from_members end;
  v_after_trial := coalesce((q.changes->>'trial_days')::integer,
    (select pv.trial_days from plan_versions pv where pv.plan_id = q.plan_id and pv.version = coalesce(v_plan.current_version, 1)), 0);
  v_after_quotas := case when q.changes ? 'quotas' then q.changes->'quotas' else v_shape->'quotas' end;
  v_after_notify := case when q.changes ? 'notify_percent' then (q.changes->>'notify_percent')::integer
                         else (v_shape->>'notify_percent')::integer end;
  v_immediate := app.plan_immediate(q.plan_id, q.from_version, v_after_price, v_after_members, v_today);
  v_existing := app.plan_existing_from(q.existing_policy, q.notice_days, v_immediate, v_today);

  insert into plan_versions (plan_id, version, snapshot, released_at, price_monthly, member_limit,
                             new_from, existing_from, proposal_id, decided_by, trial_days, quotas, notify_percent)
  values (q.plan_id, q.to_version,
          jsonb_build_object('price_monthly', v_after_price, 'member_limit', v_after_members,
                             'facts', coalesce(v_plan.limits->'facts', '[]'::jsonb)),
          now(), v_after_price, v_after_members, q.new_from, v_existing, q.id, v_me, v_after_trial,
          v_after_quotas, v_after_notify)
  returning id into v_version;
  update plans set current_version = q.to_version where id = q.plan_id;
  -- 名前を替える（今あるプランの案だけ。前の名前は案に残し、決めた後の「変わること」に出す）
  if q.changes ? 'name' and not (q.changes ? 'base_plan_key') and v_new_name is distinct from v_plan.name then
    update plans set name = v_new_name where id = q.plan_id;
    update ops_plan_proposals set changes = changes || jsonb_build_object('name_before', v_plan.name) where id = q.id;
  end if;

  -- いまの顧客（K-989 の影響と同じ条件・止めている会社も含める）が変わるときだけ、管理者に向けたお知らせを 1 行（鈴は出さない・D-156.28）
  if v_existing is not null then
    select coalesce(array_agg(t.id order by t.id), '{}'::uuid[]) into v_targets
      from tenants t
     where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
       and app.tenant_plan_id(t.id) = q.plan_id;
    if cardinality(v_targets) > 0 then
      insert into notices (tenant_id, kind_id, title, body, target_tenant_ids, placements, admins_only,
                           state, publish_at, created_by, published_by)
      values (app.ops_tenant_id(), 'release', format('%sプランの料金が変わります', coalesce(v_plan.name, v_plan.key)),
              btrim(p_notice_body), v_targets, array['list']::text[], true,
              'published', now(), app.user_id(), app.user_id())
      returning id into v_notice;
    end if;
  end if;

  update ops_plan_proposals
     set state = 'decided', decided_by = v_me, decided_at = now()
   where id = q.id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.decide', 'ops_plan_proposals', q.id::text, null,
    jsonb_build_object('reason', null,
                       'price', jsonb_build_object('from', v_from_price, 'to', v_after_price),
                       'members', jsonb_build_object('from', v_from_members, 'to', v_after_members),
                       'plan_key', v_plan.key, 'step_up', true)
    || case when q.changes ? 'name'
            then jsonb_build_object('name', jsonb_build_object('from', v_plan.name, 'to', v_new_name)) else '{}'::jsonb end
    || case when q.changes ? 'quotas'
            then jsonb_build_object('quotas', jsonb_build_object('from', jsonb_array_length(v_shape->'quotas'),
                                                                 'to', jsonb_array_length(v_after_quotas)))
            else '{}'::jsonb end
    || case when q.changes ? 'notify_percent'
            then jsonb_build_object('notify_percent', jsonb_build_object('from', v_shape->'notify_percent',
                                                                         'to', v_after_notify))
            else '{}'::jsonb end);

  return jsonb_build_object('data', app.ops_plan_proposal_row(q.id), 'version', v_version, 'notice_id', v_notice);
end $$;
revoke all on function app.ops_plan_decide(uuid, text) from public;
grant execute on function app.ops_plan_decide(uuid, text) to kaname_app;

-- ⑩ プランの行（一覧と 1 行が同じ select を読む）。p_key が null なら全部
create or replace function app.ops_plan_rows(p_key text) returns table (price integer, key text, j jsonb)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_decide boolean;
begin
  v_me := app.ops_require('any');
  select 'plan_decide' = any(m.caps) into v_decide from ops_members m where m.id = v_me;
  return query
    select (vt.terms->>'price_monthly')::integer, p.key,
           jsonb_build_object(
             'plan_key', p.key,
             'name', p.name,
             'version', coalesce(p.current_version, 1),
             'price_monthly', coalesce((vt.terms->>'price_monthly')::integer, 0),
             'member_limit', (vt.terms->>'member_limit')::integer,
             'trial_days', coalesce((select pv.trial_days from plan_versions pv
                                      where pv.plan_id = p.id and pv.version = coalesce(p.current_version, 1)), 0),
             'facts', jsonb_build_array(jsonb_build_object(
                        'label', '人数',
                        'value', case when (vt.terms->>'member_limit') is null then '上限なし'
                                      else format('%s 人まで', (vt.terms->>'member_limit')::integer) end))
                      || coalesce(p.limits->'facts', '[]'::jsonb),
             'places', (select count(*)::integer
                          from tenants t
                         where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
                           and app.tenant_plan_id(t.id) = p.id),
             'proposal', (select jsonb_build_object(
                                   'id', q.id,
                                   'state', q.state,
                                   'to_version', q.to_version,
                                   'price_monthly', round((q.changes->>'price_monthly')::numeric)::integer,
                                   'proposer_name', m.display_name)
                            from ops_plan_proposals q
                            left join ops_members om on om.id = q.proposed_by
                            left join members m on m.id = om.member_id
                           where q.plan_id = p.id and q.deleted_at is null and q.state in ('draft', 'waiting')
                           order by q.created_at desc, q.id desc
                           limit 1),
             'quotas', vs.shape->'quotas',
             'notify_percent', vs.shape->'notify_percent',
             'recommended', coalesce((p.limits->>'recommended')::boolean, false),
             'can_recommend', coalesce(v_decide, false) and not coalesce((p.limits->>'recommended')::boolean, false))
      from plans p
      cross join lateral (select app.plan_version_terms(p.id, coalesce(p.current_version, 1)) as terms) vt
      cross join lateral (select app.plan_version_shape(p.id, coalesce(p.current_version, 1)) as shape) vs
     where p.tenant_id = app.ops_tenant_id() and p.deleted_at is null
       and (p_key is null or p.key = p_key);
end $$;
revoke all on function app.ops_plan_rows(text) from public;

-- ⑩ プランの一覧（値段の安い順・鍵の順）
create or replace function app.ops_plans() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('any');
  perform app.ops_plan_caps_ok();
  return coalesce((select jsonb_agg(x.j order by x.price, x.key) from app.ops_plan_rows(null) x), '[]'::jsonb);
end $$;
revoke all on function app.ops_plans() from public;
grant execute on function app.ops_plans() to kaname_app;

-- ⑩ プランの 1 行（無ければ null）
create or replace function app.ops_plan_one(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('any');
  return (select x.j from app.ops_plan_rows(p_key) x limit 1);
end $$;
revoke all on function app.ops_plan_one(text) from public;

-- ⑪ おすすめを付け替える（印は 1 つだけ。もうおすすめなら何も書かない）
create or replace function app.ops_plan_recommend(p_key text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_target plans%rowtype;
  v_before text;
begin
  v_me := app.ops_require('plan_decide');
  -- 運営の会社の消していないプランを全部つかむ（同時の 2 つを並べる）
  perform 1 from plans where tenant_id = app.ops_tenant_id() and deleted_at is null order by id for update;
  select * into v_target from plans
   where tenant_id = app.ops_tenant_id() and key = p_key and deleted_at is null;
  if v_target.id is null or coalesce(v_target.limits, '{}'::jsonb) ? 'pending_add' then
    raise exception 'プランが無い' using errcode = 'no_data_found';
  end if;
  if coalesce((v_target.limits->>'recommended')::boolean, false) then
    return app.ops_plan_one(p_key);
  end if;

  select pl.key into v_before from plans pl
   where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null
     and coalesce((pl.limits->>'recommended')::boolean, false)
   order by pl.key
   limit 1;
  update plans set limits = limits - 'recommended'
   where tenant_id = app.ops_tenant_id() and deleted_at is null and id <> v_target.id
     and coalesce(limits, '{}'::jsonb) ? 'recommended';
  update plans set limits = coalesce(limits, '{}'::jsonb) || '{"recommended": true}'::jsonb where id = v_target.id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.recommend', 'plans', v_target.id::text, null,
                               jsonb_build_object('from', v_before, 'to', p_key));
  return app.ops_plan_one(p_key);
end $$;
revoke all on function app.ops_plan_recommend(text) from public;
grant execute on function app.ops_plan_recommend(text) to kaname_app;

-- ⑫ 記録（20261226002000 の本体に、おすすめを替えた行を足す。合わせて新しい順に limit）
create or replace function app.ops_plan_history(p_plan_key text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_limit integer := coalesce(p_limit, 101);
begin
  perform app.ops_require('any');
  perform app.ops_plan_caps_ok();
  if p_plan_key is not null and not exists (select 1 from plans pl
                                             where pl.tenant_id = app.ops_tenant_id() and pl.key = p_plan_key
                                               and pl.deleted_at is null) then
    raise exception '知らないプラン' using errcode = 'invalid_parameter_value';
  end if;
  if v_limit < 1 or v_limit > 101 then
    raise exception 'limit は 1〜101' using errcode = 'invalid_parameter_value';
  end if;
  return coalesce((
    select jsonb_agg(c.j order by c.at desc, c.id desc)
      from (
        select u.at, u.id, u.j
          from (
            select e.occurred_at as at, e.id,
                   jsonb_build_object(
                     'id', e.id,
                     'at', e.occurred_at,
                     'actor_name', m.display_name,
                     'action', e.action,
                     'plan_name', p.name,
                     'to_version', q.to_version,
                     'reason', e.payload->>'reason',
                     'price', case when jsonb_typeof(e.payload->'price') = 'object'
                                   then jsonb_build_object('from', e.payload->'price'->'from', 'to', e.payload->'price'->'to') end,
                     'members', case when jsonb_typeof(e.payload->'members') = 'object'
                                     then jsonb_build_object('from', e.payload->'members'->'from', 'to', e.payload->'members'->'to') end) as j
              from ops_audit_events e
              left join ops_plan_proposals q on q.id::text = e.target_id
              left join plans p on p.id = q.plan_id
              left join members m on m.id = e.ops_member_id
             where e.tenant_id = app.ops_tenant_id() and e.deleted_at is null
               and e.target_type = 'ops_plan_proposals' and e.action like 'plan.%'
               and (p_plan_key is null or p.key = p_plan_key)
            union all
            select e.occurred_at as at, e.id,
                   jsonb_build_object(
                     'id', e.id,
                     'at', e.occurred_at,
                     'actor_name', m.display_name,
                     'action', e.action,
                     'plan_name', p2.name,
                     'to_version', null,
                     'reason', null,
                     'price', null,
                     'members', null) as j
              from ops_audit_events e
              left join plans p2 on p2.id::text = e.target_id
              left join members m on m.id = e.ops_member_id
             where e.tenant_id = app.ops_tenant_id() and e.deleted_at is null
               and e.target_type = 'plans' and e.action = 'plan.recommend'
               and (p_plan_key is null or p2.key = p_plan_key)
          ) u
         order by u.at desc, u.id desc
         limit v_limit
      ) c), '[]'::jsonb);
end $$;
revoke all on function app.ops_plan_history(text, integer) from public;
grant execute on function app.ops_plan_history(text, integer) to kaname_app;

insert into app.schema_migrations (name) values ('20261228102900_ops_plan_shape.sql') on conflict do nothing;
