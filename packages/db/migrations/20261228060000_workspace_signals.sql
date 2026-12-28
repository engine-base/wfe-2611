-- K-1957 印を出す日数を会社が決める（Kaname の中のチケット DEV-88・D-125.97「日数は会社が決める」）
--   due_soon_days   ：期限間近の印を出す日数（今日を 0 として、この日数まで。初めは 2）
--   stuck_hold_days ：保留がこの日数続いたら「詰まっています」（初めは 7）
--   stuck_reply_days：渡しの返事がこの日数無かったら「詰まっています」（初めは 3）
--   どれも 1〜90 の整数。読むのは会社の人・書くのは管理者だけ（app.workspace_signals_set）
alter table tenants add column if not exists due_soon_days integer not null default 2;
alter table tenants add column if not exists stuck_hold_days integer not null default 7;
alter table tenants add column if not exists stuck_reply_days integer not null default 3;
alter table tenants drop constraint if exists tenants_signal_days_ck;
alter table tenants add constraint tenants_signal_days_ck
  check (due_soon_days between 1 and 90 and stuck_hold_days between 1 and 90 and stuck_reply_days between 1 and 90);

-- 今の 3 つの日数（文脈の会社の物だけ。会社の文脈が無ければ null）
create or replace function app.workspace_signals() returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('due_soon_days', t.due_soon_days, 'stuck_hold_days', t.stuck_hold_days,
                            'stuck_reply_days', t.stuck_reply_days)
    from tenants t where t.id = app.tenant_id()
$$;
revoke all on function app.workspace_signals() from public;
grant execute on function app.workspace_signals() to kaname_app;

-- 変える：会社ごとの錠 → 管理者か → 違う欄だけ書く → 変わったら記録 workspace.signals_changed。同じ値なら何も書かない
create or replace function app.workspace_signals_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_keys constant text[] := array['due_soon_days', 'stuck_hold_days', 'stuck_reply_days'];
  v_tenant uuid := app.tenant_id();
  v_user uuid := app.user_id();
  v_now jsonb;
  v_new jsonb;
  v_changes jsonb := '[]'::jsonb;
  k text;
begin
  if v_tenant is null or v_user is null then
    raise exception '会社の文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  perform app.admin_lock();
  if not app.is_admin(v_user) then
    raise exception '印を出す日数を変えられるのは管理者だけ' using errcode = 'insufficient_privilege';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception '入力の形が正しくない' using errcode = '22023';
  end if;
  perform 1 from tenants t where t.id = v_tenant for update;
  v_now := app.workspace_signals();
  if v_now is null then
    raise exception '会社が無い' using errcode = 'insufficient_privilege';
  end if;
  v_new := v_now;
  foreach k in array c_keys loop
    if not p ? k then continue; end if;
    if jsonb_typeof(p -> k) <> 'number' or (p ->> k) !~ '^[0-9]{1,2}$' or (p ->> k)::integer not between 1 and 90 then
      raise exception '日数は 1〜90 の整数' using errcode = '22023';
    end if;
    if (p -> k) is distinct from (v_now -> k) then
      v_new := v_new || jsonb_build_object(k, p -> k);
      v_changes := v_changes || jsonb_build_array(jsonb_build_object('key', k, 'from', v_now -> k, 'to', p -> k));
    end if;
  end loop;
  if jsonb_array_length(v_changes) > 0 then
    update tenants set due_soon_days = (v_new ->> 'due_soon_days')::integer,
                       stuck_hold_days = (v_new ->> 'stuck_hold_days')::integer,
                       stuck_reply_days = (v_new ->> 'stuck_reply_days')::integer
     where id = v_tenant;
    perform app.record_audit('workspace.signals_changed', 'workspace', v_tenant::text, null,
      jsonb_build_object('changes', v_changes));
  end if;
  return v_new;
end $$;
revoke all on function app.workspace_signals_set(jsonb) from public;
grant execute on function app.workspace_signals_set(jsonb) to kaname_app;
