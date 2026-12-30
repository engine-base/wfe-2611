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
