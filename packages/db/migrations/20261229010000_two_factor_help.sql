-- 20261229010000 2 段階認証で入れなくなった人の問い合わせと、運営が本人を確かめて外す（K-2045・関門 C2・D-128.61・D-156.3・D-156.12・D-128.108）
--   会社の管理者に頼む道（0112・K-305）は無くす。外せるのは運営だけ。
--   表はスキーマ app に置く（アプリの役 kaname_app には何も渡さない＝関数の外から読めない・書けない。前例 app.mail_outbox・app.login_attempts）
--     app.two_factor_helps         … 頼み 1 件。問い合わせ（inquiries）1 件に 1 つ。口座ごとに開いている頼みは 1 つ。番号はハッシュだけ
--     app.two_factor_help_settings … 外す前に要る確かめ（運営の全体で 1 行・どちらも切る事はできない）
--   ログインの前（待ちの印しか無い）に口が呼ぶ：app.two_factor_help_request
--   運営の口が呼ぶ（頭で app.ops_require・書いたら app.record_ops_audit）：
--     app.ops_two_factor_help（1 件の様子）・_code_send（番号のハッシュを置く）・_code_check・_contact・_refuse … できること inquiry
--     app.ops_two_factor_reset（外す）・app.ops_two_factor_help_settings_set … inquiry と ops_people の両方
--     app.ops_two_factor_help_settings（読む）… inquiry
--   断りは { error: 言葉 }（何も書かない・番号の違いだけは数を足して記録する）、書けたら { data: 1 件の様子, mails: 送る宛先 }。
--   番号・鍵・リカバリーコードの中身は、答え・記録・誤りの文のどこにも入れない。
--   認証の表 kaname_auth は migrateAuth が後で作るので、触るのは plpgsql の中だけ（0113 と同じ）

-- 運営が外した時に、その人のログインを切った訳
insert into revoke_reasons (key, label) values ('two_factor_reset', '運営が 2 段階認証を外した') on conflict (key) do nothing;

create table if not exists app.two_factor_helps (
  id uuid primary key default gen_random_uuid(),
  auth_user_id text not null,
  tenant_id uuid not null references tenants(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  inquiry_id uuid not null references inquiries(id) on delete cascade,
  state text not null default 'open' check (state in ('open', 'reset', 'refused')),
  requested_at timestamptz not null default now(),
  code_hash text,
  code_email text,
  code_sent_at timestamptz,
  code_tries integer not null default 0,
  code_sends integer not null default 0,
  code_window_at timestamptz,
  code_checked_at timestamptz,
  contact_kind text check (contact_kind in ('admin', 'billing')),
  contact_tenant_id uuid,
  contact_name text,
  contact_method text check (contact_method in ('phone', 'mail', 'meet')),
  contact_note text,
  contact_at timestamptz,
  contact_by_name text,
  closed_at timestamptz,
  closed_by_name text,
  closed_reason text,
  constraint two_factor_helps_inquiry_uq unique (inquiry_id),
  constraint two_factor_helps_closed_ck check ((state = 'open') = (closed_at is null))
);
create unique index if not exists two_factor_helps_open_uq on app.two_factor_helps (auth_user_id) where state = 'open';
create index if not exists two_factor_helps_user_idx on app.two_factor_helps (auth_user_id, requested_at desc);
revoke all on app.two_factor_helps from public;
revoke all on app.two_factor_helps from kaname_app;

create table if not exists app.two_factor_help_settings (
  only_one boolean primary key default true check (only_one),
  code_required boolean not null default true,
  contact_required boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint two_factor_help_settings_any_ck check (code_required or contact_required)
);
insert into app.two_factor_help_settings (only_one) values (true) on conflict do nothing;
revoke all on app.two_factor_help_settings from public;
revoke all on app.two_factor_help_settings from kaname_app;

-- ---------------------------------------------------------------- 頼む（ログインの前）
-- 本人の今いる会社（止められた人・消した会社・作りかけ・運営の会社は除く）。1 つも無ければ blocked（口はログインと同じ 403）
create or replace function app.two_factor_help_places(p_auth_user_id text)
returns table (tenant_id uuid, member_id uuid, tenant_name text, member_name text, since timestamptz)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select c.tenant_id, c.member_id, t.name, m.display_name, m.created_at
    from app.current_members_of_auth_user(p_auth_user_id) c
    join members m on m.id = c.member_id and m.suspended_at is null
    join tenants t on t.id = c.tenant_id and t.deleted_at is null and t.half_made_at is null
   where t.id <> app.ops_tenant_id()
     and not exists (select 1 from tenant_memberships s
                      where s.tenant_id = c.tenant_id and s.member_id = c.member_id and s.status = 'suspended')
$$;
revoke all on function app.two_factor_help_places(text) from public;

-- 開いている頼みが在れば新しく作らず、書いた文だけをやり取りに足す。送りすぎは 24 時間に 5 通（口座ごと）。
--   答え：{ data: { fresh, email } }（fresh は新しい頼みか・受け付けのメールを送るのは新しいときだけ）／{ error: blocked }／{ error: limited, retry_after_sec }
create or replace function app.two_factor_help_request(p_auth_user_id text, p_note text, p_ip_region text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_blank constant text := E' \t\r\n\f\v　';
  c_max constant integer := 5;
  c_window constant interval := interval '24 hours';
  v_note text := btrim(coalesce(p_note, ''), c_blank);
  v_title constant text := '2 段階認証で入れなくなった';
  p record;
  h app.two_factor_helps%rowtype;
  v_open boolean;
  v_count integer;
  v_oldest timestamptz;
  v_scope uuid;
  v_conv uuid;
  v_inq uuid;
  v_email text;
begin
  if p_auth_user_id is null or p_auth_user_id = '' then
    raise exception '本人の id が要る' using errcode = 'invalid_parameter_value';
  end if;
  perform pg_advisory_xact_lock(hashtext('two_factor_help:' || p_auth_user_id));
  select * into p from app.two_factor_help_places(p_auth_user_id) x order by x.since, x.tenant_id limit 1;
  if not found then return jsonb_build_object('error', 'blocked'); end if;
  select u.email into v_email from kaname_auth."user" u where u.id = p_auth_user_id;

  select * into h from app.two_factor_helps x where x.auth_user_id = p_auth_user_id and x.state = 'open' for update;
  v_open := found;
  -- 開いている頼みに、文を書かずにもう 1 度頼んだ：何も足さない（受け付けてある）
  if v_open and v_note = '' then
    return jsonb_build_object('data', jsonb_build_object('fresh', false, 'email', v_email));
  end if;

  select count(*), min(m.created_at) into v_count, v_oldest
    from app.two_factor_helps x
    join inquiries q on q.id = x.inquiry_id
    join messages m on m.conversation_id = q.conversation_id and m.tenant_id = q.tenant_id and m.sender_member_id = x.member_id
   where x.auth_user_id = p_auth_user_id and m.created_at > now() - c_window;
  if v_count >= c_max then
    return jsonb_build_object('error', 'limited',
      'retry_after_sec', greatest(1, ceil(extract(epoch from (v_oldest + c_window - now())))::integer));
  end if;

  if v_open then
    insert into messages (tenant_id, conversation_id, sender_member_id, body, kind, visibility, attachments, created_by)
      select q.tenant_id, q.conversation_id, h.member_id, v_note, 'inquiry', 'all', '[]'::jsonb, h.member_id
        from inquiries q where q.id = h.inquiry_id;
    update inquiries set state = 'open', later_until = null, last_message_at = now(), updated_at = now()
     where id = h.inquiry_id;
    return jsonb_build_object('data', jsonb_build_object('fresh', false, 'email', v_email));
  end if;

  select scope_id into v_scope from members where id = p.member_id;
  insert into conversations (tenant_id, scope_id, owner_member_id, area, title, title_auto, created_by)
    values (p.tenant_id, v_scope, p.member_id, 'inquiry', v_title, false, p.member_id) returning id into v_conv;
  insert into inquiries (tenant_id, opened_by_member_id, conversation_id, title, topic_key, state, context, last_message_at, created_by)
    values (p.tenant_id, p.member_id, v_conv, v_title, 'trouble', 'open', '{}'::jsonb, now(), p.member_id)
    returning id into v_inq;
  insert into messages (tenant_id, conversation_id, sender_member_id, body, kind, visibility, attachments, created_by)
    values (p.tenant_id, v_conv, p.member_id,
            case when v_note = '' then '認証アプリもリカバリーコードも使えず、ログインできません（ログインの画面から）' else v_note end,
            'inquiry', 'all', '[]'::jsonb, p.member_id);
  insert into app.two_factor_helps (auth_user_id, tenant_id, member_id, inquiry_id)
    values (p_auth_user_id, p.tenant_id, p.member_id, v_inq);
  insert into security_events (tenant_id, kind_id, member_id, ip_region, detail)
    select x.tenant_id, 'two_factor_help_requested', x.member_id, left(p_ip_region, 8), '{}'::jsonb
      from app.two_factor_help_places(p_auth_user_id) x;
  return jsonb_build_object('data', jsonb_build_object('fresh', true, 'email', v_email));
end $$;
revoke all on function app.two_factor_help_request(text, text, text) from public;
grant execute on function app.two_factor_help_request(text, text, text) to kaname_app;

-- ---------------------------------------------------------------- 1 件の様子
-- 確かめてよい相手（登録済みの連絡先だけ）：本人でない会社の管理者。1 人も居なければ請求先のメール（本人のメールと同じ物は除く）
create or replace function app.two_factor_help_contacts(p_auth_user_id text)
returns table (id uuid, kind text, tenant_id uuid, name text, email text)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_own text;
begin
  return query
    select a.member_id, 'admin'::text, x.tenant_id, m.display_name, a.email
      from app.two_factor_help_places(p_auth_user_id) x
      cross join lateral app.admin_recovery_admins(x.tenant_id, x.member_id, p_auth_user_id) a
      join members m on m.id = a.member_id
     order by x.since, m.display_name, a.member_id;
  if found then return; end if;
  select lower(u.email) into v_own from kaname_auth."user" u where u.id = p_auth_user_id;
  return query
    select t.id, 'billing'::text, t.id,
           coalesce(nullif(t.billing_contact ->> 'attn', ''), nullif(t.billing_contact ->> 'company', ''), t.name),
           t.billing_contact ->> 'email'
      from app.two_factor_help_places(p_auth_user_id) x
      join tenants t on t.id = x.tenant_id
     where coalesce(t.billing_contact ->> 'email', '') <> '' and lower(t.billing_contact ->> 'email') is distinct from v_own
     order by x.since, t.id;
end $$;
revoke all on function app.two_factor_help_contacts(text) from public;

create or replace function app.two_factor_help_view(p_help uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  c_live constant interval := interval '24 hours';   -- 番号の期限
  c_tries constant integer := 5;                     -- 違えてよい回数
  h app.two_factor_helps%rowtype;
  s app.two_factor_help_settings%rowtype;
  v_people boolean;
  v_name text;
  v_email text;
  v_state text;
begin
  select * into h from app.two_factor_helps x where x.id = p_help;
  if not found then return null; end if;
  select * into s from app.two_factor_help_settings;
  select exists (select 1 from ops_members o
                  where o.member_id = app.user_id() and o.revoked_at is null and o.deleted_at is null
                    and 'ops_people' = any(o.caps)) into v_people;
  select m.display_name into v_name from members m where m.id = h.member_id;
  select u.email into v_email from kaname_auth."user" u where u.id = h.auth_user_id;
  v_state := case
    when h.code_checked_at is not null then 'ok'
    when h.code_sent_at is null then 'none'
    when h.code_tries >= c_tries then 'locked'
    when h.code_sent_at <= now() - c_live then 'expired'
    else 'sent' end;
  return jsonb_build_object(
    'state', h.state,
    'requested_at', h.requested_at,
    'person', jsonb_build_object('name', coalesce(v_name, ''), 'email', coalesce(v_email, ''),
      'workspaces', (select coalesce(jsonb_agg(x.tenant_name order by x.since, x.tenant_id), '[]'::jsonb)
                       from app.two_factor_help_places(h.auth_user_id) x)),
    'can_reset', v_people,
    'can_settings', v_people,
    'code', jsonb_build_object('required', s.code_required, 'state', v_state, 'sent_at', h.code_sent_at,
      'checked_at', h.code_checked_at, 'tries_left', greatest(c_tries - h.code_tries, 0)),
    'contact', jsonb_build_object('required', s.contact_required,
      'candidates', case when h.state = 'open' and h.contact_at is null then
          (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'email', c.email)), '[]'::jsonb)
             from app.two_factor_help_contacts(h.auth_user_id) c) else '[]'::jsonb end,
      'done', case when h.contact_at is null then null else jsonb_build_object('kind', h.contact_kind, 'name', h.contact_name,
          'method', h.contact_method, 'note', h.contact_note, 'at', h.contact_at, 'by_name', h.contact_by_name) end),
    'ready', h.state = 'open' and (not s.code_required or h.code_checked_at is not null)
             and (not s.contact_required or h.contact_at is not null),
    'closed', case when h.closed_at is null then null else jsonb_build_object('at', h.closed_at,
        'by_name', coalesce(h.closed_by_name, ''), 'reason', coalesce(h.closed_reason, '')) end);
end $$;
revoke all on function app.two_factor_help_view(uuid) from public;

-- 書く関数が共通で使う：問い合わせ（K-973 と同じ条件）の頼みを鎖で取る。無ければ no_data_found。
--   p_own なら担当を見る（なし → 自分が担当になる・ほかの人 → 'taken'）。済んだ頼みは 'closed'。進めてよければ null
create or replace function app.two_factor_help_take(p_inquiry uuid, p_own boolean) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare q record; v_state text; v_user text;
begin
  select x.id, x.assignee_ops_member_id into q
    from inquiries x join tenants t on t.id = x.tenant_id
   where x.id = p_inquiry and x.deleted_at is null
     and t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
     for update of x;
  if not found then raise exception '問い合わせが無い' using errcode = 'no_data_found'; end if;
  select h.state, h.auth_user_id into v_state, v_user from app.two_factor_helps h where h.inquiry_id = p_inquiry for update;
  if not found then raise exception '2 段階認証の頼みが無い' using errcode = 'no_data_found'; end if;
  -- 運営の人が、自分の口座の 2 段階認証を自分で外す事はできない
  if exists (select 1 from app.current_members_of_auth_user(v_user) c where c.member_id = app.user_id()) then
    raise exception '自分の口座は扱えない' using errcode = 'insufficient_privilege';
  end if;
  if v_state <> 'open' then return 'closed'; end if;
  if p_own then
    if q.assignee_ops_member_id is not null and q.assignee_ops_member_id <> app.user_id() then return 'taken'; end if;
    if q.assignee_ops_member_id is null then
      update inquiries set assignee_ops_member_id = app.user_id(), updated_at = now(), updated_by = app.user_id() where id = p_inquiry;
    end if;
  end if;
  return null;
end $$;
revoke all on function app.two_factor_help_take(uuid, boolean) from public;

-- どう確かめたか（記録の字）。連絡先の名前と確かめた事は、その連絡先の会社の記録にだけ書く（ほかの会社の人の名前を見せない）
create or replace function app.two_factor_help_how(p_help uuid, p_tenant uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(nullif(concat_ws('・',
      case when h.code_checked_at is not null then '登録のメールの番号が合った' end,
      case when h.contact_at is not null then
        case when h.contact_tenant_id = p_tenant
             then h.contact_name || ' に' || case h.contact_method when 'phone' then '電話' when 'mail' then 'メール' else '会って' end
                  || 'で確かめた：' || h.contact_note
             else case h.contact_kind when 'admin' then '会社の管理者に確かめた' else '請求先に確かめた' end end end), ''), '確かめはそろわなかった')
    from app.two_factor_helps h where h.id = p_help
$$;
revoke all on function app.two_factor_help_how(uuid, uuid) from public;

create or replace function app.ops_two_factor_help(p_inquiry uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_id uuid;
begin
  perform app.ops_require('inquiry');
  select h.id into v_id from app.two_factor_helps h where h.inquiry_id = p_inquiry;
  if v_id is null then return null; end if;
  return app.two_factor_help_view(v_id);
end $$;
revoke all on function app.ops_two_factor_help(uuid) from public;
grant execute on function app.ops_two_factor_help(uuid) to kaname_app;

-- ---------------------------------------------------------------- ① 番号
-- 口が作った番号のハッシュを置き、宛先（登録のメール）を返す。送れなければ口が取引ごと戻す。
--   1 分に 1 通・24 時間に 5 通まで（limited）。もう合った番号は送り直さない（checked）
create or replace function app.ops_two_factor_help_code_send(p_inquiry uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_max constant integer := 5;
  c_window constant interval := interval '24 hours';
  c_gap constant interval := interval '1 minute';
  h app.two_factor_helps%rowtype;
  v_word text;
  v_email text;
  v_wait interval;
begin
  perform app.ops_require('inquiry');
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception '番号の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  v_word := app.two_factor_help_take(p_inquiry, true);
  if v_word is not null then return jsonb_build_object('error', v_word); end if;
  select * into h from app.two_factor_helps x where x.inquiry_id = p_inquiry;
  if h.code_checked_at is not null then return jsonb_build_object('error', 'checked'); end if;
  if h.code_window_at is null or h.code_window_at <= now() - c_window then
    h.code_window_at := now();
    h.code_sends := 0;
  end if;
  v_wait := case when h.code_sends >= c_max then h.code_window_at + c_window - now()
                 when h.code_sent_at > now() - c_gap then h.code_sent_at + c_gap - now() end;
  if v_wait is not null then
    return jsonb_build_object('error', 'limited', 'retry_after_sec', greatest(1, ceil(extract(epoch from v_wait))::integer));
  end if;
  select u.email into v_email from kaname_auth."user" u where u.id = h.auth_user_id;
  if coalesce(v_email, '') = '' then raise exception '登録のメールが無い' using errcode = 'no_data_found'; end if;
  update app.two_factor_helps
     set code_hash = p_hash, code_email = v_email, code_sent_at = now(), code_tries = 0,
         code_sends = h.code_sends + 1, code_window_at = h.code_window_at
   where id = h.id;
  perform app.record_ops_audit(h.tenant_id, 'two_factor_help.code_send', 'members', h.member_id::text, null,
    jsonb_build_object('target_label', (select display_name from members where id = h.member_id)));
  return jsonb_build_object('data', app.two_factor_help_view(h.id), 'mails', jsonb_build_array(jsonb_build_object('kind', 'code', 'email', v_email)));
end $$;
revoke all on function app.ops_two_factor_help_code_send(uuid, text) from public;
grant execute on function app.ops_two_factor_help_code_send(uuid, text) to kaname_app;

-- 番号を送った後に登録のメールが変わっていれば、前のメールの番号では通さない（expired）
create or replace function app.ops_two_factor_help_code_check(p_inquiry uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare h app.two_factor_helps%rowtype; v_word text; v_ok boolean; v_email text;
begin
  perform app.ops_require('inquiry');
  v_word := app.two_factor_help_take(p_inquiry, true);
  if v_word is not null then return jsonb_build_object('error', v_word); end if;
  select * into h from app.two_factor_helps x where x.inquiry_id = p_inquiry;
  if h.code_checked_at is not null then return jsonb_build_object('error', 'checked'); end if;
  select u.email into v_email from kaname_auth."user" u where u.id = h.auth_user_id;
  if h.code_sent_at is null or h.code_sent_at <= now() - interval '24 hours' or h.code_tries >= 5 or h.code_email is distinct from v_email then
    return jsonb_build_object('error', 'expired');
  end if;
  v_ok := h.code_hash = p_hash;
  update app.two_factor_helps
     set code_tries = code_tries + case when v_ok then 0 else 1 end,
         code_checked_at = case when v_ok then now() end,
         code_hash = case when v_ok then null else code_hash end
   where id = h.id;
  perform app.record_ops_audit(h.tenant_id, case when v_ok then 'two_factor_help.code_ok' else 'two_factor_help.code_wrong' end,
    'members', h.member_id::text, null, jsonb_build_object('target_label', (select display_name from members where id = h.member_id)));
  if not v_ok then return jsonb_build_object('error', 'wrong'); end if;
  return jsonb_build_object('data', app.two_factor_help_view(h.id));
end $$;
revoke all on function app.ops_two_factor_help_code_check(uuid, text) from public;
grant execute on function app.ops_two_factor_help_code_check(uuid, text) to kaname_app;

-- ---------------------------------------------------------------- ② 会社への確かめ
create or replace function app.ops_two_factor_help_contact(p_inquiry uuid, p_contact uuid, p_method text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_blank constant text := E' \t\r\n\f\v　';
  h app.two_factor_helps%rowtype;
  c record;
  v_word text;
  v_note text := btrim(coalesce(p_note, ''), c_blank);
begin
  perform app.ops_require('inquiry');
  if v_note = '' or char_length(v_note) > 500 or coalesce(p_method, '') not in ('phone', 'mail', 'meet') then
    raise exception '確かめ方か確かめた事の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  v_word := app.two_factor_help_take(p_inquiry, true);
  if v_word is not null then return jsonb_build_object('error', v_word); end if;
  select * into h from app.two_factor_helps x where x.inquiry_id = p_inquiry;
  if h.contact_at is not null then return jsonb_build_object('error', 'checked'); end if;
  select * into c from app.two_factor_help_contacts(h.auth_user_id) x where x.id = p_contact limit 1;
  if not found then return jsonb_build_object('error', 'contact'); end if;
  update app.two_factor_helps
     set contact_kind = c.kind, contact_tenant_id = c.tenant_id, contact_name = c.name, contact_method = p_method,
         contact_note = v_note, contact_at = now(),
         contact_by_name = (select display_name from members where id = app.user_id())
   where id = h.id;
  perform app.record_ops_audit(c.tenant_id, 'two_factor_help.contact', 'members',
    (select x.member_id::text from app.two_factor_help_places(h.auth_user_id) x where x.tenant_id = c.tenant_id limit 1), null,
    jsonb_build_object('target_label', (select display_name from members where id = h.member_id),
      'reason', app.two_factor_help_how(h.id, c.tenant_id)));
  return jsonb_build_object('data', app.two_factor_help_view(h.id));
end $$;
revoke all on function app.ops_two_factor_help_contact(uuid, uuid, text, text) from public;
grant execute on function app.ops_two_factor_help_contact(uuid, uuid, text, text) to kaname_app;

-- ---------------------------------------------------------------- ③ 外す・断る
-- 外す：要る確かめがそろわなければ not_ready（何も変えない）。1 つの取引で、2 段階の行と印・付けかけ・待ちの印を消し、
--   全部のログイン（端末・PC・認証の部品の記録）を切り、本人の今いる全部の会社に記録と安全の出来事を残し、会社の管理者の受け箱に知らせる
create or replace function app.ops_two_factor_reset(p_inquiry uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_blank constant text := E' \t\r\n\f\v　';
  h app.two_factor_helps%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''), c_blank);
  v_word text;
  v_by text;
  v_mails jsonb;
  x record;
begin
  perform app.ops_require('inquiry');
  perform app.ops_require('ops_people');
  if v_reason = '' or char_length(v_reason) > 500 then
    raise exception '理由が要る' using errcode = 'invalid_parameter_value';
  end if;
  v_word := app.two_factor_help_take(p_inquiry, false);
  if v_word is not null then return jsonb_build_object('error', v_word); end if;
  select * into h from app.two_factor_helps y where y.inquiry_id = p_inquiry;
  if not (app.two_factor_help_view(h.id) ->> 'ready')::boolean then return jsonb_build_object('error', 'not_ready'); end if;

  delete from kaname_auth."twoFactor" where "userId" = h.auth_user_id;
  update kaname_auth."user" set "twoFactorEnabled" = false, "updatedAt" = now() where id = h.auth_user_id;
  delete from kaname_auth.verification
   where identifier in ('totp-setup-' || h.auth_user_id, 'totp-used-' || h.auth_user_id)
      or (identifier like '2fa-%' and value = h.auth_user_id);
  perform app.revoke_sessions_for_auth_user(h.auth_user_id, 'two_factor_reset');
  delete from kaname_auth.session where "userId" = h.auth_user_id;

  select display_name into v_by from members where id = app.user_id();
  update app.two_factor_helps set state = 'reset', closed_at = now(), closed_by_name = v_by, closed_reason = v_reason, code_hash = null
   where id = h.id;
  update inquiries set state = 'done', later_until = null, updated_at = now(), updated_by = app.user_id() where id = p_inquiry;

  for x in select * from app.two_factor_help_places(h.auth_user_id) loop
    perform app.record_ops_audit(x.tenant_id, 'two_factor.reset', 'members', x.member_id::text, null,
      jsonb_build_object('target_label', x.member_name,
        'reason', v_reason || '（確かめ：' || app.two_factor_help_how(h.id, x.tenant_id) || '）'));
    insert into security_events (tenant_id, kind_id, member_id, detail)
      values (x.tenant_id, 'two_factor_reset_by_ops', x.member_id, '{}'::jsonb);
    insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key)
      select x.tenant_id, a.member_id, 'inapp', 'security.two_factor_reset',
             jsonb_build_object('member_id', x.member_id, 'from_name', x.member_name), 'two_factor_reset:' || h.id || ':' || a.member_id
        from app.admin_recovery_admins(x.tenant_id, x.member_id, h.auth_user_id) a;
  end loop;

  select jsonb_build_array(jsonb_build_object('kind', 'reset_self', 'email', u.email)) into v_mails
    from kaname_auth."user" u where u.id = h.auth_user_id;
  select coalesce(v_mails, '[]'::jsonb) || coalesce(jsonb_agg(jsonb_build_object('kind', 'reset_admin', 'email', a.email,
           'person', p.member_name, 'workspace', p.tenant_name) order by p.since, a.member_id), '[]'::jsonb) into v_mails
    from app.two_factor_help_places(h.auth_user_id) p
    cross join lateral app.admin_recovery_admins(p.tenant_id, p.member_id, h.auth_user_id) a;
  return jsonb_build_object('data', app.two_factor_help_view(h.id), 'mails', v_mails);
end $$;
revoke all on function app.ops_two_factor_reset(uuid, text) from public;
grant execute on function app.ops_two_factor_reset(uuid, text) to kaname_app;

create or replace function app.ops_two_factor_help_refuse(p_inquiry uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_blank constant text := E' \t\r\n\f\v　';
  h app.two_factor_helps%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''), c_blank);
  v_word text;
  v_email text;
begin
  perform app.ops_require('inquiry');
  if v_reason = '' or char_length(v_reason) > 500 then
    raise exception '理由が要る' using errcode = 'invalid_parameter_value';
  end if;
  v_word := app.two_factor_help_take(p_inquiry, true);
  if v_word is not null then return jsonb_build_object('error', v_word); end if;
  select * into h from app.two_factor_helps y where y.inquiry_id = p_inquiry;
  update app.two_factor_helps
     set state = 'refused', closed_at = now(), closed_reason = v_reason, code_hash = null,
         closed_by_name = (select display_name from members where id = app.user_id())
   where id = h.id;
  update inquiries set state = 'done', later_until = null, updated_at = now(), updated_by = app.user_id() where id = p_inquiry;
  perform app.record_ops_audit(h.tenant_id, 'two_factor_help.refuse', 'members', h.member_id::text, null,
    jsonb_build_object('target_label', (select display_name from members where id = h.member_id),
      'reason', v_reason || '（確かめ：' || app.two_factor_help_how(h.id, h.tenant_id) || '）'));
  select u.email into v_email from kaname_auth."user" u where u.id = h.auth_user_id;
  return jsonb_build_object('data', app.two_factor_help_view(h.id),
    'mails', case when v_email is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('kind', 'refused', 'email', v_email)) end);
end $$;
revoke all on function app.ops_two_factor_help_refuse(uuid, text) from public;
grant execute on function app.ops_two_factor_help_refuse(uuid, text) to kaname_app;

-- ---------------------------------------------------------------- 要る確かめの設定
create or replace function app.ops_two_factor_help_settings() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('inquiry');
  return (select jsonb_build_object('code_required', s.code_required, 'contact_required', s.contact_required)
            from app.two_factor_help_settings s);
end $$;
revoke all on function app.ops_two_factor_help_settings() from public;
grant execute on function app.ops_two_factor_help_settings() to kaname_app;

create or replace function app.ops_two_factor_help_settings_set(p_code boolean, p_contact boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare n integer;
begin
  perform app.ops_require('inquiry');
  perform app.ops_require('ops_people');
  if p_code is null or p_contact is null or not (p_code or p_contact) then
    raise exception '少なくとも 1 つは必須にする' using errcode = 'invalid_parameter_value';
  end if;
  update app.two_factor_help_settings set code_required = p_code, contact_required = p_contact, updated_at = now()
   where (code_required, contact_required) is distinct from (p_code, p_contact);
  get diagnostics n = row_count;
  if n > 0 then
    perform app.record_ops_audit(app.ops_tenant_id(), 'two_factor_help.settings', 'two_factor_help_settings', 'all', null,
      jsonb_build_object('reason', '登録のメールの番号：' || case when p_code then '必須' else '任意' end
                                   || '・会社への確かめ：' || case when p_contact then '必須' else '任意' end));
  end if;
  return app.ops_two_factor_help_settings();
end $$;
revoke all on function app.ops_two_factor_help_settings_set(boolean, boolean) from public;
grant execute on function app.ops_two_factor_help_settings_set(boolean, boolean) to kaname_app;

-- 管理者に頼む道（0112）を無くす。宛先を選ぶ app.admin_recovery_admins は上の関数が使うので残す
drop function if exists app.request_admin_recovery(text, text);
drop function if exists app.admin_recovery_send_failed(text, uuid[]);

-- ---------------------------------------------------------------- 記録の字（20261228220000 の写しに、この葉の字を足す）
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

create or replace function app.security_event_label(p_kind text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_kind
    when 'login_locked' then 'ログインに続けて失敗'
    when 'login_code_locked' then '確かめの番号に続けて失敗'
    when 'new_device' then 'いつもと違う端末からのログイン'
    when 'passkey_counter_rollback' then '写しの疑いが在るパスキー'
    when 'pwned_check_unavailable' then '漏れたパスワードの照合が使えない間の登録'
    when 'password_changed' then 'パスワードを変えた'
    when 'password_set' then 'パスワードを付けた'
    when 'password_reset_done' then 'パスワードを作り直した'
    when 'email_changed' then 'ログインのメールを変えた'
    when 'passkey_added' then 'パスキーを足した'
    when 'passkey_removed' then 'パスキーを外した'
    when 'two_factor_enabled' then '2 段階のログインを付けた'
    when 'two_factor_disabled' then '2 段階のログインを外した'
    when 'backup_codes_regenerated' then 'リカバリーコードを作り直した'
    when 'admin_recovery_requested' then '管理者がログインの手助けを頼んだ'
    when 'admin_recovery_send_failed' then 'ログインの手助けのメールを送れなかった'
    when 'sessions_revoked' then 'ログイン中の端末をログアウトさせた'
    when 'device_removed' then 'つないだ PC を外した'
    when 'ai_token_reuse' then '使い終わった AI の接続の鍵が使われた'
    when 'ai_disconnected' then 'AI の接続を切った'
    when 'two_factor_help_requested' then '2 段階認証で入れず、運営に問い合わせた'
    when 'two_factor_reset_by_ops' then '運営が 2 段階のログインを外した'
    else 'その他の安全の出来事'
  end
$$;
revoke all on function app.security_event_label(text) from public;

create or replace function app.security_event_handled(p_kind text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_kind
    when 'login_locked' then 'ログインをしばらく止めた（自動）'
    when 'login_code_locked' then 'ログインをしばらく止めた（自動）'
    when 'new_device' then '本人に知らせた（自動）'
    when 'passkey_counter_rollback' then 'そのログインを断った（自動）'
    when 'pwned_check_unavailable' then '運営が本人に確かめる'
    when 'password_changed' then '本人が変えた'
    when 'password_set' then '本人が付けた'
    when 'password_reset_done' then '本人がメールから作り直した'
    when 'email_changed' then '本人が変えた'
    when 'passkey_added' then '本人が足した'
    when 'passkey_removed' then '本人が外した'
    when 'two_factor_enabled' then '本人が付けた'
    when 'two_factor_disabled' then '本人が外した'
    when 'backup_codes_regenerated' then '前のコードは使えなくした（自動）'
    when 'admin_recovery_requested' then '記録に残した'
    when 'admin_recovery_send_failed' then '記録に残した'
    when 'sessions_revoked' then 'その端末のログインを切った'
    when 'device_removed' then 'その PC の鍵を使えなくした'
    when 'ai_token_reuse' then 'その接続を切った（自動）'
    when 'ai_disconnected' then 'その接続の鍵を使えなくした'
    when 'two_factor_help_requested' then '運営が本人に確かめる'
    when 'two_factor_reset_by_ops' then '運営が本人を確かめて外した'
    else '記録に残した'
  end
$$;
revoke all on function app.security_event_handled(text) from public;

insert into app.schema_migrations (name) values ('20261229010000_two_factor_help.sql') on conflict do nothing;
