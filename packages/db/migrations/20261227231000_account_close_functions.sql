-- K-2027 退会する（/settings/close・行為 A42・関門 C2・C4・C8）。正は 2026-12-27 に通した下絵（D-200.6）。
--   ① 設定の表 app.account_close_settings（取り消せる日数・やり直すまでの分・1 回に消す会社の数。運営が決める値で、関数は数を字で持たない）
--   ② 列 account_events.grace_days（申し込んだ時の日数。設定を後から替えても、進んでいる手続きの消す日は変わらない）
--   ③ つなぎの失効の理由に workspace_closed
--   ④ 消すのを止める引き金 3 つ（仕組みの段・マイルストーン・優先度）は、消す仕事の取引の中（app.closing_tenant がその会社）だけ通す
--   ⑤ 関数 7 つ：account_close_setting・account_close_view・account_close_request・account_close_cancel（会社の文脈つき）
--                account_close_claim・account_close_refs・account_close_erase（消す仕事用・会社の文脈なし）
--   手続きの行は account_events（kind_id close・subject_type tenant・status_id pending → cancelled／erasing → erased）。
--   消す日 ＝ created_at + grace_days * interval '1 day'（下の関数は全部この式）。前からの 14 日の「消す手続き」（tenants.deletion_requested_at）は変えない

-- ---------------------------------------------------------------- ① 設定の表（会社をまたぐ運営の値。アプリの役は直に触れない）
create table if not exists app.account_close_settings (
  key text primary key,
  value integer not null check (value > 0),
  label text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
revoke all on table app.account_close_settings from public;
revoke all on table app.account_close_settings from kaname_app;
insert into app.account_close_settings (key, value, label) values
  ('grace_days', 30, '退会を取り消せる日数'),
  ('retry_minutes', 15, '消す仕事が止まった時に、やり直すまでの分'),
  ('batch_limit', 5, '消す仕事が 1 回に消す会社の数')
on conflict (key) do nothing;

-- 設定を読む。行が無ければ止める（黙って既定の数に倒さない）
create or replace function app.account_close_setting(p_key text) returns integer
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v integer;
begin
  select s.value into v from app.account_close_settings s where s.key = p_key;
  if v is null then
    raise exception '退会の設定の行が無い: %', p_key using errcode = 'P0002';
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- ② 手続きの行の日数
alter table account_events add column if not exists grace_days integer;
alter table account_events drop constraint if exists account_events_grace_days_ck;
alter table account_events add constraint account_events_grace_days_ck check (grace_days is null or grace_days > 0);

-- ---------------------------------------------------------------- ③ つなぎの失効の理由
alter table kaname_auth.oauth_grants drop constraint if exists oauth_grants_revoke_reason_check;
alter table kaname_auth.oauth_grants add constraint oauth_grants_revoke_reason_check
  check (revoke_reason in ('client_revoked', 'self_revoked', 'admin_revoked', 'code_reuse', 'refresh_reuse', 'member_left', 'workspace_closed'));

-- ---------------------------------------------------------------- ④ 消すのを止める引き金：退会の消す仕事の取引の中だけ通す
-- その取引で消している会社か（app.account_close_erase が取引の中だけ立てる印）
create or replace function app.account_closing(p_tenant uuid) returns boolean
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(current_setting('app.closing_tenant', true), '') = p_tenant::text
$$;

-- 引き金は書いた人の権限で動くので、中で呼ぶ app.account_closing（誰にも渡さない）を呼べるよう、下の 2 つと同じ security definer にする（K426-DB-005）
create or replace function app.ticket_stage_fixed() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.is_fixed and not app.account_closing(old.tenant_id) then raise exception '仕組みの段は消せない' using errcode = '22023'; end if;
    return old;
  end if;
  if old.is_fixed and (new.name is distinct from old.name or new.key is distinct from old.key or new.deleted_at is not null or not new.is_fixed) then
    raise exception '仕組みの段は変えられない' using errcode = '22023';
  end if;
  if not old.is_fixed and new.is_fixed then raise exception '仕組みの段は増やせない' using errcode = '22023'; end if;
  return new;
end $$;
revoke all on function app.ticket_stage_fixed() from public;

create or replace function app.ticket_milestone_no_delete() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if app.account_closing(old.tenant_id) then return old; end if;
  raise exception 'マイルストーンの行は消せない（消した印を付ける）' using errcode = '22023';
end
$$;
revoke all on function app.ticket_milestone_no_delete() from public;

create or replace function app.ticket_priority_no_delete() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op = 'DELETE' and app.account_closing(old.tenant_id) then return old; end if;
  if tg_op = 'DELETE' or new.key is distinct from old.key then
    raise exception '優先度の段の行は消せず key も変えられない（消した印を付ける）' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function app.ticket_priority_no_delete() from public;

-- ---------------------------------------------------------------- ⑤ 関数
-- 時刻の字（UTC・ミリ秒まで）
create or replace function app.account_close_ts(p_at timestamptz) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- 読む：今の手続き・会社の名前・今の設定の日数・前からの消す手続きが進んでいるか・残す決まり
create or replace function app.account_close_view() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_t tenants%rowtype;
  v_e account_events%rowtype;
  v_by jsonb;
  v_event jsonb;
  v_holds jsonb;
begin
  if v_tenant is null or v_me is null or not app.workspace_can('delete_workspace') then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  select * into v_t from tenants where id = v_tenant;
  if not found then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  select * into v_e from account_events e
   where e.tenant_id = v_tenant and e.kind_id = 'close' and e.status_id in ('pending', 'erasing') and e.deleted_at is null
   order by e.created_at desc, e.id desc limit 1;
  if found then
    select jsonb_build_object('id', m.id, 'name', m.display_name) into v_by
      from members m where m.id = v_e.requested_by and m.deleted_at is null;
    v_event := jsonb_build_object(
      'status_id', v_e.status_id,
      'created_at', app.account_close_ts(v_e.created_at),
      'grace_days', v_e.grace_days,
      'erase_at', app.account_close_ts(v_e.created_at + v_e.grace_days * interval '1 day'),
      'requested_by', v_by);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'record_type', h.record_type,
           'retain_until', to_char(h.retain_until, 'YYYY-MM-DD'),
           'legal_basis', h.legal_basis) order by h.record_type, h.id), '[]'::jsonb)
    into v_holds
    from retention_holds h
   where h.tenant_id = v_tenant and h.deleted_at is null and h.retain_until >= current_date;
  return jsonb_build_object(
    'ok', true,
    'now', app.account_close_ts(now()),
    'workspace', jsonb_build_object('id', v_t.id, 'name', v_t.name),
    'grace_days', app.account_close_setting('grace_days'),
    'event', v_event,
    'legacy_deletion', v_t.deletion_requested_at is not null,
    'holds', v_holds);
end $$;

-- 申し込む（1 取引）：手続きの行 → 全員のセッション・動いている PC の仕事・Claude などのつなぎを切る → 記録
create or replace function app.account_close_request(p_confirm text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_t tenants%rowtype;
  v_at timestamptz := now();
  v_days integer;
  v_name text;
  v_sessions integer := 0;
  v_jobs integer := 0;
  v_grants integer := 0;
  v_cut jsonb;
  r record;
begin
  if v_tenant is null or v_me is null then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  perform app.admin_lock();
  if not app.workspace_can('delete_workspace') then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  select * into v_t from tenants where id = v_tenant for update;
  if not found then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  -- 正確に比べる（is distinct from：照合の規則で全角半角・大小を寄せない）
  if p_confirm is null or p_confirm is distinct from v_t.name then
    return jsonb_build_object('ok', false, 'status', 409, 'code', 'E-WS-030');
  end if;
  if exists (select 1 from account_events e
              where e.tenant_id = v_tenant and e.kind_id = 'close' and e.status_id in ('pending', 'erasing') and e.deleted_at is null) then
    return jsonb_build_object('ok', false, 'status', 409, 'code', 'E-WS-040');
  end if;
  if v_t.deletion_requested_at is not null then
    return jsonb_build_object('ok', false, 'status', 409, 'code', 'E-WS-043');
  end if;

  v_days := app.account_close_setting('grace_days');
  insert into account_events (tenant_id, kind_id, subject_type, subject_id, requested_by, status_id, grace_days, created_at, created_by, updated_by)
  values (v_tenant, 'close', 'tenant', v_tenant, v_me, 'pending', v_days, v_at, v_me, v_me);

  for r in select m.id from members m where m.tenant_id = v_tenant loop
    v_sessions := v_sessions + app.revoke_all_sessions(r.id, 'tenant_closed');
  end loop;

  update bridge_jobs
     set state_id = 'cancelled',
         stopped_reason = 'ワークスペースが退会の手続きを始めたので、この仕事はやめました',
         finished_at = v_at,
         updated_by = v_me
   where tenant_id = v_tenant and state_id in ('queued', 'running', 'asking');
  get diagnostics v_jobs = row_count;

  for r in select g.id from kaname_auth.oauth_grants g where g.tenant_id = v_tenant and g.revoked_at is null loop
    if app.oauth_grant_close(r.id, 'workspace_closed') then v_grants := v_grants + 1; end if;
  end loop;

  v_cut := jsonb_build_object('sessions', v_sessions, 'pc_jobs', v_jobs, 'ai_connections', v_grants);
  perform app.record_audit('workspace.closure_requested', 'workspace', v_tenant::text, 'C2',
    jsonb_build_object('requested_at', app.account_close_ts(v_at),
                       'erase_at', app.account_close_ts(v_at + v_days * interval '1 day'),
                       'cut', v_cut));
  select m.display_name into v_name from members m where m.id = v_me;
  return jsonb_build_object(
    'ok', true,
    'now', app.account_close_ts(v_at),
    'requested_at', app.account_close_ts(v_at),
    'erase_at', app.account_close_ts(v_at + v_days * interval '1 day'),
    'grace_days', v_days,
    'requested_by', jsonb_build_object('id', v_me, 'name', v_name),
    'cut', v_cut);
end $$;

-- 取り消す（1 取引）。切ったセッション・つなぎ・PC の仕事は戻さない
create or replace function app.account_close_cancel() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_e account_events%rowtype;
  v_at timestamptz := now();
begin
  if v_tenant is null or v_me is null then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  perform app.admin_lock();
  if not app.workspace_can('delete_workspace') then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  select * into v_e from account_events e
   where e.tenant_id = v_tenant and e.kind_id = 'close' and e.status_id in ('pending', 'erasing') and e.deleted_at is null
   order by e.created_at desc, e.id desc limit 1
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'status', 409, 'code', 'E-WS-042');
  end if;
  if v_e.status_id = 'erasing' or v_at > v_e.created_at + v_e.grace_days * interval '1 day' then
    return jsonb_build_object('ok', false, 'status', 409, 'code', 'E-WS-041');
  end if;

  update account_events set status_id = 'cancelled', resolved_at = v_at, updated_by = v_me where id = v_e.id;
  perform app.record_audit('workspace.closure_cancelled', 'workspace', v_tenant::text, 'C2',
    jsonb_build_object('requested_at', app.account_close_ts(v_e.created_at),
                       'days', floor(extract(epoch from (v_at - v_e.created_at)) / 86400)::int));
  return jsonb_build_object('ok', true, 'grace_days', app.account_close_setting('grace_days'));
end $$;

-- 消す仕事：取りかかる。消す日を過ぎた pending と、止まったまま retry_minutes の分がたった erasing を古い順に取り、erasing にして返す
create or replace function app.account_close_claim(p_limit int default null)
returns table (event_id uuid, tenant_id uuid, requested_by uuid)
language sql volatile security definer set search_path = public, app, pg_temp as $$
  with due as (
    select e.id
      from account_events e
     where e.kind_id = 'close' and e.deleted_at is null
       and ((e.status_id = 'pending' and e.created_at + e.grace_days * interval '1 day' <= now())
         or (e.status_id = 'erasing' and e.updated_at < now() - app.account_close_setting('retry_minutes') * interval '1 minute'))
     order by e.created_at, e.id
     limit coalesce(p_limit, app.account_close_setting('batch_limit'))
     for update skip locked
  ), taken as (
    update account_events e
       set status_id = 'erasing', updated_at = now()
      from due
     where e.id = due.id
    returning e.id, e.tenant_id, e.requested_by, e.created_at
  )
  select t.id, t.tenant_id, t.requested_by from taken t order by t.created_at, t.id
$$;

-- 会社の境（tenant_id）を持つ public の表
create or replace function app.account_close_tables() returns text[]
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}'::text[])
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
   where c.relkind in ('r', 'p') and not c.relispartition
$$;

-- 残す決まり（消していない・期限が今日以降）で残す表の名前
create or replace function app.account_close_held(p_tenant uuid) returns text[]
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(array_agg(distinct h.record_type order by h.record_type), '{}'::text[])
    from retention_holds h
   where h.tenant_id = p_tenant and h.deleted_at is null and h.retain_until >= current_date
     and h.record_type = any (app.account_close_tables())
$$;

-- 残す表：決めた 11 の表・請求の 3 つの表を外部キーで指す表・残す決まりの表
create or replace function app.account_close_kept(p_tenant uuid) returns text[]
language sql stable security definer set search_path = public, app, pg_temp as $$
  select array(
    select unnest(array['tenants', 'account_events', 'account_event_items', 'erasure_certificates', 'retention_holds',
                        'audit_events', 'security_events', 'ops_audit_events', 'subscriptions', 'invoices', 'payments'])
    union
    select c.relname::text
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
     where k.contype = 'f'
       and k.confrelid in ('public.subscriptions'::regclass, 'public.invoices'::regclass, 'public.payments'::regclass)
    union
    select unnest(app.account_close_held(p_tenant))
  )
$$;

-- 消す仕事：消す表が持つ、置き場の実体（storage_ref・file_ref）と預かり先の秘密（vault_ref）の参照
create or replace function app.account_close_refs(p_event uuid) returns table (kind text, ref text)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid;
  v_keep text[];
  r record;
begin
  select e.tenant_id into v_tenant from account_events e
   where e.id = p_event and e.kind_id = 'close' and e.status_id = 'erasing';
  if v_tenant is null then return; end if;
  v_keep := app.account_close_kept(v_tenant);
  for r in
    select c.relname::text as tbl, a.attname::text as col
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = c.oid and not a.attisdropped and a.attname in ('storage_ref', 'file_ref', 'vault_ref')
     where c.relname = any (app.account_close_tables()) and c.relname <> all (v_keep)
     order by 1, 2
  loop
    return query execute format(
      'select %L::text, t.%I::text from public.%I t where t.tenant_id = $1 and t.%I is not null and t.%I::text <> '''' order by 2',
      case when r.col = 'vault_ref' then 'secret' else 'object' end, r.col, r.tbl, r.col, r.col)
    using v_tenant;
  end loop;
end $$;

-- 消す仕事：DB の 1 取引。残す表のほかの、その会社の行を消し、会社の行を止め、消した証明と記録を書く
create or replace function app.account_close_erase(p_event uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_e account_events%rowtype;
  v_tenant uuid;
  v_all text[];
  v_keep text[];
  v_held text[];
  v_sql text[] := '{}';
  v_tbl text[] := '{}';
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
  v_pass_rows bigint;
  v_blocked text[];
  v_broke boolean := false;
  v_pass integer := 0;
  v_rows bigint := 0;
  v_tables integer := 0;
  v_hash text;
  v_at timestamptz := now();
  r record;
  i integer;
begin
  select * into v_e from account_events e where e.id = p_event and e.kind_id = 'close' for update;
  if not found or v_e.status_id <> 'erasing' then
    return jsonb_build_object('ok', false);
  end if;
  v_tenant := v_e.tenant_id;
  -- この取引の中だけ、消すのを止める引き金（仕組みの段・マイルストーン・優先度）を通す
  perform set_config('app.closing_tenant', v_tenant::text, true);
  v_all := app.account_close_tables();
  v_keep := app.account_close_kept(v_tenant);
  v_held := app.account_close_held(v_tenant);

  -- ① 残す表が消す表を指す外部キーの列を、その会社の行で null にする（追記専用の 3 つの表は消す表を指さない）
  for r in
    select kc.relname::text as tbl, ka.attname::text as col, fc.relname::text as ftbl, fa.attname::text as fcol
      from pg_constraint k
      join pg_class kc on kc.oid = k.conrelid
      join pg_namespace kn on kn.oid = kc.relnamespace and kn.nspname = 'public'
      join pg_class fc on fc.oid = k.confrelid
      join pg_namespace fn on fn.oid = fc.relnamespace and fn.nspname = 'public'
      join pg_attribute ka on ka.attrelid = k.conrelid and ka.attnum = k.conkey[1]
      join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = k.confkey[1]
     where k.contype = 'f' and array_length(k.conkey, 1) = 1
       and kc.relname = any (v_keep) and (kc.relname = 'tenants' or kc.relname = any (v_all))
       and fc.relname = any (v_all) and fc.relname <> all (v_keep)
     order by 1, 2
  loop
    if r.tbl = 'tenants' then
      execute format('update public.tenants k set %I = null where k.id = $1 and k.%I is not null', r.col, r.col) using v_tenant;
    else
      execute format(
        'update public.%I k set %I = null where k.tenant_id = $1 and k.%I in (select f.%I from public.%I f where f.tenant_id = $1)',
        r.tbl, r.col, r.col, r.fcol, r.ftbl)
      using v_tenant;
    end if;
  end loop;

  -- ② 消す文の並び：tenant_id を持たない子の表（親への外部キーで結ぶ）→ tenant_id を持つ表
  for r in
    select kc.relname::text as tbl, ka.attname::text as col, fc.relname::text as ftbl, fa.attname::text as fcol
      from pg_constraint k
      join pg_class kc on kc.oid = k.conrelid
      join pg_namespace kn on kn.oid = kc.relnamespace and kn.nspname = 'public'
      join pg_class fc on fc.oid = k.confrelid
      join pg_namespace fn on fn.oid = fc.relnamespace and fn.nspname = 'public'
      join pg_attribute ka on ka.attrelid = k.conrelid and ka.attnum = k.conkey[1]
      join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = k.confkey[1]
     where k.contype = 'f' and array_length(k.conkey, 1) = 1
       and kc.relkind in ('r', 'p')
       and kc.relname <> all (v_all) and kc.relname <> all (v_keep)
       and fc.relname = any (v_all) and fc.relname <> all (v_keep)
     order by 1, 2
  loop
    v_sql := v_sql || format(
      'delete from public.%I c where c.%I in (select f.%I from public.%I f where f.tenant_id = $1)',
      r.tbl, r.col, r.fcol, r.ftbl);
    v_tbl := v_tbl || r.tbl;
  end loop;
  for r in select x.t as tbl from unnest(v_all) as x(t) where x.t <> all (v_keep) order by 1 loop
    v_sql := v_sql || format('delete from public.%I where tenant_id = $1', r.tbl);
    v_tbl := v_tbl || r.tbl;
  end loop;

  -- ③ 外部キーで止まる表は後の回に回す。引き金が行を足し直す表（束の権限）もあるので、どの文も 0 行で止まらなくなるまで繰り返す
  loop
    v_pass := v_pass + 1;
    v_pass_rows := 0;
    v_blocked := '{}';
    for i in 1 .. coalesce(array_length(v_sql, 1), 0) loop
      begin
        execute v_sql[i] using v_tenant;
        get diagnostics v_n = row_count;
        if v_n > 0 then
          v_pass_rows := v_pass_rows + v_n;
          v_counts := jsonb_set(v_counts, array[v_tbl[i]], to_jsonb(coalesce((v_counts ->> v_tbl[i])::bigint, 0) + v_n));
        end if;
      exception when foreign_key_violation then
        v_blocked := v_blocked || v_tbl[i];
      end;
    end loop;
    exit when v_pass_rows = 0 and coalesce(array_length(v_blocked, 1), 0) = 0;
    if v_pass_rows = 0 then
      -- 1 回りで 1 つも進まない：止まった表どうしの、null にできる外部キーを 1 回だけ切ってやり直す。それでも進まなければ止める
      if v_broke then
        raise exception '退会の消去が進まない（外部キーで止まった表: %）', array_to_string(v_blocked, ', ') using errcode = '23503';
      end if;
      for r in
        select kc.relname::text as tbl, ka.attname::text as col
          from pg_constraint k
          join pg_class kc on kc.oid = k.conrelid
          join pg_namespace kn on kn.oid = kc.relnamespace and kn.nspname = 'public'
          join pg_class fc on fc.oid = k.confrelid
          join pg_attribute ka on ka.attrelid = k.conrelid and ka.attnum = k.conkey[1]
         where k.contype = 'f' and array_length(k.conkey, 1) = 1 and not ka.attnotnull
           and kc.relname = any (v_all) and kc.relname <> all (v_keep)
           and fc.relname = any (v_blocked)
         order by 1, 2
      loop
        execute format('update public.%I set %I = null where tenant_id = $1 and %I is not null', r.tbl, r.col, r.col) using v_tenant;
      end loop;
      v_broke := true;
    end if;
    if v_pass > 200 then
      raise exception '退会の消去が終わらない（200 回り）' using errcode = '54000';
    end if;
  end loop;

  -- ④ Claude などのつなぎ（kaname_auth）
  delete from kaname_auth.oauth_tokens k using kaname_auth.oauth_grants g where k.grant_id = g.id and g.tenant_id = v_tenant;
  get diagnostics v_n = row_count;
  if v_n > 0 then v_counts := jsonb_set(v_counts, array['kaname_auth.oauth_tokens'], to_jsonb(v_n)); end if;
  delete from kaname_auth.oauth_grants g where g.tenant_id = v_tenant;
  get diagnostics v_n = row_count;
  if v_n > 0 then v_counts := jsonb_set(v_counts, array['kaname_auth.oauth_grants'], to_jsonb(v_n)); end if;

  -- ⑤ 会社の行は残す（名前を替えて止める）
  update tenants set name = '退会したワークスペース', stopped_at = v_at where id = v_tenant;

  -- ⑥ 消した証明：「表の名前:消した行の数」を表の名前の昇順に改行でつないだ字のハッシュ
  select coalesce(sum(x.value::bigint), 0), count(*),
         encode(sha256(convert_to(coalesce(string_agg(x.key || ':' || x.value, E'\n' order by x.key), ''), 'UTF8')), 'hex')
    into v_rows, v_tables, v_hash
    from jsonb_each_text(v_counts) x;
  insert into erasure_certificates (tenant_id, issued_at, content_hash, sent_to, storage_ref)
  values (v_tenant, v_at, v_hash, null, null);

  update account_events set status_id = 'erased', resolved_at = v_at where id = v_e.id;

  -- ⑦ 記録（消した後は人が居ないので actor は無い・会社の名前や人の名前は入れない）
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload)
  values (v_tenant, null, 'system', 'workspace.closure_erased', 'workspace', v_tenant::text, 'C2',
          jsonb_build_object('rows', v_rows, 'tables', v_tables, 'held', to_jsonb(v_held), 'content_hash', v_hash));

  return jsonb_build_object('ok', true, 'rows', v_rows, 'tables', v_tables);
end $$;

revoke all on function app.account_close_setting(text) from public;
revoke all on function app.account_close_view() from public;
revoke all on function app.account_close_request(text) from public;
revoke all on function app.account_close_cancel() from public;
revoke all on function app.account_close_claim(int) from public;
revoke all on function app.account_close_tables() from public;
revoke all on function app.account_close_held(uuid) from public;
revoke all on function app.account_close_kept(uuid) from public;
revoke all on function app.account_close_refs(uuid) from public;
revoke all on function app.account_close_erase(uuid) from public;
grant execute on function app.account_close_setting(text) to kaname_app;
grant execute on function app.account_close_view() to kaname_app;
grant execute on function app.account_close_request(text) to kaname_app;
grant execute on function app.account_close_cancel() to kaname_app;
grant execute on function app.account_close_claim(int) to kaname_app;
grant execute on function app.account_close_refs(uuid) to kaname_app;
grant execute on function app.account_close_erase(uuid) to kaname_app;

insert into app.schema_migrations (name) values ('20261227231000_account_close_functions.sql') on conflict do nothing;
