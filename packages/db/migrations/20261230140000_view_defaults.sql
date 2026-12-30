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
