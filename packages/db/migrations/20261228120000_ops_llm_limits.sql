-- 20261228120000 運営：会社ごとの AI の動かし方と使用量・運営のキーの許可・1 社の使用量の上限（K-2025・関門 C2・D-083.5・D-083.6・D-156.3）
--   表 ops_llm_limits：1 社の個別の月の上限（万トークン相当）。運営の会社の行（会社の人は読めず書けない）。決めた時の会社のプランに付く
--   ① app.plan_llm_limit_of(形)・app.plan_llm_metered_yen_of(形)：プランの形（K-2029 の上限の行）から、運営のキーの月の上限と従量の値段を読む
--      （行の鍵 llm_managed・llm_managed_metered_yen を知っているのはこの 2 つの中だけ）
--   ② app.llm_plan_limit(会社)・app.llm_limit_for(会社)：その会社に今効く上限（万）。会社の側の関数（K-2024）もここを読む
--   ③ app.ops_llm()：全社の動かし方・許可・今月の使用量と上限・提供者ごとの使用量と費用
--   ④ app.ops_llm_limit(会社)：1 社の上限と、変えた履歴
--   ⑤ app.ops_llm_limit_set(会社, 上限, 読んだ時の今の値, 理由)：上限を変える・プランの値に戻す（運営の記録と会社の記録に 1 行ずつ）
--   ⑥ app.ops_llm_permit_set(会社, 許可)：運営のキーを許可する・止める（同じ）
--   ⑦ app.ops_audit_action_label：上限の 2 つ・許可の 2 つの字を足す（ほかの字は 20261226001000_ops_peek_items.sql のまま）
--   どの関数も search_path に pg_temp・public から外す。口が呼ぶ 4 つだけアプリの接続（kaname_app）に渡す。もう 1 度当てても壊れない

create table if not exists ops_llm_limits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  target_tenant_id uuid not null references tenants(id),
  plan_id uuid not null references plans(id),
  limit_man integer not null,
  updated_by uuid references members(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint ops_llm_limits_target_uq unique (target_tenant_id),
  constraint ops_llm_limits_limit_check check (limit_man between 1 and 99999)
);
create index if not exists ops_llm_limits_plan_id_idx on ops_llm_limits (plan_id);
drop trigger if exists ops_llm_limits_updated_at on ops_llm_limits;
create trigger ops_llm_limits_updated_at before update on ops_llm_limits
  for each row execute function app.set_updated_at();
insert into target_kinds (key, label) values ('ops_llm_limits', 'ops_llm_limits') on conflict do nothing;
grant select, insert, update, delete on ops_llm_limits to kaname_app;

-- 個別の行は「決めた時の会社のプラン」に付く。プランを添えずに足した行には、その会社の今のプランを入れる（列は null を許さない）
create or replace function app.ops_llm_limits_plan_default() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.plan_id is null and new.target_tenant_id is not null then
    new.plan_id := app.tenant_plan_id(new.target_tenant_id);
  end if;
  return new;
end $$;
revoke all on function app.ops_llm_limits_plan_default() from public;
drop trigger if exists ops_llm_limits_plan_default on ops_llm_limits;
create trigger ops_llm_limits_plan_default before insert on ops_llm_limits
  for each row execute function app.ops_llm_limits_plan_default();

-- ① プランの形から読む（鍵の名前はここだけ）
create or replace function app.plan_llm_limit_of(p_shape jsonb) returns integer
language sql immutable set search_path = public, app, pg_temp as $$
  select case when jsonb_typeof(q -> 'amount') = 'number' and (q ->> 'amount') ~ '^[0-9]{1,5}$'
                   and (q ->> 'amount')::integer between 1 and 99999
              then (q ->> 'amount')::integer end
    from jsonb_array_elements(case when jsonb_typeof(p_shape -> 'quotas') = 'array' then p_shape -> 'quotas'
                                   else '[]'::jsonb end) q
   where q ->> 'key' = 'llm_managed'
   limit 1
$$;
revoke all on function app.plan_llm_limit_of(jsonb) from public;

create or replace function app.plan_llm_metered_yen_of(p_shape jsonb) returns integer
language sql immutable set search_path = public, app, pg_temp as $$
  select case when jsonb_typeof(q -> 'amount') = 'number' and (q ->> 'amount') ~ '^[0-9]{1,10}$'
                   and (q ->> 'amount')::bigint <= 2000000000
              then (q ->> 'amount')::integer end
    from jsonb_array_elements(case when jsonb_typeof(p_shape -> 'quotas') = 'array' then p_shape -> 'quotas'
                                   else '[]'::jsonb end) q
   where q ->> 'key' = 'llm_managed_metered_yen'
   limit 1
$$;
revoke all on function app.plan_llm_metered_yen_of(jsonb) from public;

-- ② その会社に今効く上限（万）。プランの値と、個別の値を重ねた値
create or replace function app.llm_plan_limit(p_tenant uuid) returns integer
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.plan_llm_limit_of(
           app.plan_shape(app.tenant_plan_id(p_tenant), p_tenant, (now() at time zone 'Asia/Tokyo')::date))
$$;
revoke all on function app.llm_plan_limit(uuid) from public;

create or replace function app.llm_limit_for(p_tenant uuid) returns integer
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case when s.plan_limit is null then null
              else coalesce((select l.limit_man from ops_llm_limits l
                              where l.target_tenant_id = p_tenant and l.plan_id = app.tenant_plan_id(p_tenant)),
                            s.plan_limit) end
    from (select app.llm_plan_limit(p_tenant) as plan_limit) s
$$;
revoke all on function app.llm_limit_for(uuid) from public;

-- ③ 全社
create or replace function app.ops_llm() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_om uuid;
  v_ops uuid := app.ops_tenant_id();
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_month date := date_trunc('month', now() at time zone 'Asia/Tokyo')::date;
  v_companies jsonb;
  v_providers jsonb;
  v_plans jsonb;
begin
  v_om := app.ops_require('any');

  with r as (
    select distinct on (lr.tenant_id) lr.*
      from llm_routes lr
     where lr.deleted_at is null
     order by lr.tenant_id, lr.created_at desc, lr.id desc
  ), tok as (
    select um.tenant_id, sum(um.value) as tokens
      from usage_meters um
     where um.deleted_at is null and um.period_start = v_month
       and um.meter_key ~ '^llm\.managed\.[a-z0-9_]+\.tokens$'
     group by um.tenant_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tenant_id', t.id,
           'name', t.name,
           'plan_key', p.key,
           'plan_name', p.name,
           'route', r.default_kind_id,
           'route_closed', r.offline_kind_id,
           'provider', r.provider_id,
           'status', st.status,
           'allowed_on', to_char(r.managed_allowed_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD'),
           'used_man', u.used_man,
           'reached', (u.used_man is not null and u.limit_man is not null
                       and coalesce(tok.tokens, 0) >= u.limit_man::numeric * 10000),
           'plan_limit_man', pl.plan_limit,
           'limit_man', u.limit_man,
           'custom', (pl.plan_limit is not null and l.id is not null),
           'metered_yen_per_man', pl.yen,
           'warn_percent', (sh.shape ->> 'notify_percent')::integer,
           'told_by', (select m.display_name
                         from audit_events a
                         join members m on m.id = a.actor_member_id
                        where a.tenant_id = t.id and a.action = 'llm_routes.overage_ack'
                          and a.occurred_at >= (v_month::timestamp at time zone 'Asia/Tokyo')
                        order by a.occurred_at desc, a.id desc
                        limit 1)
         ) order by t.name, t.id), '[]'::jsonb)
    into v_companies
    from r
    join tenants t on t.id = r.tenant_id and t.deleted_at is null and t.half_made_at is null and t.id <> v_ops
    left join tok on tok.tenant_id = t.id
    cross join lateral (select app.tenant_plan_id(t.id) as plan_id) pi
    left join plans p on p.id = pi.plan_id
    cross join lateral (select app.plan_shape(pi.plan_id, t.id, v_today) as shape) sh
    cross join lateral (select app.plan_llm_limit_of(sh.shape) as plan_limit,
                               app.plan_llm_metered_yen_of(sh.shape) as yen) pl
    left join ops_llm_limits l on l.target_tenant_id = t.id and l.plan_id = pi.plan_id
    cross join lateral (select case when r.managed_allowed_at is not null then 'allowed'
                                    when r.default_kind_id = 'managed' or r.offline_kind_id = 'managed' then 'requested'
                                    else 'unneeded' end as status) st
    cross join lateral (select case when st.status = 'allowed' or coalesce(tok.tokens, 0) > 0
                                    then floor(coalesce(tok.tokens, 0) / 10000)::integer end as used_man,
                               case when pl.plan_limit is null then null
                                    else coalesce(l.limit_man, pl.plan_limit) end as limit_man) u;

  -- 提供者ごと：量は提供者ごとの和を万に切り捨てる（会社ごとに切り捨ててから足さない）
  with m as (
    select um.tenant_id, split_part(um.meter_key, '.', 3) as provider, split_part(um.meter_key, '.', 4) as kind,
           sum(um.value) as v
      from usage_meters um
     where um.deleted_at is null and um.period_start = v_month
       and um.meter_key ~ '^llm\.managed\.[a-z0-9_]+\.(tokens|cost_yen)$'
     group by um.tenant_id, split_part(um.meter_key, '.', 3), split_part(um.meter_key, '.', 4)
  ), g as (
    select m.provider,
           floor(coalesce(sum(m.v) filter (where m.kind = 'tokens'), 0) / 10000)::bigint as used_man,
           (count(*) filter (where m.kind = 'tokens' and m.v > 0))::integer as companies,
           (sum(m.v) filter (where m.kind = 'cost_yen'))::bigint as cost_yen
      from m
     group by m.provider
  )
  select coalesce(jsonb_agg(jsonb_build_object('provider', g.provider, 'companies', g.companies,
                                               'used_man', g.used_man, 'cost_yen', g.cost_yen)
                            order by g.used_man desc, g.provider), '[]'::jsonb)
    into v_providers
    from g;

  select coalesce(jsonb_agg(jsonb_build_object('plan_key', x.key, 'name', x.name, 'limit_man', x.limit_man)
                            order by x.price, x.key), '[]'::jsonb)
    into v_plans
    from (select p.key, p.name, coalesce(p.price_monthly, 0) as price,
                 app.plan_llm_limit_of(app.plan_version_shape(p.id, coalesce(p.current_version, 1))) as limit_man
            from plans p
           where p.tenant_id = v_ops and p.deleted_at is null) x
   where x.limit_man is not null;

  return jsonb_build_object(
    'month', to_char(v_month, 'YYYY-MM'),
    'can_edit', exists (select 1 from ops_members o where o.id = v_om and 'money' = any(o.caps)),
    'plan_limits', v_plans,
    'companies', v_companies,
    'providers', v_providers);
end $$;
revoke all on function app.ops_llm() from public;
grant execute on function app.ops_llm() to kaname_app;

-- ④ 1 社
create or replace function app.ops_llm_limit(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_om uuid;
  v_plan uuid;
  v_plan_limit integer;
  v_history jsonb;
begin
  v_om := app.ops_require('any');
  perform app.ops_target(p_tenant);
  v_plan := app.tenant_plan_id(p_tenant);
  v_plan_limit := app.llm_plan_limit(p_tenant);

  select coalesce(jsonb_agg(h.j order by h.occurred_at desc, h.id desc), '[]'::jsonb)
    into v_history
    from (select e.id, e.occurred_at,
                 jsonb_build_object(
                   'id', e.id,
                   'at', to_char(e.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                   'actor_name', m.display_name,
                   'from_man', (e.payload ->> 'from_man')::integer,
                   'to_man', (e.payload ->> 'to_man')::integer,
                   'reset', coalesce((e.payload ->> 'reset')::boolean, false),
                   'reason', coalesce(e.payload ->> 'reason', '')) as j
            from ops_audit_events e
            left join members m on m.id = e.ops_member_id
           where e.tenant_id = app.ops_tenant_id() and e.target_tenant_id = p_tenant
             and e.action in ('llm.limit_set', 'llm.limit_reset')
           order by e.occurred_at desc, e.id desc
           limit 20) h;

  return (
    select jsonb_build_object(
             'tenant_id', t.id,
             'name', t.name,
             'plan_key', p.key,
             'plan_name', p.name,
             'plan_limit_man', v_plan_limit,
             'limit_man', app.llm_limit_for(p_tenant),
             'custom', (v_plan_limit is not null and exists (
                          select 1 from ops_llm_limits l where l.target_tenant_id = p_tenant and l.plan_id = v_plan)),
             'can_edit', exists (select 1 from ops_members o where o.id = v_om and 'money' = any(o.caps)),
             'history', v_history)
      from tenants t
      left join plans p on p.id = v_plan
     where t.id = p_tenant);
end $$;
revoke all on function app.ops_llm_limit(uuid) from public;
grant execute on function app.ops_llm_limit(uuid) to kaname_app;

-- ⑤ 上限を変える・プランの値に戻す。取り合いは「読んだ時の今の値」で止める（個別の行が無い会社にも版が要らない）
create or replace function app.ops_llm_limit_set(p_tenant uuid, p_limit integer, p_expected integer, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_plan uuid;
  v_plan_limit integer;
  v_now integer;
  v_new integer;
  v_reason text;
  v_row ops_llm_limits%rowtype;
  v_has boolean;
  v_reset boolean;
  v_by text;
  v_at timestamptz;
begin
  perform app.ops_require('money');
  perform app.ops_target(p_tenant);
  perform pg_advisory_xact_lock(hashtext('ops_llm_limits:' || p_tenant::text));

  -- 形の 2 層目。理由は前後の空白（半角・全角・タブ・改行）を落とす。中の空白は残す
  v_reason := btrim(coalesce(p_reason, ''), E' \t\r\n　');
  if (p_limit is not null and p_limit not between 1 and 99999)
     or p_expected is null or p_expected not between 1 and 99999
     or v_reason = '' or char_length(v_reason) > 500 then
    raise exception '上限・今の値・理由の決まりの外' using errcode = 'invalid_parameter_value';
  end if;

  v_plan := app.tenant_plan_id(p_tenant);
  v_plan_limit := app.llm_plan_limit(p_tenant);
  if v_plan_limit is null then
    return jsonb_build_object('error', 'no_plan_limit');
  end if;
  v_now := app.llm_limit_for(p_tenant);
  v_new := coalesce(p_limit, v_plan_limit);
  v_reset := (v_new = v_plan_limit);
  select * into v_row from ops_llm_limits l where l.target_tenant_id = p_tenant for update;
  v_has := found;

  if v_new = v_now then
    -- 数は変わらない。個別の行が残っていて、新しい値がプランの値なら、行を消して「戻した」を 1 行残す
    if v_has and v_reset then
      delete from ops_llm_limits where id = v_row.id;
      perform app.record_ops_audit(p_tenant, 'llm.limit_reset', 'ops_llm_limits', p_tenant::text, null,
                                   jsonb_build_object('reason', v_reason, 'from_man', v_now, 'to_man', v_new, 'reset', true));
    end if;
    return jsonb_build_object('data', app.ops_llm_limit(p_tenant));
  end if;

  if p_expected <> v_now then
    if v_has and v_row.plan_id = v_plan then
      select m.display_name into v_by from members m where m.id = v_row.updated_by;
      v_at := v_row.updated_at;
    else
      select m.display_name, e.occurred_at into v_by, v_at
        from ops_audit_events e
        left join members m on m.id = e.ops_member_id
       where e.tenant_id = app.ops_tenant_id() and e.target_tenant_id = p_tenant
         and e.action in ('llm.limit_set', 'llm.limit_reset')
       order by e.occurred_at desc, e.id desc
       limit 1;
    end if;
    return jsonb_build_object('error', 'changed', 'by_name', v_by, 'at', v_at);
  end if;

  if v_reset then
    delete from ops_llm_limits where target_tenant_id = p_tenant;
  else
    insert into ops_llm_limits (target_tenant_id, plan_id, limit_man, updated_by)
    values (p_tenant, v_plan, v_new, app.user_id())
    on conflict (target_tenant_id) do update
      set limit_man = excluded.limit_man, plan_id = excluded.plan_id, updated_by = app.user_id(), updated_at = now();
  end if;

  perform app.record_ops_audit(p_tenant, case when v_reset then 'llm.limit_reset' else 'llm.limit_set' end,
                               'ops_llm_limits', p_tenant::text, null,
                               jsonb_build_object('reason', v_reason, 'from_man', v_now, 'to_man', v_new, 'reset', v_reset));
  return jsonb_build_object('data', app.ops_llm_limit(p_tenant));
end $$;
revoke all on function app.ops_llm_limit_set(uuid, integer, integer, text) from public;
grant execute on function app.ops_llm_limit_set(uuid, integer, integer, text) to kaname_app;

-- ⑥ 運営のキーを許可する・止める（動かし方の列は変えない）
create or replace function app.ops_llm_permit_set(p_tenant uuid, p_allowed boolean) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_row llm_routes%rowtype;
  v_has boolean;
  v_before text := 'unneeded';
  v_after text;
  v_wrote boolean := false;
begin
  perform app.ops_require('money');
  perform app.ops_target(p_tenant);
  if p_allowed is null then
    raise exception '許可の決まりの外' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtext('ops_llm_permit:' || p_tenant::text));

  select * into v_row
    from llm_routes lr
   where lr.tenant_id = p_tenant and lr.deleted_at is null
   order by lr.created_at desc, lr.id desc
   limit 1
     for update;
  v_has := found;
  if v_has then
    v_before := case when v_row.managed_allowed_at is not null then 'allowed'
                     when v_row.default_kind_id = 'managed' or v_row.offline_kind_id = 'managed' then 'requested'
                     else 'unneeded' end;
  end if;

  if p_allowed then
    if not v_has then
      insert into llm_routes (tenant_id, managed_allowed_at, managed_allowed_by_ops_member_id, created_by)
      values (p_tenant, now(), app.user_id(), app.user_id())
      returning * into v_row;
      v_wrote := true;
    elsif v_row.managed_allowed_at is null then
      update llm_routes
         set managed_allowed_at = now(), managed_allowed_by_ops_member_id = app.user_id(), updated_by = app.user_id()
       where id = v_row.id
      returning * into v_row;
      v_wrote := true;
    end if;
  elsif v_has and v_row.managed_allowed_at is not null then
    update llm_routes
       set managed_allowed_at = null, managed_allowed_by_ops_member_id = null, updated_by = app.user_id()
     where id = v_row.id
    returning * into v_row;
    v_wrote := true;
  end if;

  v_after := case when v_row.id is null then 'unneeded'
                  when v_row.managed_allowed_at is not null then 'allowed'
                  when v_row.default_kind_id = 'managed' or v_row.offline_kind_id = 'managed' then 'requested'
                  else 'unneeded' end;
  if v_wrote then
    perform app.record_ops_audit(p_tenant, case when p_allowed then 'llm.permit_allow' else 'llm.permit_stop' end,
                                 'llm_routes', v_row.id::text, null,
                                 jsonb_build_object('from', v_before, 'to', v_after));
  end if;
  return jsonb_build_object('data', jsonb_build_object(
    'tenant_id', p_tenant,
    'status', v_after,
    'allowed_on', to_char(v_row.managed_allowed_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD')));
end $$;
revoke all on function app.ops_llm_permit_set(uuid, boolean) from public;
grant execute on function app.ops_llm_permit_set(uuid, boolean) to kaname_app;

-- ⑦ 運営の記録の字（上限の 2 つ・許可の 2 つを足す。ほかは 20261226001000_ops_peek_items.sql と同じ）
create or replace function app.ops_audit_action_label(p_action text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_action
    when 'peek.open' then '中を見た'
    when 'peek.close' then '中を見るのを閉じた'
    when 'peek.list' then '中の一覧を見た'
    when 'peek.read' then '中の 1 件を開いた'
    when 'workspace.stop_scheduled' then '止める日を決めた'
    when 'workspace.stop' then '止めた'
    when 'workspace.resume' then '再開した'
    when 'verification.resend' then '本人確認のメールを送り直した'
    when 'plan.change' then '代わりにプランを変えた'
    when 'invoice.issue' then '請求書を出した'
    when 'payment.record' then '入金を記録した'
    when 'notice.send' then 'お知らせを送った'
    when 'inquiry.take' then '問い合わせの担当を取った'
    when 'inquiry.release' then '問い合わせの担当を外した'
    when 'inquiry.done' then '問い合わせを済みにした'
    when 'inquiry.reopen' then '問い合わせを開き直した'
    when 'inquiry.later' then '問い合わせを後でにした'
    when 'inquiry.reply' then '問い合わせに返した'
    when 'inquiry.note' then '社内メモを書いた'
    when 'invoice.overdue_notice' then '期限を過ぎた知らせを出した'
    when 'pwned.acknowledge' then '照合が使えなかった登録を確かめた'
    when 'llm.limit_set' then 'AI の使用量の上限を変えた'
    when 'llm.limit_reset' then 'AI の使用量の上限をプランの値に戻した'
    when 'llm.permit_allow' then '運営のキーを許可した'
    when 'llm.permit_stop' then '運営のキーの許可を止めた'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;

insert into app.schema_migrations (name) values ('20261228120000_ops_llm_limits.sql') on conflict do nothing;
