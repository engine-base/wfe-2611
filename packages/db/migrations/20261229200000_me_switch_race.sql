-- 20261229200000 ワークスペースの切り替えが同じ端末で 2 つ重なっても、後の方が 401 にならない（K-2062 の CI で出た K851-API-006 の揺れの元・K-851）
--
-- app.me_switch_workspace(tenant, 部品のセッションの id)：行を押さえる文と、同じログインの人かの確かめを分ける。
--   前は 1 つの文で両方を見ていたので、先の切り替えが行を別の会社の人に結び直すと、待っていた後の方は行を見失い no_session（401）を返した。
-- 答えの形・断りの種類・権限・行き先の決め方は 20261126005100 のまま。表・列は足さない。もう一度当てても誤りにならない形

create or replace function app.me_switch_workspace(p_tenant uuid, p_auth_session text) returns jsonb
language plpgsql security definer set search_path = public, app, kaname_auth, pg_temp as $$
declare
  v_self uuid := app.user_id();
  v_row record;
  v_au text;
  v_target uuid;
begin
  if v_self is null or p_tenant is null or p_auth_session is null or p_auth_session = '' then
    return jsonb_build_object('error', 'no_session');
  end if;
  -- ① 今の端末の行（生きている物）を先に押さえる。同じ端末の切り替えはここで順に通す。
  --    人の確かめを同じ文に入れない：待った後の見直しは待つ前の人と比べるので、先の切り替えが結び直した行を落とす
  select s.id, s.tenant_id, s.member_id into v_row
    from sessions s
   where s.auth_session_id = p_auth_session and s.revoked_at is null and s.deleted_at is null
   for update of s;
  if not found then
    return jsonb_build_object('error', 'no_session');
  end if;
  --    押さえた行が同じログインの物か（ほかの人の端末の行には何もしない）
  if not exists (select 1 from app.account_members(v_self) a(id) where a.id = v_row.member_id) then
    return jsonb_build_object('error', 'no_session');
  end if;
  -- ② 今いる会社なら何も変えない
  if v_row.tenant_id = p_tenant then
    return jsonb_build_object('tenant_id', p_tenant, 'switched', false);
  end if;
  -- ③ 行き先：同じログイン（tenant_memberships.auth_user_id・D-125.150）の、その会社の有効な人
  select tm.auth_user_id into v_au
    from tenant_memberships tm
   where tm.member_id = v_row.member_id and tm.auth_user_id is not null and tm.deleted_at is null
   limit 1;
  if v_au is null then
    select m.auth_user_id into v_au from members m where m.id = v_row.member_id;
  end if;
  if v_au is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  select tm.member_id into v_target
    from tenant_memberships tm
    join members m on m.id = tm.member_id
    join tenants t on t.id = tm.tenant_id
   where tm.tenant_id = p_tenant and tm.auth_user_id = v_au and tm.status = 'active' and tm.deleted_at is null
     and m.deleted_at is null and m.suspended_at is null and t.deleted_at is null
   order by tm.created_at, tm.member_id
   limit 1;
  if v_target is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  -- ④ 結び直す（行を増やさない。issued_at・auth_session_id・端末・本人確認の取り直しの時刻はそのまま）
  update sessions set tenant_id = p_tenant, member_id = v_target, last_seen_at = now()
   where id = v_row.id;
  return jsonb_build_object('tenant_id', p_tenant, 'switched', true);
end $$;
revoke all on function app.me_switch_workspace(uuid, text) from public;
grant execute on function app.me_switch_workspace(uuid, text) to kaname_app;
