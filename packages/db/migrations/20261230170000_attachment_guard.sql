-- 20261230170000 ファイルを付ける所と CSV の取り込みの守りを直す（K-2066・K-2067・D-218・D-219・関門 C2・C4）
--   ① app.agent_enqueue：会話の仕事に付けるのは、本人がこの会社で上げてまだどこにも付けていない物だけ。チケットややり取りに付いた物を会話の物に書き替えない（本体は 0041 のまま）
--   ② はじめの設定の会話だけが使う口（POST /api/auth-ext/agent/attachments）：1 つの大きさと会社の合計を新しい口と同じ決まり（app.attachment_rules_of・app.attachment_used・同じ会社の錠）で見る。
--      置いた物は「まだ付けていない物」（draft・期限つき）にするので、送らなければ前からの片付け（app.attachments_stale）が消す。前に置いて送らなかった物もそろえる
--   ③ app.upload_closed：上げ先（問い合わせ・ナレッジ・付けるファイル・DPA）が、もう受けた・消した・期限切れかを受け口が引く。受けた後の置き直しを断る
--   ④ やめた取り込みと、決まった日数（表 ledger_limits の行 ticket_import_keep_days）を過ぎた確かめ中の取り込みの中身を空にする
--   ⑤ app.attachment_owner の search_path の最後に pg_temp
--   新しい表・列は作らない。もう 1 度当てても壊れない

-- ---------------------------------------------------------------- ① 会話の仕事に付ける物
create or replace function app.agent_enqueue(p_member uuid, p_conv uuid, p_text text, p_context text, p_opts jsonb) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid; v_scope uuid; v_job uuid; v_live int; v_mode text; v_default text; v_atts uuid[]; v_msg uuid; o jsonb := coalesce(p_opts, '{}'::jsonb);
begin
  select count(*) into v_live from sessions where member_id = p_member and kind_id = 'bridge' and revoked_at is null;
  if v_live = 0 then return null; end if;   -- つながっていない。呼んだ側が 409 にする
  select tenant_id, scope_id, agent_permission_mode into v_tenant, v_scope, v_default from members where id = p_member;
  v_mode := coalesce(nullif(o->>'permission_mode', ''), v_default, 'manual');
  if v_mode not in ('manual', 'acceptEdits', 'auto', 'plan', 'bypassPermissions') then v_mode := 'manual'; end if;
  -- 資料は、本人がこの会社で上げて、まだどこにも付けていない物だけ（行を押さえるので、同時に別の所へ付けた物も取らない）
  select coalesce(array_agg(x.id), '{}') into v_atts from (
    select a.id from attachments a
     where a.id in (select (jsonb_array_elements_text(coalesce(o->'attachment_ids', '[]'::jsonb)))::uuid)
       and a.tenant_id = v_tenant and a.uploaded_by = p_member and a.deleted_at is null and a.storage_ref is not null
       and a.owner_id is null and (a.owner_type = 'message' or (a.owner_type = 'draft' and a.upload_expires_at > now()))
     order by a.id for update) x;
  insert into messages (tenant_id, conversation_id, sender_member_id, body, kind, quote, attachments)
    values (v_tenant, p_conv, p_member, p_text, 'human', o->'quote',
            (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size)), '[]'::jsonb) from attachments a where a.id = any(v_atts)))
    returning id into v_msg;
  update attachments set owner_type = 'message', owner_id = v_msg, scope_id = v_scope, upload_expires_at = null, updated_by = p_member where id = any(v_atts);
  update conversations set title = left(regexp_replace(p_text, '\s+', ' ', 'g'), 40), updated_at = now()
    where id = p_conv and title is null;
  update conversations set updated_at = now() where id = p_conv;
  insert into bridge_jobs (tenant_id, scope_id, member_id, conversation_id, prompt, agent_session_id, created_by,
                           permission_mode, model, effort, tools, attachment_ids)
    values (v_tenant, v_scope, p_member, p_conv,
            case when coalesce(p_context, '') = '' then p_text else p_context || E'\n\n' || p_text end,
            null, p_member, v_mode, nullif(o->>'model', ''), nullif(o->>'effort', ''),
            (select array_agg(x) from jsonb_array_elements_text(coalesce(o->'tools', '[]'::jsonb)) x),
            v_atts)
    returning id into v_job;
  update messages set job_id = v_job where id = v_msg;
  return v_job;
end $$;
revoke all on function app.agent_enqueue(uuid, uuid, text, text, jsonb) from public;
grant execute on function app.agent_enqueue(uuid, uuid, text, text, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ② はじめの設定の会話の口
-- 置く前に見る：{ error: too_large, max_bytes } ／ { error: total } ／ { blocked_extensions }。人がいなければ null
create or replace function app.agent_attachment_room(p_member uuid, p_size bigint) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
           when p_size > (r.v->>'max_bytes')::bigint then jsonb_build_object('error', 'too_large', 'max_bytes', r.v->'max_bytes')
           when (r.v->>'total_bytes_limit') is not null and app.attachment_used(m.tenant_id, null) + p_size > (r.v->>'total_bytes_limit')::bigint
             then jsonb_build_object('error', 'total')
           else jsonb_build_object('blocked_extensions', r.v->'blocked_extensions') end
    from members m cross join lateral (select app.attachment_rules_of(m.tenant_id) as v) r
   where m.id = p_member and m.deleted_at is null
$$;
revoke all on function app.agent_attachment_room(uuid, bigint) from public;
grant execute on function app.agent_attachment_room(uuid, bigint) to kaname_app;

-- 置いた後に行を作る：{ id } か、置く間に上限を超えた { error }（行は作らない）。人がいなければ null
create or replace function app.agent_attachment_put(p_member uuid, p_storage_ref text, p_name text, p_mime text, p_size bigint) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid; v_scope uuid; v_id uuid; r jsonb;
begin
  select tenant_id, scope_id into v_tenant, v_scope from members where id = p_member and deleted_at is null;
  if v_tenant is null then return null; end if;
  -- 新しい口（app.attachment_upload_start・done）と同じ錠：会社ごとに 1 本ずつ数える
  perform pg_advisory_xact_lock(hashtextextended('attachments:' || v_tenant::text, 0));
  r := app.agent_attachment_room(p_member, p_size);
  if r ? 'error' then return r; end if;
  insert into attachments (tenant_id, scope_id, owner_type, owner_id, storage_ref, mime, size, name, uploaded_by, scanned_at, upload_expires_at, created_by, updated_by)
    values (v_tenant, v_scope, 'draft', null, p_storage_ref, left(coalesce(p_mime, 'application/octet-stream'), 120), p_size, coalesce(p_name, '資料'), p_member, now(),
            now() + make_interval(days => (app.attachment_rules_of(v_tenant)->>'unattached_days')::int), p_member, p_member)
    returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function app.agent_attachment_put(uuid, text, text, text, bigint) from public;
grant execute on function app.agent_attachment_put(uuid, text, text, text, bigint) to kaname_app;

-- 前の形（答えは id だけ）も、同じ決まりを通す。入れ替えの間に前の版の口が呼んでも抜けない
create or replace function app.agent_attachment_new(p_member uuid, p_storage_ref text, p_name text, p_mime text, p_size bigint) returns uuid
language sql security definer set search_path = public, app, pg_temp as $$
  select (app.agent_attachment_put(p_member, p_storage_ref, p_name, p_mime, p_size)->>'id')::uuid
$$;
revoke all on function app.agent_attachment_new(uuid, text, text, text, bigint) from public;
grant execute on function app.agent_attachment_new(uuid, text, text, text, bigint) to kaname_app;

-- 前に置いて、送らないままの物を「まだ付けていない物」にそろえる。期限は今から数える（仕事に渡した物は触らない）
update attachments a
   set owner_type = 'draft', upload_expires_at = now() + make_interval(days => (app.attachment_rules_of(a.tenant_id)->>'unattached_days')::int)
 where a.owner_type = 'message' and a.owner_id is null and a.storage_ref is not null and a.deleted_at is null
   and not exists (select 1 from bridge_jobs j where j.tenant_id = a.tenant_id and a.id = any (j.attachment_ids));

-- ---------------------------------------------------------------- ③ 終わった上げ先
-- 参照の最後の uuid が、上げ先を求めた時の行の id。もう受けた・消した・期限の過ぎた行が在れば、その持ち主（置かれた物を消す文脈）。まだ受けられる・行が無いなら null
create or replace function app.upload_closed(p_ref text) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with k as (
    select case when p_ref ~ '^tenants/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then split_part(p_ref, '/', 3)::uuid end as id
  ), x as (
    select a.tenant_id, a.uploaded_by as member_id, 'member' as role from attachments a join k on k.id = a.id
     where a.deleted_at is not null or a.storage_ref is not null or a.upload_expires_at <= now()
    union all
    select u.tenant_id, u.member_id, 'member' from knowledge_uploads u join k on k.id = u.id
     where u.deleted_at is not null or u.state <> 'open' or u.expires_at <= now()
    union all
    select d.tenant_id, d.member_id, 'ops' from dpa_uploads d join k on k.id = d.id
     where d.deleted_at is not null or d.placed_at is not null or d.expires_at <= now()
  )
  select jsonb_build_object('tenant_id', x.tenant_id, 'member_id', x.member_id, 'role', x.role) from x
   where p_ref like 'tenants/' || x.tenant_id::text || '/%' limit 1
$$;
revoke all on function app.upload_closed(text) from public;
grant execute on function app.upload_closed(text) to kaname_app;

-- ---------------------------------------------------------------- ④ 取り込みの中身を残さない
insert into ledger_limits (tenant_id, key, value)
  select null, 'ticket_import_keep_days', 7
   where not exists (select 1 from ledger_limits l where l.tenant_id is null and l.key = 'ticket_import_keep_days');

-- 前にやめた取り込みに残った題名・担当者・ファイルの名前を空にする
update ticket_imports set lines = '[]'::jsonb, results = '[]'::jsonb, errors = '[]'::jsonb, mapping = '{}'::jsonb, options = '{}'::jsonb, file_name = null
 where state = 'cancelled'
   and (lines <> '[]'::jsonb or results <> '[]'::jsonb or errors <> '[]'::jsonb or mapping <> '{}'::jsonb or options <> '{}'::jsonb or file_name is not null);

-- 自分の会社の、日数を過ぎた確かめ中の取り込みを「やめた」にして中身を空にする。答えは片付けた数。確定している最中の行は飛ばす
create or replace function app.ticket_imports_sweep() returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_n int;
begin
  if not app.member_ok() then return 0; end if;
  update ticket_imports i
     set state = 'cancelled', lines = '[]'::jsonb, results = '[]'::jsonb, errors = '[]'::jsonb, mapping = '{}'::jsonb, options = '{}'::jsonb, file_name = null
   where i.id in (select x.id from ticket_imports x
                   where x.tenant_id = app.tenant_id() and x.state = 'checking'
                     and x.created_at <= now() - make_interval(days => app.ledger_limit('ticket_import_keep_days'))
                   for update skip locked);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function app.ticket_imports_sweep() from public;
grant execute on function app.ticket_imports_sweep() to kaname_app;

-- ---------------------------------------------------------------- ⑤ search_path
alter function app.attachment_owner(text) set search_path = public, app, pg_temp;
