-- 20261229003000 AI の枠を使い切った時の動き（K-2042・D-205）
--   ① 運営が用意する AI（台帳 llm_route_kinds の managed）は、プランの上限に届いたら止まる。超えても従量で続ける道は無い
--   ② app.llm_managed_stop()：今の会社の AI が運営の枠で止まっているか。null＝止まっていない・'admin'／'member'＝止まっていて、この人の役はどちらか
--      会話・チケット・作る画面の「言う」と「AI に任せる」が、自分の PC が無い人を断る時に見る（本人のサブスクで動く人は、ここまで来ない）
--   ③ app.clone_me()：PC が無く、運営の枠で止まっている時だけ pc に managed_over を足す（画面は書く欄を開けておき、押した時に使う AI を選ぶ画面へ移す）
--   20261228202400_llm_routes_settings.sql の後に当てる。もう 1 度当てても壊れない

-- ---------------------------------------------------------------- ① 台帳の文
update llm_route_kinds
   set note = '運営のキーで動きます。プランの上限まで使えます。上限に届くと止まります。'
 where key = 'managed' and note = '運営のキーで動きます。プランの上限まで含み、超えた分は同じ請求書に従量で乗ります。';

-- ---------------------------------------------------------------- ② 運営の枠で止まっているか
create or replace function app.llm_managed_stop() returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid := app.user_id();
  v_default text;
  v_offline text;
  v_member_side boolean;
  v_limit bigint;
begin
  if v_tenant is null or v_user is null or not app.member_ok() then
    return null;
  end if;
  select lr.default_kind_id, lr.offline_kind_id into v_default, v_offline
    from llm_routes lr
   where lr.tenant_id = v_tenant and lr.deleted_at is null
   limit 1;
  -- 決めていない会社は台帳の初めの道（llm_routes_data と同じ）
  select k.key, k.member_side into v_default, v_member_side
    from llm_route_kinds k
   where case when v_default is null then k.is_default_pick else k.key = v_default end
   order by k.sort, k.key limit 1;
  -- 運営の AI で動くはずの会社だけ：動かす道が運営か、各自の側で「PC が閉じているとき」が運営
  if v_default is distinct from 'managed'
     and not (coalesce(v_member_side, false) and v_offline is not distinct from 'managed') then
    return null;
  end if;
  -- 上限の値は運営がプランと会社ごとに決めた物（万トークン）。決めていなければ止めない
  v_limit := app.llm_limit_for(v_tenant)::bigint * 10000;
  if v_limit is null or app.llm_managed_tokens(v_tenant) < v_limit then
    return null;
  end if;
  return case when app.is_admin(v_user) then 'admin' else 'member' end;
end $$;
revoke all on function app.llm_managed_stop() from public;
grant execute on function app.llm_managed_stop() to kaname_app;

-- ---------------------------------------------------------------- ③ 分身の頭（20261125023300 の形に managed_over だけを足す）
create or replace function app.clone_me()
returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_me uuid := app.user_id(); m members%rowtype; v_since timestamptz; v_pc jsonb;
begin
  -- 今のメンバーでない（外された・止められた）なら null（口は 403）
  if v_me is null or not app.member_ok()
     or exists (select 1 from members x where x.id = v_me and x.suspended_at is not null) then
    return null;
  end if;
  select * into m from members where id = v_me;
  select least(m.created_at, coalesce(min(c.created_at), m.created_at)) into v_since
    from clones c where c.owner_member_id = v_me and c.deleted_at is null;
  v_pc := app.clone_pc(v_me);
  if v_pc ->> 'state' = 'none' and app.llm_managed_stop() is not null then
    v_pc := v_pc || jsonb_build_object('managed_over', true);
  end if;
  return jsonb_build_object(
    'name', coalesce(nullif(btrim(coalesce(m.call_name, ''), E' \t\r\n　'), ''), m.display_name),
    'full_name', m.display_name,
    'since', to_char(coalesce(v_since, m.created_at) at time zone 'Asia/Tokyo', 'YYYY-MM-DD'),
    'pc', v_pc);
end $$;
revoke all on function app.clone_me() from public;
grant execute on function app.clone_me() to kaname_app;
