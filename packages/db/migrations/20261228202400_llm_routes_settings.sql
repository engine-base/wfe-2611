-- 20261228202400 AI の動かし方（K-2024・画面 /settings/llm・行為 A82・関門 C1・C2・C8・D-083・D-200.7）
--   ① 台帳 llm_route_kinds（動かす道の種類）・llm_providers（提供者と確かめ先）。会社の境を持たない。行を足せば画面・口・MCP に出る
--   ② 表 llm_keys（会社の API キー。金庫の参照だけ・会社と提供者に生きた行は 1 つ・会社の人の文脈からは読めず書けない）
--   ③ llm_routes の直し（列 overage_ack_period・台帳への結び・会社に生きた行は 1 つ・書くのは関数だけ）
--   ④ 関数：読む・保存する・上限の知らせを片づける・預ける前の確かめ・確かめが通らなかった記録・預ける・失効させる・
--      キーの知らせを片づける・無効にする（実行の葉が呼ぶ）・宛先の許し（関門 C1）
--   上限は運営の葉 K-2025 の関数 app.llm_limit_for（万）から読む（20261228120000_ops_llm_limits.sql の後に当てる）。
--   どの関数も security definer・search_path に pg_temp・public から外す。もう 1 度当てても壊れない

-- ---------------------------------------------------------------- ① 台帳
create table if not exists llm_route_kinds (
  key text primary key,
  label text not null,
  note text not null default '',
  offline_label text,
  offline_note text,
  use_default boolean not null default false,
  use_offline boolean not null default false,
  is_default_pick boolean not null default false,
  is_offline_pick boolean not null default false,
  member_side boolean not null default false,
  needs_ops_allow boolean not null default false,
  sort int not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists llm_route_kinds_updated_at on llm_route_kinds;
create trigger llm_route_kinds_updated_at before update on llm_route_kinds
  for each row execute function app.set_updated_at();
revoke all on llm_route_kinds from kaname_app;
grant select on llm_route_kinds to kaname_app;

insert into llm_route_kinds
  (key, label, note, offline_label, offline_note, use_default, use_offline, is_default_pick, is_offline_pick, member_side, needs_ops_allow, sort)
values
  ('bridge', 'メンバー各自の PC の Bridge',
   '各自の PC が開いている間に、各自の契約で動きます。費用は Kaname の請求に乗りません。',
   null, null, true, false, true, false, true, false, 10),
  ('byok', '会社の API キー（Anthropic・OpenAI・Google）',
   'PC が閉じていても、Kaname のサーバーで動きます。費用は提供者から会社へ請求されます。',
   '会社の API キーで動かす', 'Kaname のサーバーで動きます。承認が要るものは承認待ちで止まります。',
   true, true, false, false, false, false, 20),
  ('managed', '運営マネージド',
   '運営のキーで動きます。プランの上限まで含み、超えた分は同じ請求書に従量で乗ります。',
   '運営マネージドで動かす', '上限に近づくと、管理者にお知らせが届きます。',
   true, true, false, false, false, true, 30),
  ('wait', '待つ（PC が開いたら順に片づける）', '外に出るものは止まったままです。',
   '待つ（PC が開いたら順に片づける）', '外に出るものは止まったままです。',
   false, true, false, true, false, false, 5)
on conflict (key) do nothing;

create table if not exists llm_providers (
  key text primary key,
  label text not null,
  verify_url text not null,
  verify_header text not null,
  verify_prefix text not null default '',
  verify_extra jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint llm_providers_verify_url_https check (verify_url like 'https://%')
);
drop trigger if exists llm_providers_updated_at on llm_providers;
create trigger llm_providers_updated_at before update on llm_providers
  for each row execute function app.set_updated_at();
-- 確かめ先の列は関数の中からだけ読む
revoke all on llm_providers from kaname_app;
grant select (key, label, sort, enabled) on llm_providers to kaname_app;

insert into llm_providers (key, label, verify_url, verify_header, verify_prefix, verify_extra, sort) values
  ('anthropic', 'Anthropic', 'https://api.anthropic.com/v1/models', 'x-api-key', '',
   '{"anthropic-version": "2023-06-01"}'::jsonb, 10),
  ('openai', 'OpenAI', 'https://api.openai.com/v1/models', 'authorization', 'Bearer ', '{}'::jsonb, 20),
  ('google', 'Google', 'https://generativelanguage.googleapis.com/v1beta/models', 'x-goog-api-key', '', '{}'::jsonb, 30)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- ② 会社の API キー（金庫の参照だけ）
create table if not exists llm_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  provider_key text not null references llm_providers(key),
  vault_ref text not null,
  state text not null default 'valid' check (state in ('valid', 'invalid')),
  deposited_by uuid references members(id),
  deposited_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  invalid_ack_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists llm_keys_tenant_idx on llm_keys (tenant_id);
create unique index if not exists llm_keys_live_uidx on llm_keys (tenant_id, provider_key)
  where revoked_at is null and deleted_at is null;
drop trigger if exists llm_keys_updated_at on llm_keys;
create trigger llm_keys_updated_at before update on llm_keys
  for each row execute function app.set_updated_at();
insert into target_kinds (key, label) values ('llm_keys', 'llm_keys') on conflict do nothing;
alter table llm_keys enable row level security;
-- 会社の人の文脈からは読めず書けない（読む・書くのは下の関数だけ）
revoke all on llm_keys from kaname_app;

-- ---------------------------------------------------------------- ③ llm_routes の直し
alter table llm_routes add column if not exists overage_ack_period date;

-- 台帳に無い字は null に直してから結ぶ
update llm_routes set default_kind_id = null
 where default_kind_id is not null and default_kind_id not in (select key from llm_route_kinds);
update llm_routes set offline_kind_id = null
 where offline_kind_id is not null and offline_kind_id not in (select key from llm_route_kinds);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'llm_routes_default_kind_fk') then
    alter table llm_routes add constraint llm_routes_default_kind_fk
      foreign key (default_kind_id) references llm_route_kinds(key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'llm_routes_offline_kind_fk') then
    alter table llm_routes add constraint llm_routes_offline_kind_fk
      foreign key (offline_kind_id) references llm_route_kinds(key);
  end if;
end $$;

-- 同じ会社に生きた行が 2 つ以上在れば、いちばん新しい 1 行を残す
update llm_routes lr set deleted_at = now()
 where lr.deleted_at is null
   and exists (select 1 from llm_routes o
                where o.tenant_id = lr.tenant_id and o.deleted_at is null
                  and (o.updated_at, o.id) > (lr.updated_at, lr.id));
create unique index if not exists llm_routes_tenant_live_uidx on llm_routes (tenant_id) where deleted_at is null;

-- 書くのは関数だけ（管理者が運営の許可を自分で入れられないように）
revoke insert, update, delete, truncate on llm_routes from kaname_app;

-- ---------------------------------------------------------------- ④ 関数
-- 月の頭（日本時間）
create or replace function app.llm_period_start() returns date
language sql stable set search_path = public, app, pg_temp as $$
  select (date_trunc('month', now() at time zone 'Asia/Tokyo'))::date
$$;
revoke all on function app.llm_period_start() from public;
grant execute on function app.llm_period_start() to kaname_app;

-- 管理者の確かめ（関数の頭の共通の形）。通ればその人の id
create or replace function app.llm_require_admin() returns uuid
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid := app.user_id();
begin
  if v_tenant is null or v_user is null or not app.member_ok() then
    raise exception 'AI の動かし方を扱えるのは会社の人だけ' using errcode = '42501';
  end if;
  if not app.is_admin(v_user)
     or not exists (select 1 from members m
                     where m.id = v_user and m.tenant_id = v_tenant and m.suspended_at is null) then
    raise exception 'AI の動かし方を扱えるのは管理者だけ' using errcode = '42501';
  end if;
  return v_user;
end $$;
revoke all on function app.llm_require_admin() from public;

-- 今月の運営マネージドの量（トークン）
create or replace function app.llm_managed_tokens(p_tenant uuid) returns bigint
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(sum(u.value), 0)::bigint
    from usage_meters u
   where u.tenant_id = p_tenant and u.period_start = app.llm_period_start()
     and u.deleted_at is null and u.meter_key = 'llm.managed'
$$;
revoke all on function app.llm_managed_tokens(uuid) from public;

-- 答えの形 LlmRoutes を組む（確かめは呼ぶ側。書いた後の値を読むので volatile）
create or replace function app.llm_routes_data() returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_period date := app.llm_period_start();
  v_allowed boolean := false;
  v_default text;
  v_offline text;
  v_ack date;
  v_limit_man integer;
begin
  select lr.default_kind_id, lr.offline_kind_id, lr.managed_allowed_at is not null, lr.overage_ack_period
    into v_default, v_offline, v_allowed, v_ack
    from llm_routes lr
   where lr.tenant_id = v_tenant and lr.deleted_at is null
   limit 1;
  v_allowed := coalesce(v_allowed, false);
  v_default := coalesce(v_default, (select k.key from llm_route_kinds k where k.is_default_pick order by k.sort, k.key limit 1));
  v_offline := coalesce(v_offline, (select k.key from llm_route_kinds k where k.is_offline_pick order by k.sort, k.key limit 1));
  v_limit_man := app.llm_limit_for(v_tenant);

  return jsonb_build_object(
    'default_route', v_default,
    'offline_route', v_offline,
    'routes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', k.key, 'label', k.label, 'note', k.note,
               'selectable', not (k.needs_ops_allow and not v_allowed),
               'reason', case when k.needs_ops_allow and not v_allowed then 'not_allowed' end,
               'needs_allow', k.needs_ops_allow,
               'member_side', k.member_side) order by k.sort, k.key)
        from llm_route_kinds k where k.enabled and k.use_default), '[]'::jsonb),
    'offline_routes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', k.key, 'label', coalesce(k.offline_label, k.label), 'note', coalesce(k.offline_note, k.note),
               'selectable', not (k.needs_ops_allow and not v_allowed),
               'reason', case when k.needs_ops_allow and not v_allowed then 'not_allowed' end) order by k.sort, k.key)
        from llm_route_kinds k where k.enabled and k.use_offline), '[]'::jsonb),
    'managed_allowed', v_allowed,
    'keys', coalesce((
      select jsonb_agg(jsonb_build_object(
               'provider', p.key, 'label', p.label,
               'state', coalesce(lk.state, 'none'),
               'by', m.display_name,
               'since', to_char(lk.deposited_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD'),
               'checked_at', to_char(lk.checked_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'alert_acknowledged', coalesce(lk.state = 'invalid' and lk.invalid_ack_at is not null, false))
             order by p.sort, p.key)
        from llm_providers p
        left join llm_keys lk on lk.tenant_id = v_tenant and lk.provider_key = p.key
                             and lk.revoked_at is null and lk.deleted_at is null
        left join members m on m.id = lk.deposited_by
       where p.enabled), '[]'::jsonb),
    'usage', jsonb_build_object(
      'period_start', to_char(v_period, 'YYYY-MM-DD'),
      'managed', jsonb_build_object('tokens', app.llm_managed_tokens(v_tenant), 'limit', v_limit_man::bigint * 10000),
      'byok', coalesce((
        select jsonb_agg(jsonb_build_object('provider', p.key, 'label', p.label, 'tokens', x.tokens) order by p.sort, p.key)
          from llm_providers p
          join lateral (select coalesce(sum(u.value), 0)::bigint as tokens, count(*) as n
                          from usage_meters u
                         where u.tenant_id = v_tenant and u.period_start = v_period and u.deleted_at is null
                           and u.meter_key = 'llm.byok.' || p.key) x on x.n > 0
         where p.enabled), '[]'::jsonb)),
    'overage_acknowledged', coalesce(v_ack = v_period, false));
end $$;
revoke all on function app.llm_routes_data() from public;

-- 読む
create or replace function app.llm_routes_read() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.llm_require_admin();
  return app.llm_routes_data();
end $$;
revoke all on function app.llm_routes_read() from public;
grant execute on function app.llm_routes_read() to kaname_app;

-- 保存する
create or replace function app.llm_routes_save(p_default text, p_offline text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid;
  v_id uuid;
  v_allowed boolean := false;
  v_from_default text;
  v_from_offline text;
  v_default_needs boolean;
  v_offline_needs boolean;
begin
  v_user := app.llm_require_admin();
  perform app.admin_lock();

  select k.needs_ops_allow into v_default_needs
    from llm_route_kinds k where k.key = p_default and k.enabled and k.use_default;
  if not found then
    return jsonb_build_object('error', 'unknown', 'field', 'default_route');
  end if;
  select k.needs_ops_allow into v_offline_needs
    from llm_route_kinds k where k.key = p_offline and k.enabled and k.use_offline;
  if not found then
    return jsonb_build_object('error', 'unknown', 'field', 'offline_route');
  end if;

  select lr.id, lr.default_kind_id, lr.offline_kind_id, lr.managed_allowed_at is not null
    into v_id, v_from_default, v_from_offline, v_allowed
    from llm_routes lr
   where lr.tenant_id = v_tenant and lr.deleted_at is null
   limit 1 for update;
  v_allowed := coalesce(v_allowed, false);
  if v_default_needs and not v_allowed then
    return jsonb_build_object('error', 'not_selectable', 'field', 'default_route', 'reason', 'not_allowed');
  end if;
  if v_offline_needs and not v_allowed then
    return jsonb_build_object('error', 'not_selectable', 'field', 'offline_route', 'reason', 'not_allowed');
  end if;

  v_from_default := coalesce(v_from_default, (select k.key from llm_route_kinds k where k.is_default_pick order by k.sort, k.key limit 1));
  v_from_offline := coalesce(v_from_offline, (select k.key from llm_route_kinds k where k.is_offline_pick order by k.sort, k.key limit 1));
  if v_from_default is not distinct from p_default and v_from_offline is not distinct from p_offline then
    return jsonb_build_object('changed', false, 'data', app.llm_routes_data());
  end if;

  if v_id is null then
    insert into llm_routes (tenant_id, default_kind_id, offline_kind_id, created_by, updated_by)
    values (v_tenant, p_default, p_offline, v_user, v_user)
    returning id into v_id;
  else
    update llm_routes
       set default_kind_id = p_default, offline_kind_id = p_offline, updated_by = v_user, updated_at = now()
     where id = v_id;
  end if;
  perform app.record_audit('llm_routes.update', 'llm_routes', v_id::text, 'C2',
    jsonb_build_object('from', jsonb_build_object('default_route', v_from_default, 'offline_route', v_from_offline),
                       'to', jsonb_build_object('default_route', p_default, 'offline_route', p_offline)));
  return jsonb_build_object('changed', true, 'data', app.llm_routes_data());
end $$;
revoke all on function app.llm_routes_save(text, text) from public;
grant execute on function app.llm_routes_save(text, text) to kaname_app;

-- 上限に届いた知らせを片づける
create or replace function app.llm_overage_ack() returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid;
  v_period date := app.llm_period_start();
  v_id uuid;
  v_ack date;
  v_tokens bigint;
  v_limit bigint;
begin
  v_user := app.llm_require_admin();
  perform app.admin_lock();

  v_tokens := app.llm_managed_tokens(v_tenant);
  v_limit := app.llm_limit_for(v_tenant)::bigint * 10000;
  if v_limit is null or v_tokens < v_limit then
    return jsonb_build_object('error', 'not_over');
  end if;

  select lr.id, lr.overage_ack_period into v_id, v_ack
    from llm_routes lr
   where lr.tenant_id = v_tenant and lr.deleted_at is null
   limit 1 for update;
  if v_ack is not distinct from v_period then
    return jsonb_build_object('changed', false, 'data', app.llm_routes_data());
  end if;

  if v_id is null then
    insert into llm_routes (tenant_id, overage_ack_period, created_by, updated_by)
    values (v_tenant, v_period, v_user, v_user)
    returning id into v_id;
  else
    update llm_routes set overage_ack_period = v_period, updated_by = v_user, updated_at = now() where id = v_id;
  end if;
  perform app.record_audit('llm_routes.overage_ack', 'llm_routes', v_id::text, 'C2',
    jsonb_build_object('period_start', to_char(v_period, 'YYYY-MM-DD'), 'tokens', v_tokens, 'limit', v_limit));
  return jsonb_build_object('changed', true, 'data', app.llm_routes_data());
end $$;
revoke all on function app.llm_overage_ack() from public;
grant execute on function app.llm_overage_ack() to kaname_app;

-- 預ける前の確かめ（確かめ先を返す。書かない）
create or replace function app.llm_key_check(p_provider text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  p llm_providers%rowtype;
begin
  perform app.llm_require_admin();
  select * into p from llm_providers where key = p_provider and enabled;
  if not found then
    return jsonb_build_object('error', 'unknown_provider');
  end if;
  return jsonb_build_object(
    'verify', jsonb_build_object('url', p.verify_url, 'header', p.verify_header,
                                 'prefix', p.verify_prefix, 'extra', p.verify_extra),
    'label', p.label);
end $$;
revoke all on function app.llm_key_check(text) from public;
grant execute on function app.llm_key_check(text) to kaname_app;

-- 確かめが通らなかった記録（キーの値は入れない）
create or replace function app.llm_key_verify_failed(p_provider text, p_result text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.llm_require_admin();
  if p_result is null or p_result not in ('rejected', 'unreachable') then
    raise exception '確かめの結果の形が決まりに合わない' using errcode = '22023';
  end if;
  perform app.record_audit('llm_key.verify_failed', 'llm_keys', null, 'C1',
    jsonb_build_object('provider', p_provider, 'result', p_result));
end $$;
revoke all on function app.llm_key_verify_failed(text, text) from public;
grant execute on function app.llm_key_verify_failed(text, text) to kaname_app;

-- 預ける（前の生きた行は失効させ、その金庫の参照を返す）
create or replace function app.llm_key_put(p_provider text, p_vault_ref text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid;
  v_old_id uuid;
  v_old_ref text;
  v_id uuid;
begin
  v_user := app.llm_require_admin();
  perform app.admin_lock();
  if not exists (select 1 from llm_providers where key = p_provider and enabled) then
    return jsonb_build_object('error', 'unknown_provider');
  end if;
  if p_vault_ref is null or p_vault_ref = '' then
    raise exception '金庫の参照が無い' using errcode = '22023';
  end if;

  select lk.id, lk.vault_ref into v_old_id, v_old_ref
    from llm_keys lk
   where lk.tenant_id = v_tenant and lk.provider_key = p_provider
     and lk.revoked_at is null and lk.deleted_at is null
   for update;
  if v_old_id is not null then
    update llm_keys set revoked_at = now() where id = v_old_id;
  end if;

  insert into llm_keys (tenant_id, provider_key, vault_ref, state, deposited_by)
  values (v_tenant, p_provider, p_vault_ref, 'valid', v_user)
  returning id into v_id;
  perform app.record_audit('llm_key.put', 'llm_keys', v_id::text, 'C8',
    jsonb_build_object('provider', p_provider, 'replaced', v_old_id is not null));
  return jsonb_build_object('data', app.llm_routes_data(), 'old_ref', v_old_ref);
end $$;
revoke all on function app.llm_key_put(text, text) from public;
grant execute on function app.llm_key_put(text, text) to kaname_app;

-- 失効させる
create or replace function app.llm_key_revoke(p_provider text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_id uuid;
  v_ref text;
begin
  perform app.llm_require_admin();
  perform app.admin_lock();
  if not exists (select 1 from llm_providers where key = p_provider) then
    return jsonb_build_object('error', 'unknown_provider');
  end if;

  select lk.id, lk.vault_ref into v_id, v_ref
    from llm_keys lk
   where lk.tenant_id = v_tenant and lk.provider_key = p_provider
     and lk.revoked_at is null and lk.deleted_at is null
   for update;
  if v_id is null then
    return jsonb_build_object('changed', false, 'data', app.llm_routes_data());
  end if;

  update llm_keys set revoked_at = now() where id = v_id;
  perform app.record_audit('llm_key.revoke', 'llm_keys', v_id::text, 'C8', jsonb_build_object('provider', p_provider));
  return jsonb_build_object('changed', true, 'data', app.llm_routes_data(), 'ref', v_ref);
end $$;
revoke all on function app.llm_key_revoke(text) from public;
grant execute on function app.llm_key_revoke(text) to kaname_app;

-- キーが無効の知らせを片づける
create or replace function app.llm_key_alert_ack(p_provider text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_id uuid;
  v_state text;
  v_ack timestamptz;
begin
  perform app.llm_require_admin();
  perform app.admin_lock();
  if not exists (select 1 from llm_providers where key = p_provider) then
    return jsonb_build_object('error', 'unknown_provider');
  end if;

  select lk.id, lk.state, lk.invalid_ack_at into v_id, v_state, v_ack
    from llm_keys lk
   where lk.tenant_id = v_tenant and lk.provider_key = p_provider
     and lk.revoked_at is null and lk.deleted_at is null
   for update;
  if v_id is null or v_state = 'valid' then
    return jsonb_build_object('error', 'not_invalid');
  end if;
  if v_ack is not null then
    return jsonb_build_object('changed', false, 'data', app.llm_routes_data());
  end if;

  update llm_keys set invalid_ack_at = now() where id = v_id;
  perform app.record_audit('llm_key.alert_ack', 'llm_keys', v_id::text, 'C2', jsonb_build_object('provider', p_provider));
  return jsonb_build_object('changed', true, 'data', app.llm_routes_data());
end $$;
revoke all on function app.llm_key_alert_ack(text) from public;
grant execute on function app.llm_key_alert_ack(text) to kaname_app;

-- 無効にする（提供者が実行のときに断った）。呼ぶのは実行の葉だけ：アプリの役にも渡さない（実行の葉が、呼ぶ役と一緒に grant を足す）
create or replace function app.llm_key_mark_invalid(p_tenant uuid, p_provider text) returns boolean
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update llm_keys
     set state = 'invalid', checked_at = now(), invalid_ack_at = null
   where tenant_id = p_tenant and provider_key = p_provider
     and revoked_at is null and deleted_at is null and state = 'valid';
  return found;
end $$;
revoke all on function app.llm_key_mark_invalid(uuid, text) from public;

-- 宛先の許し（関門 C1）：生きた提供者の確かめ先の host とちょうど同じ時だけ。会社の値は読まない
create or replace function app.llm_verify_host_ok(p_host text) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from llm_providers p
                  where p.enabled and split_part(substr(p.verify_url, 9), '/', 1) = p_host)
$$;
revoke all on function app.llm_verify_host_ok(text) from public;
grant execute on function app.llm_verify_host_ok(text) to kaname_app;

-- 管理者の束に新しい表 llm_keys を入れる（0080 の決まり）。無いと、管理者がキーの 3 口（権限の言葉 admin・対象 llm_keys）で 403 になる
select app.refresh_role_bundle_defaults();
do $$ declare r record; begin
  for r in select tenant_id, member_id from tenant_memberships where deleted_at is null loop
    perform app.apply_role_bundles(r.tenant_id, r.member_id);
  end loop;
end $$;

insert into app.schema_migrations (name) values ('20261228202400_llm_routes_settings.sql') on conflict do nothing;
