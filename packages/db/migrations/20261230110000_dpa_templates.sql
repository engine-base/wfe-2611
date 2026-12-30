-- 20261230110000 運営の開示資料：DPA の雛形（PDF）を置く・差し替える・会社の側で開く（K-2063・関門 C2・C4・D-085・D-217）
--   表：dpa_templates（置いた雛形。差し替えは新しい版で、前の行も物も消さない）・dpa_uploads（上げ途中の 1 回だけの印。sha256 だけを持つ）・
--       disclosure_settings に列 dpa_max_bytes（受ける大きさの上限・最初 20MB）
--   ① app.disclosure_content・app.disclosure_draft_at：雛形が在る時だけ、節「DPA の雛形」とその時刻を足す
--   ② app.ops_disclosure：dpa・dpa_max_bytes を足す　③ 出す：今の雛形の参照を版が持つ　④ 戻す：戻す先の版の参照を引き継ぐ
--   ⑤ app.ops_dpa_upload_start・app.ops_dpa_upload_peek・app.ops_dpa_template_place・app.ops_dpa_file：運営の側
--   ⑥ app.workspace_dpa：会社の側（公開中の版が持つ雛形だけ）　⑦ app.attachment_owner：期限つき URL の受け口が雛形の持ち主を引く
--   ⑧ app.ops_audit_action_label：2 つ足す
--   ①〜④ は 20261228202600、⑦ は 20261216120000、⑧ は 20261229110000 の本体の写しに足した物。もう 1 度当てても壊れない

alter table disclosure_settings add column if not exists dpa_max_bytes int not null default 20971520;
alter table disclosure_settings drop constraint if exists disclosure_settings_dpa_max_bytes_check;
alter table disclosure_settings add constraint disclosure_settings_dpa_max_bytes_check
  check (dpa_max_bytes between 1 and 26214400);   -- 25MB：置き場の上げ先が 1 回で受ける大きさの天井（K-2034 と同じ）

create table if not exists dpa_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  version int not null check (version > 0),
  storage_ref text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  size bigint not null check (size > 0),
  sha256 text not null,
  checked_on date not null,
  checked_note text not null,
  placed_by uuid not null references members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index if not exists dpa_templates_tenant_version_uq on dpa_templates (tenant_id, version);
create unique index if not exists dpa_templates_storage_ref_uq on dpa_templates (storage_ref);
create index if not exists dpa_templates_placed_by_idx on dpa_templates (placed_by);
drop trigger if exists dpa_templates_updated_at on dpa_templates;
create trigger dpa_templates_updated_at before update on dpa_templates
  for each row execute function app.set_updated_at();

create table if not exists dpa_uploads (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  member_id uuid not null references members(id),
  token_hash text not null,
  upload_ref text not null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  size bigint not null check (size > 0),
  expires_at timestamptz not null,
  placed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index if not exists dpa_uploads_token_hash_uq on dpa_uploads (token_hash);
create index if not exists dpa_uploads_tenant_idx on dpa_uploads (tenant_id);
create index if not exists dpa_uploads_member_idx on dpa_uploads (member_id);
drop trigger if exists dpa_uploads_updated_at on dpa_uploads;
create trigger dpa_uploads_updated_at before update on dpa_uploads
  for each row execute function app.set_updated_at();

insert into target_kinds (key, label) values ('dpa_templates', 'dpa_templates'), ('dpa_uploads', 'dpa_uploads') on conflict do nothing;
-- 行の守りの決まりは policies の生成物（運営の文脈だけ）。当たるまでは誰にも見えない
alter table dpa_templates enable row level security;
alter table dpa_templates force row level security;
alter table dpa_uploads enable row level security;
alter table dpa_uploads force row level security;
grant select, insert, update, delete on dpa_templates, dpa_uploads to kaname_app;

-- ① 中身と、下書きの行の「生成」の時刻
create or replace function app.disclosure_content(p_static jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_items jsonb;
  v_out jsonb;
  v_dpa integer;
begin
  if jsonb_typeof(p_static->'sections') is distinct from 'array' then
    raise exception '設計の中身の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('key', s.name_key, 'label', s.name) order by s.created_at, s.id), '[]'::jsonb)
    into v_items
    from subprocessors s
   where s.tenant_id = app.ops_tenant_id() and s.deleted_at is null;
  v_out := (p_static->'sections') || jsonb_build_array(
    jsonb_build_object('key', 'subprocessors', 'title', 'サブプロセッサ', 'items', v_items));
  -- 雛形が無い間は節を足さない（中身のハッシュを変えない）
  select max(d.version) into v_dpa from dpa_templates d
   where d.tenant_id = app.ops_tenant_id() and d.deleted_at is null;
  if v_dpa is not null then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'dpa', 'title', 'DPA の雛形', 'items',
      jsonb_build_array(jsonb_build_object('key', 'v' || v_dpa, 'label', '第 ' || v_dpa || ' 版'))));
  end if;
  return jsonb_build_object('sections', v_out);
end $$;
revoke all on function app.disclosure_content(jsonb) from public;

create or replace function app.disclosure_draft_at(p_static jsonb) returns timestamptz
language sql stable security definer set search_path = public, app, pg_temp as $$
  select greatest((p_static->>'generated_at')::timestamptz,
                  (select max(s.updated_at) from subprocessors s
                    where s.tenant_id = app.ops_tenant_id() and s.deleted_at is null and s.announced_at is null),
                  (select max(d.created_at) from dpa_templates d
                    where d.tenant_id = app.ops_tenant_id() and d.deleted_at is null))
$$;
revoke all on function app.disclosure_draft_at(jsonb) from public;

-- ② 読む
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
  v_max integer;
  v_dpa jsonb;
  v_versions jsonb;
  v_subs jsonb;
begin
  v_om := app.ops_require('any');
  select s.notice_days, s.dpa_max_bytes into v_days, v_max from disclosure_settings s where s.tenant_id = v_ops and s.deleted_at is null;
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

  select jsonb_build_object(
           'version', d.version,
           'file_name', d.file_name,
           'size', d.size,
           'checked_on', to_char(d.checked_on, 'YYYY-MM-DD'),
           'checked_note', d.checked_note,
           'placed_at', to_char(d.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'placed_by_name', m.display_name,
           'live', d.storage_ref is not distinct from v_live.dpa_ref)
    into v_dpa
    from dpa_templates d
    left join members m on m.id = d.placed_by
   where d.tenant_id = v_ops and d.deleted_at is null
   order by d.version desc limit 1;

  return jsonb_build_object(
    'dpa', v_dpa,
    'dpa_max_bytes', v_max,
    'versions', v_versions,
    'has_diff', v_diff,
    'can_edit', exists (select 1 from ops_members o where o.id = v_om and 'notice' = any(o.caps)),
    'subprocessors', v_subs,
    'notice_days', v_days,
    'today', to_char((now() at time zone 'Asia/Tokyo')::date, 'YYYY-MM-DD'));
end $$;
revoke all on function app.ops_disclosure(jsonb) from public;
grant execute on function app.ops_disclosure(jsonb) to kaname_app;

-- ③ 出す（中身と雛形の参照は同じ鍵の中で読むので食い違わない。置く側も同じ鍵を取る）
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
                                   released_by, notice_id, dpa_ref, created_by, updated_by)
  values (v_ops, v_version, v_summary, v_content, v_hash, app.disclosure_draft_at(p_static), now(),
          app.user_id(), v_notice,
          (select d.storage_ref from dpa_templates d
            where d.tenant_id = v_ops and d.deleted_at is null order by d.version desc limit 1),
          app.user_id(), app.user_id())
  returning id into v_id;
  update subprocessors set announced_at = now(), updated_by = app.user_id()
   where tenant_id = v_ops and deleted_at is null and announced_at is null;
  perform app.record_ops_audit(v_ops, 'disclosure.publish', 'disclosure_versions', v_id::text, null,
                               jsonb_build_object('version', v_version, 'notice_id', v_notice, 'content_hash', v_hash));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_disclosure_publish(jsonb, text) from public;
grant execute on function app.ops_disclosure_publish(jsonb, text) to kaname_app;

-- ④ 前の版に戻す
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
                                   released_by, notice_id, reverted_from, dpa_ref, created_by, updated_by)
  values (v_ops, v_version, '第 ' || v_to.version || ' 版の中身に戻した', v_to.content, v_to.content_hash, now(), now(),
          app.user_id(), v_notice, v_to.version, v_to.dpa_ref, app.user_id(), app.user_id())
  returning id into v_id;
  perform app.record_ops_audit(v_ops, 'disclosure.revert', 'disclosure_versions', v_id::text, null,
                               jsonb_build_object('version', v_version, 'reverted_from', v_to.version, 'notice_id', v_notice));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_disclosure_revert(jsonb, uuid) from public;
grant execute on function app.ops_disclosure_revert(jsonb, uuid) to kaname_app;

-- ⑤ 上げ始める：上げ先の参照（運営の会社の名前空間）と期限を返す。大きすぎれば { error: too_large, max_bytes }
create or replace function app.ops_dpa_upload_start(p_name text, p_size bigint, p_token_hash text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_max integer;
  v_id uuid := gen_random_uuid();
  v_ref text;
  v_exp timestamptz := now() + interval '10 minutes';
begin
  perform app.ops_require('notice');
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_size is null or p_size < 1 then
    raise exception '上げ始める形が違う' using errcode = 'invalid_parameter_value';
  end if;
  select s.dpa_max_bytes into v_max from disclosure_settings s where s.tenant_id = v_ops and s.deleted_at is null;
  if v_max is null then
    raise exception '開示資料の設定の行が無い' using errcode = 'data_exception';
  end if;
  if p_size > v_max then
    return jsonb_build_object('error', 'too_large', 'max_bytes', v_max);
  end if;
  v_ref := 'tenants/' || v_ops || '/' || v_id;
  insert into dpa_uploads (id, tenant_id, member_id, token_hash, upload_ref, file_name, size, expires_at, created_by, updated_by)
  values (v_id, v_ops, app.user_id(), p_token_hash, v_ref, p_name, p_size, v_exp, app.user_id(), app.user_id());
  perform app.record_ops_audit(v_ops, 'disclosure.dpa_upload', 'dpa_uploads', v_id::text, null, jsonb_build_object('size', p_size));
  return jsonb_build_object('data', jsonb_build_object('upload_ref', v_ref,
    'expires_at', to_char(v_exp at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
end $$;
revoke all on function app.ops_dpa_upload_start(text, bigint, text) from public;
grant execute on function app.ops_dpa_upload_start(text, bigint, text) to kaname_app;

-- 印を読む（鍵を取らない）。無い・期限切れ・もう使った・ほかの人の印は null
create or replace function app.ops_dpa_upload_peek(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('notice');
  return (
    select jsonb_build_object('upload_ref', u.upload_ref, 'size', u.size, 'max_bytes', s.dpa_max_bytes)
      from dpa_uploads u
      join disclosure_settings s on s.tenant_id = u.tenant_id and s.deleted_at is null
     where u.tenant_id = app.ops_tenant_id() and u.token_hash = p_token_hash and u.member_id = app.user_id()
       and u.placed_at is null and u.expires_at > now() and u.deleted_at is null);
end $$;
revoke all on function app.ops_dpa_upload_peek(text) from public;
grant execute on function app.ops_dpa_upload_peek(text) to kaname_app;

-- 確かめた体を新しい版にする。印はここで 1 回だけ取る（取れなければ { error: token }）。鍵の中で番号を振るので版は重ならない
create or replace function app.ops_dpa_template_place(p_static jsonb, p_token_hash text, p_ref text, p_size bigint, p_sha256 text,
                                                      p_checked_on date, p_checked_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_name text;
  v_version integer;
  v_id uuid;
begin
  perform app.ops_require('notice');
  perform pg_advisory_xact_lock(hashtext('ops_disclosure'));
  if p_ref is null or p_ref not like 'tenants/' || v_ops || '/%' or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_size is null or p_size < 1 or p_checked_on is null or btrim(coalesce(p_checked_note, ''), E' \t\r\n　') = '' then
    raise exception '置く雛形の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  update dpa_uploads
     set placed_at = now(), updated_by = app.user_id()
   where tenant_id = v_ops and token_hash = p_token_hash and member_id = app.user_id()
     and placed_at is null and expires_at > now() and deleted_at is null
  returning file_name into v_name;
  if not found then
    return jsonb_build_object('error', 'token');
  end if;
  select coalesce(max(d.version), 0) + 1 into v_version from dpa_templates d where d.tenant_id = v_ops;
  insert into dpa_templates (tenant_id, version, storage_ref, file_name, size, sha256, checked_on, checked_note, placed_by, created_by, updated_by)
  values (v_ops, v_version, p_ref, v_name, p_size, p_sha256, p_checked_on, p_checked_note, app.user_id(), app.user_id(), app.user_id())
  returning id into v_id;
  perform app.record_ops_audit(v_ops, 'disclosure.dpa_place', 'dpa_templates', v_id::text, null,
                               jsonb_build_object('version', v_version, 'size', p_size, 'sha256', p_sha256));
  return jsonb_build_object('data', app.ops_disclosure(p_static));
end $$;
revoke all on function app.ops_dpa_template_place(jsonb, text, text, bigint, text, date, text) from public;
grant execute on function app.ops_dpa_template_place(jsonb, text, text, bigint, text, date, text) to kaname_app;

-- 運営が今の雛形を開くための参照（まだ会社に出していない物も）。無ければ P0002
create or replace function app.ops_dpa_file() returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_ref text;
begin
  perform app.ops_require('any');
  select d.storage_ref into v_ref from dpa_templates d
   where d.tenant_id = app.ops_tenant_id() and d.deleted_at is null order by d.version desc limit 1;
  if v_ref is null then
    raise exception '雛形が無い' using errcode = 'no_data_found';
  end if;
  return v_ref;
end $$;
revoke all on function app.ops_dpa_file() from public;
grant execute on function app.ops_dpa_file() to kaname_app;

-- ⑥ 会社の側：公開中の版（番号が一番大きい版）が持つ雛形だけ。無ければ null。置いただけの雛形は出さない
create or replace function app.workspace_dpa() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.workspace_settings();   -- 会社の設定を読める人でなければ 42501（決まりを 2 か所に書かない）
  return (
    select jsonb_build_object('version', d.version, 'file_name', d.file_name, 'size', d.size, 'storage_ref', d.storage_ref,
             'released_at', to_char(v.released_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      from (select x.dpa_ref, x.released_at from disclosure_versions x
             where x.tenant_id = app.ops_tenant_id() and x.deleted_at is null order by x.version desc limit 1) v
      join dpa_templates d on d.storage_ref = v.dpa_ref and d.tenant_id = app.ops_tenant_id() and d.deleted_at is null);
end $$;
revoke all on function app.workspace_dpa() from public;
grant execute on function app.workspace_dpa() to kaname_app;

-- ⑦ 期限つき URL の受け口が引く持ち主。雛形の主は置いた運営の人（URL を受け取った人は object.sign の証跡に残る）
create or replace function app.attachment_owner(p_ref text) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with hit as (
    select x.tenant_id
      from (
        select m.tenant_id from members m
         where m.avatar_ref = p_ref and m.deleted_at is null and p_ref like 'tenants/' || m.tenant_id || '/%'
        union all
        select t.id from tenants t
         where t.logo_ref = p_ref and t.deleted_at is null and p_ref like 'tenants/' || t.id || '/%'
        union all
        select i.tenant_id from invoices i
         where i.pdf_ref = p_ref and i.deleted_at is null and i.issued_at is not null
           and p_ref like 'tenants/' || i.tenant_id || '/%'
      ) x
     limit 1
  )
  select coalesce(
    (select jsonb_build_object('tenant_id', a.tenant_id, 'member_id', a.uploaded_by)
       from attachments a where a.storage_ref = p_ref and a.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', v.tenant_id, 'member_id', v.owner_member_id)
       from artifact_versions v where v.storage_ref = p_ref and v.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', d.tenant_id, 'member_id', d.placed_by)
       from dpa_templates d
      where d.storage_ref = p_ref and d.deleted_at is null and p_ref like 'tenants/' || d.tenant_id || '/%' limit 1),
    (select jsonb_build_object('tenant_id', e.tenant_id, 'member_id', e.actor_member_id, 'actor_from', 'last_sign')
       from hit h join audit_events e
         on e.tenant_id = h.tenant_id and e.action = 'object.sign' and e.target_id = p_ref
        and e.actor_member_id is not null
      order by e.created_at desc, e.occurred_at desc
      limit 1))
$$;
grant execute on function app.attachment_owner(text) to kaname_app;

-- ⑧ 運営の記録の字（2 つ足す。ほかは 20261229110000_payment_methods_both.sql と同じ）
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
    when 'payment.card_charge' then 'カードの引き落としを始めた'
    when 'payment.card_charge_stop' then 'カードの引き落としを始められなかった'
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
    when 'disclosure.dpa_upload' then 'DPA の雛形のアップロードを始めた'
    when 'disclosure.dpa_place' then 'DPA の雛形を置いた'
    when 'notice.create' then 'お知らせの下書きを作った'
    when 'notice.update' then 'お知らせを直した'
    when 'notice.publish' then 'お知らせを出した'
    when 'notice.incident_update' then '止まっている事の続きを知らせた'
    when 'plan.add' then '新しいプランの案を作った'
    when 'plan.propose' then 'プランを変える案を作った'
    when 'plan.update' then 'プランの案を直した'
    when 'plan.submit' then 'プランの案を出した'
    when 'plan.return' then 'プランの案を差し戻した'
    when 'plan.decide' then 'プランの案を決めた'
    when 'plan.recommend' then 'おすすめのプランを変えた'
    when 'ops_member.add' then '運営の人を足した'
    when 'ops_member.caps' then '運営の人のできることを変えた'
    when 'ops_member.remove' then '運営の人を外した'
    when 'invoice_template.update' then '請求書の雛形を直した'
    when 'mcp.plan_caps' then 'Claude から使える物をプランごとに変えた'
    when 'template.release' then 'ひな形の版を出した'
    when 'skill.create' then 'スキルを作った'
    when 'skill.release' then 'スキルの版を出した'
    when 'skill.deal' then 'スキルを配る先を変えた'
    when 'pwned.acknowledge_pending' then '登録の途中の照合を確かめた'
    when 'catalog.create' then '配るものを作った'
    when 'catalog.edit' then '配るものを直した'
    when 'catalog.release' then '配るものの版を出した'
    when 'catalog.start' then '配るものを使えるようにした'
    when 'catalog.stop' then '配るものを止めた'
    when 'catalog.tags' then '配るもののタグを変えた'
    when 'two_factor.reset' then '2 段階認証を外した'
    when 'two_factor_help.code_send' then '本人確認の番号を登録のメールへ送った'
    when 'two_factor_help.code_ok' then '本人確認の番号が合った'
    when 'two_factor_help.code_wrong' then '本人確認の番号が違った'
    when 'two_factor_help.contact' then '本人の頼みか会社に確かめた'
    when 'two_factor_help.refuse' then '2 段階認証を外す頼みを断った'
    when 'two_factor_help.settings' then '2 段階認証を外す前に要る確かめを変えた'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;
