-- 20261228040000 PC と使った量の設定（K-1959・Kaname の中のチケット DEV-87）
--
-- app.pc_settings：人ごとの設定。知らせる割合（notify_at_percent。null＝知らせない・行が無ければ 80）と、いつも使う PC（primary_session_id）。
--   PC も使った量の枠もアカウントの物（D-128.137）なので、同じログインの人（app.account_members）の行のうち、いちばん新しい 1 行をそのアカウントの設定として読む。
--   アプリの役は直に触れない（前例 app.ai_links）。
-- 関数（security definer・public から外し kaname_app に渡す）：
--   app.pc_notify_at(人) → integer か null（知らせない）
--   app.pc_primary_chosen(人) → 選んだ PC（外した・消した PC は null）／ app.pc_primary_of(人) → 選んだ PC。選んでいなくて 1 台だけならその PC（一覧の札）
--   app.pc_settings_set(人, 変える欄) → 今の設定 { notify_at_percent, primary_device_id }／自分のアカウントの PC でなければ { error: 'not_found' }（何も変えない）
--   app.usage_notify_near(会社, 人, 窓, 割合, 戻る時刻)：割合が知らせる割合以上なら鈴に 1 行。同じ窓・同じ戻る時刻・同じ割合の設定では 1 回だけ
-- 直す関数（今の本体に、印を付けた所だけを足した）：
--   app.bridge_devices（always_use）・app.bridge_progress（limit で知らせる）・app.bridge_take_job_inner（⑥ いつも使う PC）
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形

create table if not exists app.pc_settings (
  member_id uuid primary key references members(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  notify_at_percent integer default 80,
  primary_session_id uuid references sessions(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint pc_settings_notify_check check (notify_at_percent is null or notify_at_percent between 1 and 100)
);
create index if not exists pc_settings_primary_idx on app.pc_settings (primary_session_id);
revoke all on app.pc_settings from kaname_app;

create or replace function app.pc_notify_at(p_member uuid) returns integer
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case when s.member_id is null then 80 else s.notify_at_percent end
    from (select 1) one
    left join lateral (
      select p.member_id, p.notify_at_percent from app.pc_settings p
       where p.member_id in (select app.account_members(p_member))
       order by p.updated_at desc, p.member_id limit 1
    ) s on true
$$;
revoke all on function app.pc_notify_at(uuid) from public;
grant execute on function app.pc_notify_at(uuid) to kaname_app;

create or replace function app.pc_primary_chosen(p_member uuid) returns uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select s.id
    from (select p.primary_session_id from app.pc_settings p
           where p.member_id in (select app.account_members(p_member))
           order by p.updated_at desc, p.member_id limit 1) c
    join sessions s on s.id = c.primary_session_id
   where s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
     and s.member_id in (select app.account_members(p_member))
$$;
revoke all on function app.pc_primary_chosen(uuid) from public;
grant execute on function app.pc_primary_chosen(uuid) to kaname_app;

create or replace function app.pc_primary_of(p_member uuid) returns uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(app.pc_primary_chosen(p_member),
                  (select (array_agg(s.id))[1] from sessions s
                    where s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
                      and s.member_id in (select app.account_members(p_member))
                   having count(*) = 1))
$$;
revoke all on function app.pc_primary_of(uuid) from public;
grant execute on function app.pc_primary_of(uuid) to kaname_app;

create or replace function app.pc_settings_set(p_member uuid, p_change jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid;
  v_notify integer;
  v_primary uuid;
begin
  select m.tenant_id into v_tenant from members m where m.id = p_member and m.deleted_at is null;
  if v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  -- 同じアカウントの 2 つの変更は順に（片方の欄を消し合わない）
  perform pg_advisory_xact_lock(hashtextextended('pc_settings:' || (select min(x::text) from app.account_members(p_member) x), 0));
  v_notify := app.pc_notify_at(p_member);
  v_primary := app.pc_primary_chosen(p_member);
  if p_change ? 'notify_at_percent' then
    v_notify := (p_change->>'notify_at_percent')::integer;
  end if;
  if p_change ? 'primary_device_id' then
    v_primary := (p_change->>'primary_device_id')::uuid;
    if v_primary is not null and not exists (
      select 1 from sessions s where s.id = v_primary and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
         and s.member_id in (select app.account_members(p_member))) then
      return jsonb_build_object('error', 'not_found');
    end if;
  end if;
  insert into app.pc_settings (member_id, tenant_id, notify_at_percent, primary_session_id, updated_at)
  values (p_member, v_tenant, v_notify, v_primary, clock_timestamp())
  on conflict (member_id) do update
     set notify_at_percent = excluded.notify_at_percent, primary_session_id = excluded.primary_session_id, updated_at = excluded.updated_at;
  return jsonb_build_object('notify_at_percent', v_notify, 'primary_device_id', v_primary);
end $$;
revoke all on function app.pc_settings_set(uuid, jsonb) from public;
grant execute on function app.pc_settings_set(uuid, jsonb) to kaname_app;

create or replace function app.usage_notify_near(p_tenant uuid, p_member uuid, p_window text, p_utilization numeric, p_resets timestamptz) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_at integer;
  v_key text;
begin
  if p_window is null or p_window not in ('five_hour', 'week') or p_utilization is null then return; end if;
  if p_resets is not null and p_resets <= now() then return; end if;
  v_at := app.pc_notify_at(p_member);
  if v_at is null or p_utilization * 100 < v_at then return; end if;
  -- 戻る時刻が無い報告は、日ごとに 1 回
  v_key := 'usage.near:' || p_window || ':' || v_at || ':'
           || coalesce(extract(epoch from date_trunc('minute', p_resets))::bigint::text, to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD'));
  perform pg_advisory_xact_lock(hashtextextended(v_key || (select min(x::text) from app.account_members(p_member) x), 0));
  if exists (select 1 from notifications n where n.member_id in (select app.account_members(p_member)) and n.dedupe_key = v_key) then return; end if;
  insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key)
  values (p_tenant, p_member, 'inapp', 'usage.near',
          jsonb_build_object('window', p_window, 'percent', round(p_utilization * 100), 'notify_at_percent', v_at, 'resets_at', p_resets), v_key);
end $$;
revoke all on function app.usage_notify_near(uuid, uuid, text, numeric, timestamptz) from public;

-- PC の一覧：いつも使う PC の印 always_use を足す
CREATE OR REPLACE FUNCTION app.bridge_devices(p_member uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'device_label', s.device_label,
      'state', case when s.alive_at is null then 'waiting' when s.last_seen_at > now() - interval '75 seconds' then 'live' else 'asleep' end,
      'last_seen_at', case when s.alive_at is null then null else s.last_seen_at end,
      'connected_at', s.issued_at, 'version', s.bridge_version,
      'health', coalesce(s.health, '[]'::jsonb), 'health_at', s.health_at, 'browser', s.browser, 'revoke_reason', null,
      'always_use', coalesce(s.id = app.pc_primary_of(p_member), false),
      'usable', case
        when s.alive_at is null then 'waiting'
        when not coalesce(s.last_seen_at > now() - interval '75 seconds', false) then 'lost'
        when coalesce(s.bridge_protocol, 0) < 6 then 'old'
        when s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then 'checking'
        when s.probe_state in ('pending', 'failed') then 'failed'
        when s.probe_state = 'ok' then 'ready'
        else 'checking' end,
      'verified_at', s.verified_at,
      'protocol', s.bridge_protocol,
      'probe', case when s.probe_id is null then null else jsonb_build_object(
        'state', case
          when s.probe_state = 'ok' then 'ready'
          when s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then 'checking'
          else 'failed' end,
        'asked_at', s.probe_asked_at,
        'done_at', s.probe_done_at,
        'code', case
          when s.probe_state = 'pending' and s.probe_asked_at <= now() - interval '180 seconds' then 'E-CONN-022'
          when s.probe_state = 'failed' then s.probe_code
          else null end,
        'detail', case when s.probe_state = 'failed' then s.probe_detail else null end) end
    ) order by s.last_seen_at desc), '[]'::jsonb)
  from sessions s
  where s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
    and s.member_id in (select app.account_members(p_member))
$function$;

-- 途中経過：枠の知らせ（limit）で、知らせる割合を超えたら鈴に出す
CREATE OR REPLACE FUNCTION app.bridge_progress(p_session uuid, p_job uuid, p_seq integer, p_kind text, p_payload jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
declare j bridge_jobs%rowtype; w jsonb;
begin
  select * into j from bridge_jobs where id = app.bridge_job_of(p_session, p_job) and state_id in ('running', 'asking');
  if j.id is null then return false; end if;
  if p_kind not in ('init', 'progress', 'tool', 'usage', 'status', 'plan', 'limit', 'reply', 'blocked', 'notice') then
    raise exception '途中経過は init／progress／tool／usage／status／plan／limit／reply／blocked／notice';
  end if;
  insert into bridge_job_events (tenant_id, scope_id, member_id, job_id, kind, seq, payload)
    values (j.tenant_id, j.scope_id, j.member_id, j.id, p_kind, coalesce(p_seq, 0), coalesce(p_payload, '{}'::jsonb));
  if p_kind = 'init' and j.model is null and (p_payload->>'model') ~ '^[A-Za-z0-9.-]{1,60}$' then
    update sessions set cli_model = p_payload->>'model' where id = p_session and cli_model is distinct from (p_payload->>'model');
  end if;
  if p_kind = 'init' and (p_payload->>'agent_session_id') is not null then
    update bridge_jobs set agent_session_id = p_payload->>'agent_session_id' where id = j.id;
    if j.conversation_id is not null then
      update conversations set agent_session_id = p_payload->>'agent_session_id'
        where id = j.conversation_id and agent_session_id is distinct from (p_payload->>'agent_session_id');
    end if;
  elsif p_kind = 'limit' then
    for w in select * from jsonb_array_elements(coalesce(p_payload->'windows', '[]'::jsonb)) loop
      update agent_usage_snapshots set utilization = (w->>'utilization')::numeric, resets_at = to_timestamp((w->>'resets_at')::double precision), observed_at = now()
        where member_id = j.member_id and window_id = w->>'window' and deleted_at is null;
      if not found then
        insert into agent_usage_snapshots (tenant_id, member_id, window_id, utilization, resets_at, observed_at, created_by)
          values (j.tenant_id, j.member_id, w->>'window', (w->>'utilization')::numeric, to_timestamp((w->>'resets_at')::double precision), now(), j.member_id);
      end if;
      perform app.usage_notify_near(j.tenant_id, j.member_id, w->>'window', (w->>'utilization')::numeric, to_timestamp((w->>'resets_at')::double precision));
    end loop;
  elsif p_kind = 'blocked' then
    insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
      values (j.tenant_id, j.member_id, 'bridge', 'agent.blocked', 'bridge_job', j.id::text, 'C1',
              jsonb_build_object('tool', left(coalesce(p_payload->>'tool', ''), 80), 'domain', left(coalesce(p_payload->>'domain', ''), 200),
                                 'service', left(coalesce(p_payload->>'service', ''), 120), 'target', left(coalesce(p_payload->>'target', ''), 300)), j.member_id);
  elsif p_kind = 'notice' and j.conversation_id is not null then
    if coalesce(trim(p_payload->>'text'), '') <> ''
       and not exists (select 1 from messages m where m.job_id = j.id and m.kind = 'note' and m.body = left(p_payload->>'text', 400) and m.deleted_at is null) then
      insert into messages (tenant_id, conversation_id, body, kind, job_id)
        values (j.tenant_id, j.conversation_id, left(p_payload->>'text', 400), 'note', j.id);
    end if;
  elsif p_kind = 'reply' and j.conversation_id is not null
        and not exists (select 1 from messages m where m.job_id = j.id and m.kind = 'ai' and m.deleted_at is null and btrim(m.body) = btrim(coalesce(p_payload->>'text', ''))) then
    insert into messages (tenant_id, conversation_id, body, kind, job_id)
      values (j.tenant_id, j.conversation_id, left(coalesce(p_payload->>'text', ''), 200000), 'ai', j.id);
    update bridge_jobs set partial = null where id = j.id;
  end if;
  return true;
end $function$;

-- 会話の使用量の案内（app.agent_usage）にも、知らせる割合 near_at（0〜1・null＝知らせない）を添える
create or replace function app.agent_usage(p_member uuid) returns jsonb
language sql security definer set search_path = public, app as $$
  select coalesce(jsonb_object_agg(u.window_id, jsonb_build_object('utilization', u.utilization, 'resets_at', u.resets_at, 'observed_at', u.observed_at,
                                                                   'near_at', app.pc_notify_at(p_member) / 100.0)), '{}'::jsonb)
    from agent_usage_snapshots u where u.member_id = p_member and u.deleted_at is null and u.window_id is not null
$$;

-- 仕事を受け取る：⑥ いつも使う PC を先にする
CREATE OR REPLACE FUNCTION app.bridge_take_job_inner(p_session uuid, p_hold_execute boolean DEFAULT false)
 RETURNS TABLE(job_id uuid, prompt text, agent_session_id text, conversation_id uuid, permission_mode text, model text, effort text, tools text[], allowed_tools text[], attachments jsonb, kind text, credential_id uuid, ticket_id uuid, phase text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
#variable_conflict use_column
declare v_member uuid; v_job uuid; v_primary uuid; v_primary_live boolean := false;
begin
  select s.member_id into v_member from sessions s where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null;
  if v_member is null then return; end if;
  v_primary := app.pc_primary_chosen(v_member);
  if v_primary is not null then
    select coalesce(s.alive_at is not null and s.last_seen_at > now() - interval '75 seconds', false) into v_primary_live from sessions s where s.id = v_primary;
  end if;
  select x.id into v_job from bridge_jobs x
   where x.member_id in (select app.account_members(v_member)) and x.state_id = 'queued' and x.deleted_at is null
     and not exists (select 1 from bridge_jobs y where y.conversation_id = x.conversation_id and y.state_id in ('running', 'asking') and y.deleted_at is null)
     -- ① 承認の後の実行は、24 時間以内に許され、チケットが消されていないものだけ
     and not exists (select 1 from action_runs ar
                      where ar.bridge_job_id = x.id and ar.phase = 'execute'
                        and not exists (select 1 from approvals ap join tickets tk on tk.id = ar.ticket_id
                                         where ap.id = ar.approval_id and ap.decision = 'approve'
                                           and ap.decided_at > now() - interval '24 hours' and tk.deleted_at is null))
     -- ③ 取る口の前の片付けが失敗した回（p_hold_execute）は、承認の後の実行を 1 つも選ばない（0099）
     and not (coalesce(p_hold_execute, false)
              and exists (select 1 from action_runs ar where ar.bridge_job_id = x.id and ar.phase = 'execute'))
     -- ④ 宛先の PC が決まっている仕事は、その PC だけが受け取る（K-365）。宛先の無い仕事は今までどおり
     and (x.target_session_id is null or x.target_session_id = p_session)
     -- ⑤ 片付けで 1 件だけ例外になった仕事（印の付いた仕事）は渡さない（K-1190）。印は片付けが通った回に消える
     and x.sweep_failed_at is null
     -- ⑥ いつも使う PC を選んでいる人の、宛先の無い仕事（K-1959）：その PC が生きている間は、その PC だけが受け取る。
     --    承認の後の実行は、その PC が閉じていてもほかの PC に渡さない（実行待ちのまま、開いたら動く）。続きの記録を持つ PC（resume_session_id）は今までどおり受け取れる
     and (x.target_session_id is not null or x.resume_session_id = p_session
          or v_primary is null or v_primary = p_session
          or (not v_primary_live
              and not exists (select 1 from action_runs ar where ar.bridge_job_id = x.id and ar.phase = 'execute')))
   order by x.created_at limit 1 for update skip locked;
  if v_job is null then return; end if;
  update bridge_jobs j set state_id = 'running', started_at = now(), taken_session_id = p_session,
         agent_session_id = coalesce(j.agent_session_id, (select c.agent_session_id from conversations c where c.id = j.conversation_id))
   where j.id = v_job;
  -- チケットの仕事の会話の続きは、同じ人が同じ PC で任せたときだけ（D-129.46）。その番号を出した前の仕事を受け取った PC が違えば、新しい会話で始める
  update bridge_jobs j set agent_session_id = null
   where j.id = v_job and j.kind = 'ticket' and j.agent_session_id is not null and j.resume_session_id is null
     and (select ar.phase from action_runs ar where ar.bridge_job_id = j.id order by ar.created_at desc limit 1) = 'make'   -- 承認の後の実行（K-63 が積む）は行のまま渡す（D-128.176・K62-API-049）
     and not exists (select 1 from bridge_jobs j2
                      where j2.id <> j.id and j2.kind = 'ticket' and j2.agent_session_id = j.agent_session_id
                        and j2.taken_session_id = p_session);
  update action_runs r set status_id = 'running', started_at = coalesce(r.started_at, now())
   where r.bridge_job_id = v_job and r.status_id = 'queued';
  update credentials c set login_check_state = 'running', login_check_at = now()
   where c.id = (select j.credential_id from bridge_jobs j where j.id = v_job and j.kind = 'login_check') and c.login_check_state = 'pending';
  return query
    select j.id, j.prompt,
           -- ② 続きの記録を持つ PC が決まっている仕事は、その PC が取ったときだけ続きを渡す（行の値は残す）
           case when j.resume_session_id is null or j.resume_session_id = p_session then j.agent_session_id end,
           j.conversation_id, j.permission_mode, j.model, j.effort, j.tools,
           coalesce((select array_agg(r.tool || case when coalesce(r.target_pattern, '') = '' then '' else '(' || r.target_pattern || ')' end)
                       from permission_rules r where r.member_id = j.member_id and r.decision_id = 'allow' and r.revoked_at is null and r.deleted_at is null), '{}'),
           coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size))
                       from attachments a where a.id = any(coalesce(j.attachment_ids, '{}'))), '[]'::jsonb),
           j.kind, j.credential_id,
           (select ar.ticket_id from action_runs ar where ar.bridge_job_id = j.id order by ar.created_at desc limit 1),
           (select ar.phase from action_runs ar where ar.bridge_job_id = j.id order by ar.created_at desc limit 1)
      from bridge_jobs j where j.id = v_job;
end $function$;
