-- 20261230140000 作ると決まったのに押せない物を動かす（K-2069・D-220・関門 C2）
--   ① app.setup_passkey_done：はじめにやること「パスキーを付ける」が済んだか（D-220.1）。認証の表は業務の接続から読めないので security definer の
--      app.login_methods（0113）で数える。パスキーはアカウントのもの（会社をまたいで同じ）。自分の行だけに答える（app.setup_pc_done と同じ形）

-- ---------------------------------------------------------------- ①
create or replace function app.setup_passkey_done(p_member uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select p_member is not null and p_member = app.user_id()
     and coalesce((select l.passkeys > 0
                     from members m
                     left join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id and tm.deleted_at is null
                    cross join lateral app.login_methods(coalesce(m.auth_user_id, tm.auth_user_id)) l
                    where m.id = p_member and m.tenant_id = app.tenant_id() and m.deleted_at is null
                    limit 1), false)
$$;
revoke all on function app.setup_passkey_done(uuid) from public;
grant execute on function app.setup_passkey_done(uuid) to kaname_app;

-- ---------------------------------------------------------------- ②
--   ② グループの一覧の既定の見え方（D-220.3・契約の口 setScopeListView）：scopes.list_view に 1 つだけ持つ（無ければ製品の既定）。
--      { group_by: family|stage|assignee|none, density: normal|tight, sort: 並びの欄の値, columns: [出す列] }。形は口（契約）が確かめる。
--      決められるのはそのグループのマネージャー（app.manages_scope。管理者も入る）。グループを直す権限（管理者だけ）とは別なので、関数だけが書く
alter table scopes add column if not exists list_view jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'scopes_list_view_object' and conrelid = 'scopes'::regclass) then
    alter table scopes add constraint scopes_list_view_object check (list_view is null or jsonb_typeof(list_view) = 'object');
  end if;
end $$;
comment on column scopes.list_view is 'グループの一覧の既定の見え方（まとめる・1 行の高さ・並べ方・出す列）。無ければ製品の既定（K-2069・D-220.3）';

-- 返す言葉：ok／not_found（無い・消した・見えない）／forbidden（見えるがマネージャーでない）。p_view が null なら既定をやめる
create or replace function app.scope_list_view_set(p_scope uuid, p_view jsonb) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_self uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_old jsonb;
begin
  if v_self is null or v_tenant is null or p_scope is null then return 'not_found'; end if;
  select s.list_view into v_old from scopes s
   where s.id = p_scope and s.tenant_id = v_tenant and s.deleted_at is null and s.id = any(visible_scopes(v_self))
     for update;
  if not found then return 'not_found'; end if;
  if not app.manages_scope(p_scope) then return 'forbidden'; end if;
  if v_old is not distinct from p_view then return 'ok'; end if;
  update scopes set list_view = p_view, updated_at = now(), updated_by = v_self where id = p_scope;
  perform app.record_audit('scope.list_view', 'scopes', p_scope::text, 'C2', jsonb_build_object('on', p_view is not null));
  return 'ok';
end $$;
revoke all on function app.scope_list_view_set(uuid, jsonb) from public;
grant execute on function app.scope_list_view_set(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ③
--   ③ 作業中に戻した後の「自分で直す」（D-220.5・契約の口 editTicketArtifact）：承認待ちでないチケットの、最後の成果物を今の担当者が直す。
--      新しい版の書き方・証跡に字を入れない事・空の字と版の断りは app.approval_self_edit（K-742）と同じ。承認の行は触らない。
--      そのチケットの AI の実行は人が引き取った形にする：走っている作る段は app.run_takeover（K-485）でその場で止め、終わった実行には引き取った時刻だけを付ける。
--      錠の順は app.run_takeover と同じ（PC の仕事 → チケット）。走っている仕事の結果と行き違いにしない
create or replace function app.ticket_artifact_self_edit(p_ticket uuid, p_text text, p_version integer) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype; r action_runs%rowtype;
        v_err text; v_stage text; v_job uuid; v_sec uuid; v_ver int; v_old text; v_body jsonb; v_take jsonb; v_at timestamptz := now();
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  select x.bridge_job_id into v_job from action_runs x
   where x.ticket_id = p_ticket and x.tenant_id = v_tenant and x.deleted_at is null
   order by x.created_at desc, x.id desc limit 1;
  if v_job is not null then perform 1 from bridge_jobs where id = v_job for update; end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(t.id) then return jsonb_build_object('error', 'not_found'); end if;
  begin
    if not app.approval_member_now() then v_err := 'not_member';
    elsif t.assignee_member_id is distinct from v_me then v_err := 'not_approver';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;

  select s.key into v_stage from ticket_stages s where s.id = t.stage_id;
  select * into r from action_runs x
   where x.ticket_id = t.id and x.deleted_at is null order by x.created_at desc, x.id desc limit 1;
  -- 承認待ちは承認の帯の口（editApproval）で直す。完了・承認の後の実行が走っている間は直せない
  if coalesce(v_stage, '') in ('awaiting_approval', 'done')
     or (r.id is not null and r.phase is distinct from 'make' and r.status_id in ('queued', 'running', 'asking')) then
    return jsonb_build_object('error', 'not_now');
  end if;
  if p_text is null or btrim(p_text, E' \t\r\n\v\f　') = '' then
    return jsonb_build_object('error', 'text_empty');
  end if;

  select s.id, s.version, s.body->>'text' into v_sec, v_ver, v_old
    from ticket_sections s
   where s.ticket_id = t.id and s.tenant_id = v_tenant and s.section_key = 'artifacts' and s.deleted_at is null
   for update;
  if v_sec is null then return jsonb_build_object('error', 'not_found'); end if;
  if p_version is distinct from v_ver then
    return jsonb_build_object('error', 'stale', 'current_version', v_ver);
  end if;
  if v_old is not distinct from p_text then return jsonb_build_object('error', 'unchanged'); end if;

  -- 引き取る（ここまでに断る物は全部断った。止められなければ何も書かずに返す）
  if r.id is not null and r.phase = 'make' and r.status_id in ('queued', 'running', 'asking') then
    v_take := app.run_takeover(r.id);
    if (v_take->>'ok')::boolean is not true then return jsonb_build_object('error', 'not_now'); end if;
  else
    update action_runs set taken_over_at = v_at, updated_by = v_me
     where taken_over_at is null
       and id = (select x.id from action_runs x where x.ticket_id = t.id and x.phase = 'make' and x.deleted_at is null
                  order by x.created_at desc, x.id desc limit 1);
  end if;

  v_ver := v_ver + 1;
  v_body := jsonb_build_object('text', p_text);
  update ticket_sections set body = v_body, version = v_ver, updated_by = v_me where id = v_sec;
  insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, edited_by_clone, created_by)
    values (t.tenant_id, t.id, v_sec, v_ver, v_body, v_me, false, v_me);
  perform app.ticket_system_line(t.id, v_me, app.member_name(v_me) || 'が成果物を直しました（版 ' || v_ver || '）');
  perform app.record_audit('ticket.artifact_edit', 'tickets', t.id::text, 'C2', jsonb_build_object('version', v_ver));
  return jsonb_build_object('ticket_id', t.id, 'version', v_ver, 'edited_at', v_at);
end $$;
revoke all on function app.ticket_artifact_self_edit(uuid, text, integer) from public;
grant execute on function app.ticket_artifact_self_edit(uuid, text, integer) to kaname_app;
