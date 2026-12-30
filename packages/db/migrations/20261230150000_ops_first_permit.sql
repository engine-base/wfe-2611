-- 運営が、申請の無い会社にも運営のキーを許可できるようにする・人数の上限なしのプランを、数と同じに比べて残す（K-2071）
--   ① app.ops_llm()：会社の並びを、動かし方の行（llm_routes）の在る会社だけでなく、全部の会社にする。
--      会社は運営の許可が無いと「運営マネージド」を選べず、動かし方を一度も保存していない会社は行も無いので、
--      並びに出ず、最初の許可を押す所が無かった。行の無い会社は「不要」・動かし方は空で出る（ほかの欄の決まりは今のまま）
--   ② app.plan_proposal_same：今の人数の上限を、プランの行の古い数でなく今の版の値で比べる。
--      上限なしの版から元の数へ戻す案が「変わる所が無い」と断られていた
--   ③ app.plan_proposal_audit_payload：記録の「前の人数」も今の版の値にする。上限なしが 0 人と残っていた（上限なしは null のまま残す）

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
    from tenants t
    left join r on r.tenant_id = t.id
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
                                    else coalesce(l.limit_man, pl.plan_limit) end as limit_man) u
   where t.deleted_at is null and t.half_made_at is null and t.id <> v_ops;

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

create or replace function app.plan_proposal_same(p_plan uuid, p_changes jsonb) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce((p_changes ->> 'price_monthly')::numeric = round(coalesce(p.price_monthly, 0))
                  and p_changes ? 'member_limit'
                  and (p_changes ->> 'member_limit')::integer is not distinct from (s.shape ->> 'member_limit')::integer, false)
    from plans p
    cross join lateral (select app.plan_version_shape(p.id, coalesce(p.current_version, 1)) as shape) s
   where p.id = p_plan
$$;
revoke all on function app.plan_proposal_same(uuid, jsonb) from public;
grant execute on function app.plan_proposal_same(uuid, jsonb) to kaname_app;

create or replace function app.plan_proposal_audit_payload(p_plan uuid, p_changes jsonb, p_reason text) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
           'reason', p_reason,
           'price', jsonb_build_object('from', round(coalesce(p.price_monthly, 0))::integer, 'to', p_changes -> 'price_monthly'),
           'members', jsonb_build_object('from', s.shape -> 'member_limit', 'to', p_changes -> 'member_limit'),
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

insert into app.schema_migrations (name) values ('20261230150000_ops_first_permit.sql') on conflict do nothing;
