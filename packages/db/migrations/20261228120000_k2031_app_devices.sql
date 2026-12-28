-- 20261228120000 アプリの端末と通知の許可の状態（K-2031・契約の口 listMyAppDevices・putMyAppDevice・askMyAppDevicePermission・D-084.2・D-084.3）
--
-- 表 push_devices（0019_s15.sql・今までどの口も使っていなかった）に、端末が自分で届ける値の列を足す：
--   install_id（端末の中で作る印）・device_label（端末の名前）・app_version_name（アプリの版の字）・
--   permission（通知の許可の状態：granted／pending／denied）・permission_at（その状態になった時）・asked_at（もう一度たずねた時）。
--   今ある列 token_ref・app_version（int）は触らない（null のまま。プッシュを送る側はまだ無い）。
-- 端末はアカウント（ログインの人）の物：同じログインの人のどのワークスペースのメンバーの行でも同じ端末を指す（app.account_members・D-128.156）。
-- 口は下の 3 つの関数だけを通す（security definer。行の守りは本人だけ：同じ名前の policies のファイル）。
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形
alter table push_devices add column if not exists install_id uuid;
alter table push_devices add column if not exists device_label text;
alter table push_devices add column if not exists app_version_name text;
alter table push_devices add column if not exists permission text not null default 'pending';
alter table push_devices add column if not exists permission_at timestamptz;
alter table push_devices add column if not exists asked_at timestamptz;
alter table push_devices drop constraint if exists push_devices_permission_chk;
alter table push_devices add constraint push_devices_permission_chk check (permission in ('granted', 'pending', 'denied'));
alter table push_devices drop constraint if exists push_devices_platform_chk;
alter table push_devices add constraint push_devices_platform_chk check (platform_id in ('ios', 'android', 'mac', 'win'));
create unique index if not exists push_devices_install_uq on push_devices (member_id, install_id)
  where deleted_at is null and revoked_at is null;

-- 行の守り push_devices_self_read が見る「今の人と同じログインの人のメンバー」。app.account_members は誰にも渡さない決め（D-128.171）なので、
--   今の人の分だけを返すこの関数を守りから呼ぶ（渡さないまま呼ぶと、アプリの役がこの表を読むたびに権限の誤りになる）
create or replace function app.my_account_members() returns setof uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.account_members(app.user_id())
$$;
revoke all on function app.my_account_members() from public;
grant execute on function app.my_account_members() to kaname_app;

-- 1 行を口の形（AppDevice の 9 つの鍵）にする
create or replace function app.app_device_row(p push_devices) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', p.id,
    'install_id', p.install_id,
    'platform', p.platform_id,
    'device_label', p.device_label,
    'app_version', p.app_version_name,
    'permission', p.permission,
    'permission_at', coalesce(p.permission_at, p.created_at),
    'asked_at', p.asked_at,
    'last_seen_at', coalesce(p.last_seen_at, p.created_at))
$$;
revoke all on function app.app_device_row(push_devices) from public;
grant execute on function app.app_device_row(push_devices) to kaname_app;

-- 一覧：同じログインの人の、消していない・失効していない端末。最後に見えた時の新しい順（同じなら id）
create or replace function app.app_devices(p_member uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(app.app_device_row(d) order by coalesce(d.last_seen_at, d.created_at) desc, d.id), '[]'::jsonb)
    from push_devices d
   where p_member is not null
     and d.member_id in (select app.account_members(p_member))
     and d.deleted_at is null
     and d.revoked_at is null
     and d.install_id is not null
$$;
revoke all on function app.app_devices(uuid) from public;
grant execute on function app.app_devices(uuid) to kaname_app;

-- 届ける：同じログインの人の同じ install_id の行が在れば直し、無ければ足す。上限（p_max）を超える分は、最後に見えた時がいちばん古い行から消す
create or replace function app.app_device_put(
  p_member uuid, p_tenant uuid, p_install uuid, p_platform text, p_label text, p_version text,
  p_permission text, p_asked boolean, p_max int
) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_row push_devices;
  v_account text;
  v_n int;
begin
  if p_member is null or p_tenant is null or p_install is null then
    raise exception 'app_device_put: 引数が足りない';
  end if;
  -- 同じログインの人の 2 本同時・同じ install_id の 2 本同時を 1 本ずつにする（錠の順はいつも アカウント → install）
  select min(m::text) into v_account from app.account_members(p_member) m;
  perform pg_advisory_xact_lock(hashtext('app_device:' || coalesce(v_account, p_member::text)));
  perform pg_advisory_xact_lock(hashtext(p_install::text));

  select d.* into v_row
    from push_devices d
   where d.member_id in (select app.account_members(p_member))
     and d.install_id = p_install
     and d.deleted_at is null
     and d.revoked_at is null
   order by coalesce(d.last_seen_at, d.created_at) desc, d.id
   limit 1
     for update;

  if found then
    update push_devices d
       set platform_id = p_platform,
           device_label = p_label,
           app_version_name = p_version,
           last_seen_at = now(),
           permission = p_permission,
           permission_at = case when d.permission is distinct from p_permission then now() else d.permission_at end,
           asked_at = case when d.permission is distinct from p_permission or coalesce(p_asked, false) then null else d.asked_at end,
           updated_by = p_member
     where d.id = v_row.id
     returning d.* into v_row;
    return app.app_device_row(v_row);
  end if;

  select count(*) into v_n
    from push_devices d
   where d.member_id in (select app.account_members(p_member))
     and d.deleted_at is null
     and d.revoked_at is null;
  if v_n >= p_max then
    update push_devices d
       set deleted_at = now(), updated_by = p_member
     where d.id in (
       select x.id
         from push_devices x
        where x.member_id in (select app.account_members(p_member))
          and x.deleted_at is null
          and x.revoked_at is null
        order by coalesce(x.last_seen_at, x.created_at) asc, x.id
        limit v_n - (p_max - 1));
  end if;

  insert into push_devices
    (tenant_id, member_id, install_id, platform_id, device_label, app_version_name, permission, permission_at, last_seen_at, created_by, updated_by)
  values
    (p_tenant, p_member, p_install, p_platform, p_label, p_version, p_permission, now(), now(), p_member, p_member)
  returning * into v_row;
  return app.app_device_row(v_row);
end
$$;
revoke all on function app.app_device_put(uuid, uuid, uuid, text, text, text, text, boolean, int) from public;
grant execute on function app.app_device_put(uuid, uuid, uuid, text, text, text, text, boolean, int) to kaname_app;

-- もう一度たずねる：許可待ちの端末だけ。p_gap_sec 秒の内の 2 回目は書かずに前の値を返す
create or replace function app.app_device_ask(p_member uuid, p_id uuid, p_gap_sec int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_row push_devices;
begin
  select d.* into v_row
    from push_devices d
   where d.id = p_id
     and p_member is not null
     and d.member_id in (select app.account_members(p_member))
     and d.deleted_at is null
     and d.revoked_at is null
     for update;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  if v_row.permission <> 'pending' then
    return jsonb_build_object('result', 'not_pending');
  end if;
  if v_row.asked_at is null or v_row.asked_at <= now() - make_interval(secs => p_gap_sec) then
    update push_devices d set asked_at = now(), updated_by = p_member where d.id = v_row.id returning d.* into v_row;
  end if;
  return jsonb_build_object('result', 'ok', 'id', v_row.id, 'asked_at', v_row.asked_at);
end
$$;
revoke all on function app.app_device_ask(uuid, uuid, int) from public;
grant execute on function app.app_device_ask(uuid, uuid, int) to kaname_app;
