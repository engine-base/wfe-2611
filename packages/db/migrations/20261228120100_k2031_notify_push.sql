-- 20261228120100 知らせの設定にプッシュを足す（K-2031・契約の口 updateNotificationSettings・D-154.24）
--
-- app.me_notify_update(uuid, jsonb)：出来事の行の届け方に push を足す（bell・mail・push。引数と戻りの形は変えない）。
--   読む側 app.me_notify_read は保存の行を届け方を選ばずに全部返し、写す側 app.me_notify_copy も届け方を選ばずに全部写すので、どちらも変えない。
--   保存の表 notification_preferences の channel_id・event_kind_id に check は無い（出来事の一覧は apps/api/src/features/F10/me/notify-events.ts の 1 か所）。
--   保存だけ（プッシュを端末へ送る側はまだ無い）。
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.me_notify_update(p_tenant uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := coalesce(p_tenant, app.tenant_id());
  v_member uuid;
  v_ev jsonb;
  v_ch text;
begin
  if app.tenant_id() is null or app.user_id() is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  if not app.me_notify_usable() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  v_member := app.me_notify_member(v_tenant);
  if v_member is null then
    return null;
  end if;
  if p_patch ?| array['email_digest', 'quiet_hours', 'paused_until', 'urgent_override'] then
    insert into notification_settings as s (tenant_id, member_id, email_digest, quiet_hours, paused_until, urgent_override, created_by, updated_by)
    values (v_tenant, v_member,
            coalesce((p_patch ->> 'email_digest')::boolean, true),
            coalesce(p_patch -> 'quiet_hours', '{"night": {"start": "20:00", "end": "08:00"}, "off_days": ["sat", "sun"], "holidays": false}'::jsonb),
            (p_patch ->> 'paused_until')::timestamptz,
            coalesce(p_patch -> 'urgent_override', '["approval_due_today", "clone_stopped"]'::jsonb),
            v_member, v_member)
    on conflict (tenant_id, member_id) do update set
      email_digest = case when p_patch ? 'email_digest' then excluded.email_digest else s.email_digest end,
      quiet_hours = case when p_patch ? 'quiet_hours' then excluded.quiet_hours else s.quiet_hours end,
      paused_until = case when p_patch ? 'paused_until' then excluded.paused_until else s.paused_until end,
      urgent_override = case when p_patch ? 'urgent_override' then excluded.urgent_override else s.urgent_override end,
      deleted_at = null,
      updated_at = now(),
      updated_by = v_member;
  end if;
  for v_ev in select e from jsonb_array_elements(coalesce(p_patch -> 'events', '[]'::jsonb)) e loop
    foreach v_ch in array array['bell', 'mail', 'push'] loop
      if v_ev ? v_ch then
        insert into notification_preferences as p (tenant_id, member_id, event_kind_id, channel_id, enabled, created_by, updated_by)
        values (v_tenant, v_member, v_ev ->> 'key', v_ch, (v_ev ->> v_ch)::boolean, v_member, v_member)
        on conflict (tenant_id, member_id, event_kind_id, channel_id) where deleted_at is null and member_id is not null
        do update set enabled = excluded.enabled, updated_at = now(), updated_by = v_member;
      end if;
    end loop;
  end loop;
  return app.me_notify_read(v_tenant);
end $$;
revoke all on function app.me_notify_update(uuid, jsonb) from public;
grant execute on function app.me_notify_update(uuid, jsonb) to kaname_app;
