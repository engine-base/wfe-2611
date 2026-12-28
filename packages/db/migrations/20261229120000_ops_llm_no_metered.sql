-- 20261229120000 運営の側に残った「従量で続ける」を無くす（K-2051・関門 C2・D-205.2・D-205.4）
--   ① app.plan_quota_retired(鍵)：もう読まない「上限の行」の鍵（llm_managed_metered_yen＝超過の値段）。鍵の名前はここだけ
--   ② app.plan_quotas_ok(jsonb)：その鍵の行は、これから書けない（20261228102900_ops_plan_shape.sql の形に 1 行を足す）
--   ③ app.plan_version_shape(プラン, 版)：版に在るその鍵の行を読まない。プランの一覧・案の前の値・会社に効く形・同じかの比べは、どれもここを読む
--   ④ app.llm_managed_tokens(会社)：今月の運営のキーの量。鍵は llm.managed.<提供者>.tokens の 1 つに決め、その和を読む
--      （前は会社の側だけが llm.managed を読み、運営の側と量が食い違っていた。費用の行 ….cost_yen は足さない）
--   ⑤ app.ops_llm()：会社の行から従量の値段（metered_yen_per_man）を外し、量は ④ から読む（会社の側と運営の側が同じ 1 か所を読む）
--   列・表・在る値は 1 つも消さない・書き換えない（関数 app.plan_llm_metered_yen_of も残す。呼ぶ所は無い）。① を偽にすれば行はまた読める。
--   20261228202400_llm_routes_settings.sql・20261229003000_quota_stop.sql の後に当てる。もう 1 度当てても壊れない

-- ① もう読まない鍵
create or replace function app.plan_quota_retired(p_key text) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select coalesce(p_key = 'llm_managed_metered_yen', false)
$$;
revoke all on function app.plan_quota_retired(text) from public;

-- ② 上限の行の並びの形。null は真（持たない）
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
                or app.plan_quota_retired(e ->> 'key')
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

-- ③ 版の形。版の行が無ければプランの行の値（上限の行は無し・知らせる % は決めていない）
create or replace function app.plan_version_shape(p_plan uuid, p_version integer) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v jsonb;
begin
  select jsonb_build_object('member_limit', coalesce(pv.member_limit, (pv.snapshot ->> 'member_limit')::integer),
                            'quotas', coalesce((select jsonb_agg(e.q order by e.n)
                                                 from jsonb_array_elements(coalesce(pv.quotas, '[]'::jsonb)) with ordinality e(q, n)
                                                where not app.plan_quota_retired(e.q ->> 'key')), '[]'::jsonb),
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

-- ④ 今月の運営のキーの量（トークン）。提供者ごとの行の和
create or replace function app.llm_managed_tokens(p_tenant uuid) returns bigint
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(sum(u.value), 0)::bigint
    from usage_meters u
   where u.tenant_id = p_tenant and u.period_start = app.llm_period_start()
     and u.deleted_at is null and u.meter_key ~ '^llm\.managed\.[a-z0-9_]+\.tokens$'
$$;
revoke all on function app.llm_managed_tokens(uuid) from public;

-- ⑤ 全社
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
                       and tok.tokens >= u.limit_man::numeric * 10000),
           'plan_limit_man', pl.plan_limit,
           'limit_man', u.limit_man,
           'custom', (pl.plan_limit is not null and l.id is not null),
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
    cross join lateral (select app.llm_managed_tokens(t.id) as tokens) tok
    cross join lateral (select app.tenant_plan_id(t.id) as plan_id) pi
    left join plans p on p.id = pi.plan_id
    cross join lateral (select app.plan_shape(pi.plan_id, t.id, v_today) as shape) sh
    cross join lateral (select app.plan_llm_limit_of(sh.shape) as plan_limit) pl
    left join ops_llm_limits l on l.target_tenant_id = t.id and l.plan_id = pi.plan_id
    cross join lateral (select case when r.managed_allowed_at is not null then 'allowed'
                                    when r.default_kind_id = 'managed' or r.offline_kind_id = 'managed' then 'requested'
                                    else 'unneeded' end as status) st
    cross join lateral (select case when st.status = 'allowed' or tok.tokens > 0
                                    then floor(tok.tokens / 10000)::integer end as used_man,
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

insert into app.schema_migrations (name) values ('20261229120000_ops_llm_no_metered.sql') on conflict do nothing;
