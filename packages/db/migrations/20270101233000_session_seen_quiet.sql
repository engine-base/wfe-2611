-- K-2072：ログインの見張りが、直前に進めた「最後に見た時刻」を書き直さないようにする。
-- 前は、読むだけの要求でも毎回 sessions の行を書いた。画面を開くと同じセッションの要求が何本も並ぶので、
--   同じ行の錠と書き出しを 1 本ずつ順番に待つ（手元の Postgres 17・6 本同時で 1 本 27.6 ms。書かない形は 0.1 ms）。
-- 変えたのは最後の update の where だけ。閉じる判定（操作が無い・最長・国・端末）・記録・答えは 0083 と同じ。
--   最後に見た時刻のずれは 1 秒まで。初めての国・端末・IP と、替わった IP は今までどおりすぐ書く。

create or replace function app.session_check(p_auth_session_id text, p_country text, p_device text, p_ip text)
returns table (session_id uuid, member_id uuid, tenant_id uuid)
language plpgsql security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare s record; idle_h int; max_d int; why text;
begin
  select x.*, t.session_idle_hours, t.session_max_days into s
  from sessions x join members m on m.id = x.member_id join tenants t on t.id = x.tenant_id
  where x.auth_session_id = p_auth_session_id and x.revoked_at is null and m.deleted_at is null;
  if not found then return; end if;
  idle_h := coalesce(s.session_idle_hours, 12); max_d := coalesce(s.session_max_days, 7);
  -- 時間で切るのは画面のセッションだけ。PC に常駐する Bridge は時間では切らない（D-128.121）
  if s.kind_id <> 'bridge' and s.last_seen_at < now() - make_interval(hours => idle_h) then why := 'idle';
  elsif s.kind_id <> 'bridge' and s.issued_at < now() - make_interval(days => max_d) then why := 'max_age';
  elsif p_country is not null and s.country is not null and upper(p_country) <> s.country then why := 'country_changed';
  elsif p_device is not null and s.device is not null and p_device <> s.device then why := 'device_changed';
  end if;
  if why is not null then
    update sessions set revoked_at = now(), revoke_reason_id = why where id = s.id;
    if why in ('country_changed', 'device_changed') then
      insert into security_events (tenant_id, kind_id, member_id, ip_region, detail, occurred_at)
      values (s.tenant_id, 'suspicious_connection', s.member_id, p_country,
              jsonb_build_object('reason', why, 'from_country', s.country, 'to_country', upper(p_country), 'from_device', s.device, 'to_device', p_device), now());
    end if;
    return;
  end if;
  if p_ip is not null and s.last_ip is not null and p_ip <> s.last_ip then
    insert into security_events (tenant_id, kind_id, member_id, ip_region, detail, occurred_at)
    values (s.tenant_id, 'ip_changed', s.member_id, coalesce(upper(p_country), s.country), jsonb_build_object('from_ip', s.last_ip, 'to_ip', p_ip), now());
  end if;
  -- 直前の 1 秒に進めてあり、ほかの欄も替わらなければ書かない（K-2072）。画面を開くと同じセッションの要求が何本も並び、
  --   毎回書くと、同じ行の錠と書き出しを 1 本ずつ順番に待つ。最後に見た時刻のずれは 1 秒まで
  update sessions set last_seen_at = now(),
                      last_ip = coalesce(p_ip, last_ip),
                      country = coalesce(country, upper(p_country)),
                      device = coalesce(device, p_device)
  where id = s.id
    and (last_seen_at is null or last_seen_at < now() - interval '1 second'
         or (p_ip is not null and last_ip is distinct from p_ip)
         or (country is null and p_country is not null)
         or (device is null and p_device is not null));
  session_id := s.id; member_id := s.member_id; tenant_id := s.tenant_id;
  return next;
end $$;
