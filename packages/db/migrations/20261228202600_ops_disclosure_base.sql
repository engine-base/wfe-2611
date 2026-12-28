-- 20261228202600 運営：開示資料の版を読む・出す・前の版に戻す・サブプロセッサを足す（K-2026・関門 C2・D-085・D-200.5・D-156.3）
--   表：disclosure_versions に列 summary・content・released_at・reverted_from、subprocessors に列 name_key、新しい表 disclosure_settings（何日前に知らせるか）
--   ① app.subprocessor_name_key(名前)：同じ名前かを比べる鍵（前後の空白を落とし NFKC・小文字）
--   ② app.disclosure_content(設計の中身)：設計の節＋サブプロセッサの節
--   ③ app.disclosure_summary(前, 次)：何が変わったかの字
--   ④ app.ops_disclosure(設計の中身)：読む（下書きの行は DB に無く、今の中身が公開中と違う時だけ先頭に足す）
--   ⑤ app.ops_disclosure_publish(設計の中身, 見ていたハッシュ)：新しい版を出し、全社向けのお知らせを同じ取引で出す
--   ⑥ app.ops_disclosure_revert(設計の中身, 版)：前の版の中身の新しい版を出す
--   ⑦ app.ops_subprocessor_add(設計の中身, 体)：サブプロセッサを足す・まだ知らせていない同じ名前は入れ直す
--   ⑧ app.ops_audit_action_label：開示資料の 3 つの字を足す（ほかの字は 20261228120000_ops_llm_limits.sql のまま）
--   どの関数も search_path に pg_temp・public から外す。口が呼ぶ ④〜⑦ だけアプリの接続（kaname_app）に渡す。もう 1 度当てても壊れない

-- 口が無かったので 0 行の前提。列を足す前に行が在れば黙って直さずに止める（列を足した後の当て直しでは見ない）
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'disclosure_versions' and column_name = 'content')
     and (exists (select 1 from disclosure_versions) or exists (select 1 from subprocessors)) then
    raise exception 'disclosure_versions か subprocessors に行が在る。中身を確かめてから当てる';
  end if;
end $$;

alter table disclosure_versions add column if not exists summary text;
alter table disclosure_versions add column if not exists content jsonb;
alter table disclosure_versions add column if not exists released_at timestamptz;
alter table disclosure_versions add column if not exists reverted_from int;
create unique index if not exists disclosure_versions_tenant_version_uq
  on disclosure_versions (tenant_id, version) where deleted_at is null;

alter table subprocessors add column if not exists name_key text;
create unique index if not exists subprocessors_tenant_name_key_uq
  on subprocessors (tenant_id, name_key) where deleted_at is null;

create table if not exists disclosure_settings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  notice_days int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  constraint disclosure_settings_tenant_uq unique (tenant_id),
  constraint disclosure_settings_notice_days_check check (notice_days between 1 and 365)
);
drop trigger if exists disclosure_settings_updated_at on disclosure_settings;
create trigger disclosure_settings_updated_at before update on disclosure_settings
  for each row execute function app.set_updated_at();
insert into target_kinds (key, label) values ('disclosure_settings', 'disclosure_settings') on conflict do nothing;
grant select, insert, update, delete on disclosure_settings to kaname_app;
insert into disclosure_settings (tenant_id, notice_days) values (app.ops_tenant_id(), 30) on conflict (tenant_id) do nothing;

-- ① 名前の鍵
create or replace function app.subprocessor_name_key(p text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select lower(normalize(btrim(coalesce(p, ''), E' \t\r\n　'), NFKC))
$$;
revoke all on function app.subprocessor_name_key(text) from public;

-- ② 中身：設計の節の後ろに、サブプロセッサの節（足した順）を足す
create or replace function app.disclosure_content(p_static jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_items jsonb;
begin
  if jsonb_typeof(p_static->'sections') is distinct from 'array' then
    raise exception '設計の中身の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('key', s.name_key, 'label', s.name) order by s.created_at, s.id), '[]'::jsonb)
    into v_items
    from subprocessors s
   where s.tenant_id = app.ops_tenant_id() and s.deleted_at is null;
  return jsonb_build_object('sections',
    (p_static->'sections') || jsonb_build_array(
      jsonb_build_object('key', 'subprocessors', 'title', 'サブプロセッサ', 'items', v_items)));
end $$;
revoke all on function app.disclosure_content(jsonb) from public;

-- ③ 何が変わったか：次の節の順に 追加・直した・外した。前に在って次に無い節は最後。句が無ければ「書き方を直した」
create or replace function app.disclosure_summary(p_prev jsonb, p_next jsonb) returns text
language plpgsql immutable set search_path = public, app, pg_temp as $$
declare
  v_parts text[] := '{}';
  v_sec jsonb;
  v_old jsonb;
  v_title text;
  v_n integer;
  v_label text;
begin
  if p_prev is null then
    return '設計から作った最初の版';
  end if;
  for v_sec in select x.value from jsonb_array_elements(p_next->'sections') with ordinality x(value, ord) order by x.ord loop
    v_title := v_sec->>'title';
    select o.value into v_old from jsonb_array_elements(p_prev->'sections') o(value)
     where o.value->>'key' = v_sec->>'key' limit 1;
    if not found then
      v_old := jsonb_build_object('items', '[]'::jsonb);
    end if;

    select count(*), min(n.value->>'label') into v_n, v_label
      from jsonb_array_elements(v_sec->'items') n(value)
     where not exists (select 1 from jsonb_array_elements(v_old->'items') p(value) where p.value->>'key' = n.value->>'key');
    if v_n = 1 and char_length(v_label) <= 30 then
      v_parts := v_parts || (v_title || 'に ' || v_label || ' を追加');
    elsif v_n >= 1 then
      v_parts := v_parts || (v_title || 'に ' || v_n || ' 件を追加');
    end if;

    select count(*) into v_n
      from jsonb_array_elements(v_sec->'items') n(value)
      join jsonb_array_elements(v_old->'items') p(value) on p.value->>'key' = n.value->>'key'
     where p.value->>'label' is distinct from n.value->>'label';
    if v_n >= 1 then
      v_parts := v_parts || (v_title || 'の ' || v_n || ' 件を直した');
    end if;

    select count(*), min(p.value->>'label') into v_n, v_label
      from jsonb_array_elements(v_old->'items') p(value)
     where not exists (select 1 from jsonb_array_elements(v_sec->'items') n(value) where n.value->>'key' = p.value->>'key');
    if v_n = 1 and char_length(v_label) <= 30 then
      v_parts := v_parts || (v_title || 'から ' || v_label || ' を外した');
    elsif v_n >= 1 then
      v_parts := v_parts || (v_title || 'から ' || v_n || ' 件を外した');
    end if;
  end loop;

  for v_title in
    select o.value->>'title' from jsonb_array_elements(p_prev->'sections') with ordinality o(value, ord)
     where not exists (select 1 from jsonb_array_elements(p_next->'sections') n(value) where n.value->>'key' = o.value->>'key')
     order by o.ord
  loop
    v_parts := v_parts || (v_title || 'を外した');
  end loop;

  if cardinality(v_parts) = 0 then
    return '書き方を直した';
  end if;
  return array_to_string(v_parts, '・');
end $$;
revoke all on function app.disclosure_summary(jsonb, jsonb) from public;

-- 下書きの行の「生成」の時刻：設計のファイルの時刻と、まだ知らせていないサブプロセッサの行の新しい方
create or replace function app.disclosure_draft_at(p_static jsonb) returns timestamptz
language sql stable security definer set search_path = public, app, pg_temp as $$
  select greatest((p_static->>'generated_at')::timestamptz,
                  (select max(s.updated_at) from subprocessors s
                    where s.tenant_id = app.ops_tenant_id() and s.deleted_at is null and s.announced_at is null))
$$;
revoke all on function app.disclosure_draft_at(jsonb) from public;

-- ④ 読む
create or replace function app.ops_disclosure(p_static jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_om uuid;
  v_ops uuid := app.ops_tenant_id();
  v_content jsonb;
  v_hash text;
  v_live disclosure_versions%rowtype;
  v_has boolean;
  v_diff boolean;
  v_days integer;
  v_versions jsonb;
  v_subs jsonb;
begin
  v_om := app.ops_require('any');
  select s.notice_days into v_days from disclosure_settings s where s.tenant_id = v_ops and s.deleted_at is null;
  if v_days is null then
    raise exception '何日前に知らせるかの行が無い' using errcode = 'data_exception';
  end if;
  v_content := app.disclosure_content(p_static);
  v_hash := encode(sha256(convert_to(v_content::text, 'UTF8')), 'hex');
  select * into v_live from disclosure_versions d
   where d.tenant_id = v_ops and d.deleted_at is null order by d.version desc limit 1;
  v_has := found;
  v_diff := (not v_has) or v_live.content_hash is distinct from v_hash;

  select coalesce(jsonb_agg(x.j order by x.version desc), '[]'::jsonb) into v_versions
    from (select d.version,
                 jsonb_build_object(
                   'id', d.id,
                   'version', d.version,
                   'state', case when d.version = v_live.version then 'live' else 'old' end,
                   'summary', coalesce(d.summary, ''),
                   'content_hash', d.content_hash,
                   'generated_at', to_char(d.generated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                   'released_at', to_char(d.released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                   'noticed_at', to_char(n.publish_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                   'released_by_name', m.display_name,
                   'reverted_from', d.reverted_from) as j
            from disclosure_versions d
            left join notices n on n.id = d.notice_id
            left join members m on m.id = d.released_by
           where d.tenant_id = v_ops and d.deleted_at is null) x;
  if v_diff then
    v_versions := jsonb_build_array(jsonb_build_object(
      'id', null,
      'version', coalesce(v_live.version, 0) + 1,
      'state', 'draft',
      'summary', app.disclosure_summary(case when v_has then v_live.content end, v_content),
      'content_hash', v_hash,
      'generated_at', to_char(app.disclosure_draft_at(p_static) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'released_at', null,
      'noticed_at', null,
      'released_by_name', null,
      'reverted_from', null)) || v_versions;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'name', s.name,
           'purpose', s.purpose,
           'region', s.region,
           'data_kinds', to_jsonb(coalesce(s.data_kinds, '{}'::text[])),
           'effective_from', s.effective_from,
           'announced_at', to_char(s.announced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by s.created_at, s.id), '[]'::jsonb)
    into v_subs
    from subprocessors s
   where s.tenant_id = v_ops and s.deleted_at is null;

  return jsonb_build_object(
    'versions', v_versions,
    'has_diff', v_diff,
    'can_edit', exists (select 1 from ops_members o where o.id = v_om and 'notice' = any(o.caps)),
    'subprocessors', v_subs,
    'notice_days', v_days,
    'today', to_char((now() at time zone 'Asia/Tokyo')::date, 'YYYY-MM-DD'));
end $$;
revoke all on function app.ops_disclosure(jsonb) from public;
grant execute on function app.ops_disclosure(jsonb) to kaname_app;

-- 版を出した時の全社向けのお知らせ（種類 release・お知らせの一覧だけ）。行は下書きを作る 1 か所（app.ops_notice_create）で作り、同じ取引で出す
create or replace function app.disclosure_notice(p_title text, p_body text) returns uuid
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_made jsonb;
  v_id uuid;
begin
  v_made := app.ops_notice_create(jsonb_build_object(
    'kind', 'release', 'title', p_title, 'body', p_body,
    'audience_mode', 'all', 'placements', jsonb_build_array('list')));
  v_id := (v_made->'data'->>'id')::uuid;
  if v_id is null then
    raise exception 'お知らせを作れなかった' using errcode = 'data_exception';
  end if;
  update notices
     set state = 'published', publish_at = now(), published_by = app.user_id(), updated_by = app.user_id()
   where id = v_id;
  return v_id;
end $$;
revoke all on function app.disclosure_notice(text, text) from public;

-- ⑤ 出す：差分が無い → 見ていた間に変わった → 知らせる日数が足りない行、の順に断る
create or replace function app.ops_disclosure_publish(p_static jsonb, p_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_content jsonb;
  v_hash text;
  v_live disclosure_versions%rowtype;
  v_has boolean;
  v_days integer;
  v_names text[];
  v_version integer;
  v_summary text;
  v_notice uuid;
  v_id uuid;
begin
  perform app.ops_require('notice');
  perform pg_advisory_xact_lock(hashtext('ops_disclosure'));
  v_content := app.disclosure_content(p_static);
  v_hash := encode(sha256(convert_to(v_content::text, 'UTF8')), 'hex');
  select * into v_live from disclosure_versions d
   where d.tenant_id = v_ops and d.deleted_at is null order by d.version desc limit 1;
  v_has := found;
  if v_has and v_live.content_hash = v_hash then
    return jsonb_build_object('error', 'same_as_live');
  end if;
  if p_hash is distinct from v_hash then
    return jsonb_build_object('error', 'changed');
  end if;
  if v_has then
    select s.notice_days into v_days from disclosure_settings s where s.tenant_id = v_ops and s.deleted_at is null;
    if v_days is null then
      raise exception '何日前に知らせるかの行が無い' using errcode = 'data_exception';
    end if;
    select coalesce(array_agg(s.name order by s.created_at, s.id), '{}') into v_names
      from subprocessors s
     where s.tenant_id = v_ops and s.deleted_at is null and s.announced_at is null
       and s.effective_from::date < (now() at time zone 'Asia/Tokyo')::date + v_days;
    if cardinality(v_names) > 0 then
      return jsonb_build_object('error', 'notice_too_short', 'names', to_jsonb(v_names));
    end if;
  end if;

  v_version := coalesce(v_live.version, 0) + 1;
  v_summary := app.disclosure_summary(case when v_has then v_live.content end, v_content);
  v_notice := app.disclosure_notice('開示資料を第 ' || v_version || ' 版に更新しました', v_summary);
  insert into disclosure_versions (tenant_id, version, summary, content, content_hash, generated_at, released_at,
                                   released_by, notice_id, created_by, updated_by)
  values (v_ops, v_version, v_summary, v_content, v_hash, app.disclosure_draft_at(p_static), now(),
          app.user_id(), v_notice, app.user_id(), app.user_id())
  returning id into v_id;
  update subprocessors set announced_at = now(), updated_by = app.user_id()
   where tenant_id = v_ops and deleted_at is null and announced_at is null;
  perform app.record_ops_audit(v_ops, 'disclosure.publish', 'disclosure_versions', v_id::text, null,
                               jsonb_build_object('version', v_version, 'notice_id', v_notice, 'content_hash', v_hash));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_disclosure_publish(jsonb, text) from public;
grant execute on function app.ops_disclosure_publish(jsonb, text) to kaname_app;

-- ⑥ 前の版に戻す：無い → 公開中 → 同じ中身、の順に断る。サブプロセッサの行は変えない
create or replace function app.ops_disclosure_revert(p_static jsonb, p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_to disclosure_versions%rowtype;
  v_live disclosure_versions%rowtype;
  v_version integer;
  v_notice uuid;
  v_id uuid;
begin
  perform app.ops_require('notice');
  perform pg_advisory_xact_lock(hashtext('ops_disclosure'));
  select * into v_to from disclosure_versions d
   where d.id = p_id and d.tenant_id = v_ops and d.deleted_at is null;
  if not found then
    raise exception 'その版が無い' using errcode = 'no_data_found';
  end if;
  select * into v_live from disclosure_versions d
   where d.tenant_id = v_ops and d.deleted_at is null order by d.version desc limit 1;
  if v_to.id = v_live.id then
    return jsonb_build_object('error', 'is_live');
  end if;
  if v_to.content_hash = v_live.content_hash then
    return jsonb_build_object('error', 'same_as_live');
  end if;

  v_version := v_live.version + 1;
  v_notice := app.disclosure_notice('開示資料を第 ' || v_version || ' 版に更新しました',
                                    '第 ' || v_to.version || ' 版の中身に戻しました');
  insert into disclosure_versions (tenant_id, version, summary, content, content_hash, generated_at, released_at,
                                   released_by, notice_id, reverted_from, created_by, updated_by)
  values (v_ops, v_version, '第 ' || v_to.version || ' 版の中身に戻した', v_to.content, v_to.content_hash, now(), now(),
          app.user_id(), v_notice, v_to.version, app.user_id(), app.user_id())
  returning id into v_id;
  perform app.record_ops_audit(v_ops, 'disclosure.revert', 'disclosure_versions', v_id::text, null,
                               jsonb_build_object('version', v_version, 'reverted_from', v_to.version, 'notice_id', v_notice));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_disclosure_revert(jsonb, uuid) from public;
grant execute on function app.ops_disclosure_revert(jsonb, uuid) to kaname_app;

-- ⑦ サブプロセッサを足す：無い日（22007・22008 はそのまま投げる）→ もう知らせた同じ名前 → 日数、の順に断る。お知らせは出さない
create or replace function app.ops_subprocessor_add(p_static jsonb, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_date date;
  v_name text;
  v_key text;
  v_kinds text[];
  v_row subprocessors%rowtype;
  v_has boolean;
  v_days integer;
  v_id uuid;
begin
  perform app.ops_require('notice');
  perform pg_advisory_xact_lock(hashtext('ops_disclosure'));
  v_date := (p->>'effective_from')::date;
  v_name := btrim(coalesce(p->>'name', ''), E' \t\r\n　');
  v_key := app.subprocessor_name_key(v_name);
  if v_date is null or v_key = '' or jsonb_typeof(p->'data_kinds') is distinct from 'array' then
    raise exception '足す行の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  v_kinds := array(select jsonb_array_elements_text(p->'data_kinds'));

  select * into v_row from subprocessors s
   where s.tenant_id = v_ops and s.name_key = v_key and s.deleted_at is null
     for update;
  v_has := found;
  if v_has and v_row.announced_at is not null then
    return jsonb_build_object('error', 'duplicate');
  end if;
  if exists (select 1 from disclosure_versions d where d.tenant_id = v_ops and d.deleted_at is null) then
    select s.notice_days into v_days from disclosure_settings s where s.tenant_id = v_ops and s.deleted_at is null;
    if v_days is null then
      raise exception '何日前に知らせるかの行が無い' using errcode = 'data_exception';
    end if;
    if v_date < (now() at time zone 'Asia/Tokyo')::date + v_days then
      return jsonb_build_object('error', 'notice_too_short');
    end if;
  end if;

  if v_has then
    update subprocessors
       set name = v_name, purpose = p->>'purpose', region = p->>'region', data_kinds = v_kinds,
           effective_from = to_char(v_date, 'YYYY-MM-DD'), updated_by = app.user_id()
     where id = v_row.id;
    v_id := v_row.id;
  else
    insert into subprocessors (tenant_id, name, name_key, purpose, region, data_kinds, effective_from, created_by, updated_by)
    values (v_ops, v_name, v_key, p->>'purpose', p->>'region', v_kinds, to_char(v_date, 'YYYY-MM-DD'),
            app.user_id(), app.user_id())
    returning id into v_id;
  end if;
  perform app.record_ops_audit(v_ops, 'subprocessor.add', 'subprocessors', v_id::text, null,
                               jsonb_build_object('name', v_name, 'effective_from', to_char(v_date, 'YYYY-MM-DD')));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_subprocessor_add(jsonb, jsonb) from public;
grant execute on function app.ops_subprocessor_add(jsonb, jsonb) to kaname_app;

-- ⑧ 運営の記録の字（開示資料の 3 つを足す。ほかは 20261228120000_ops_llm_limits.sql と同じ）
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
    when 'disclosure.publish' then '開示資料の版を出した'
    when 'disclosure.revert' then '開示資料を前の版に戻した'
    when 'subprocessor.add' then 'サブプロセッサを足した'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;

insert into app.schema_migrations (name) values ('20261228202600_ops_disclosure_base.sql') on conflict do nothing;
