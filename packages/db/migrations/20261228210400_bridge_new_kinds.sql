-- 20261228210400 Bridge の約束の版 7（K-2017・K-2019・D-201.1・関門 C2）
--   新しい種類の仕事（ledger_ai・task_letter・task_candidates・task_evening・task_digest）は、結果を返す口が前からの仕事と違う。
--   前の版の Bridge（6 以下）に渡すと、会話の答えとして返してしまい、案や下書きが出来ないまま仕事だけが終わる。だから 7 以上の PC にだけ渡す。
--   前からの種類（chat・ticket・login_check・client_request_draft）は今までどおり（下限は口の BRIDGE_PROTOCOL_MIN = 5 が見る）。
--   関数：
--     app.bridge_kind_ok(種類, 版)            その版の PC に渡してよい種類か（新しい種類の並びはここ 1 か所）
--     app.bridge_take_job_inner(PC, 止めるか, 版)  20261228040000（K-1959・いつも使う PC）の本体の写しに、選ぶ条件 ⑥ を 1 つ足す（いつも使う PC の条件は ⑦）。引数が増えるので前の形は消す
--     app.bridge_take_job(PC, 止めるか, 版)   口が呼ぶ形。2 つの引数の形は残す（版を渡さない＝新しい種類は渡さない。前の版の API が動いている間も壊れない）
--     app.bridge_take_gate                     20261206100000 の本体の写し。渡せない仕事だけが待つ PC に、10 分ごとの確かめ（AI を 1 回動かす）を作らない
--     app.bridge_needs_update(PC, 版)         渡せない新しい仕事が待っていて、代わりに受け取れる生きた PC も無い → 真（口が「入れ直してください」E-CONN-012 を出す）
--   中に begin／commit を書かない。もう一度当てても誤りにならない形

create or replace function app.bridge_kind_ok(p_kind text, p_protocol int) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select coalesce(p_protocol, 0) >= 7
      or p_kind not in ('ledger_ai', 'task_letter', 'task_candidates', 'task_evening', 'task_digest')
$$;
revoke all on function app.bridge_kind_ok(text, int) from public;

-- 消す訳：K-2017（引数に版を足す。前の形を残すと、中身が 2 つになり片方だけが直る）
drop function if exists app.bridge_take_job_inner(uuid, boolean);
create or replace function app.bridge_take_job_inner(p_session uuid, p_hold_execute boolean, p_protocol int)
returns table (job_id uuid, prompt text, agent_session_id text, conversation_id uuid,
               permission_mode text, model text, effort text, tools text[], allowed_tools text[], attachments jsonb,
               kind text, credential_id uuid, ticket_id uuid, phase text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare v_member uuid; v_job uuid; v_primary uuid; v_primary_live boolean := false; v_primary_protocol int;
begin
  select s.member_id into v_member from sessions s where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null;
  if v_member is null then return; end if;
  v_primary := app.pc_primary_chosen(v_member);
  if v_primary is not null then
    select coalesce(s.alive_at is not null and s.last_seen_at > now() - interval '75 seconds', false), s.bridge_protocol
      into v_primary_live, v_primary_protocol from sessions s where s.id = v_primary;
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
     -- ⑥ 新しい種類の仕事（K-2017・K-2019）は、答えの返し方を知っている版（7 以上）の PC にだけ渡す。前からの種類は版を見ない（下限は口が見る）
     and app.bridge_kind_ok(x.kind, p_protocol)
     -- ⑦ いつも使う PC を選んでいる人の、宛先の無い仕事（K-1959）：その PC が生きている間は、その PC だけが受け取る。
     --    承認の後の実行は、その PC が閉じていてもほかの PC に渡さない。続きの記録を持つ PC（resume_session_id）は受け取れる。
     --    いつも使う PC の版が古くてその種類を受け取れない時は、受け取れるほかの PC に渡す（待ったままにしない）
     and (x.target_session_id is not null or x.resume_session_id = p_session
          or v_primary is null or v_primary = p_session
          or (not (coalesce(v_primary_live, false) and app.bridge_kind_ok(x.kind, v_primary_protocol))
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
end $$;
revoke all on function app.bridge_take_job_inner(uuid, boolean, int) from public, kaname_app;

create or replace function app.bridge_take_job(p_session uuid, p_hold_execute boolean, p_protocol int)
returns table (job_id uuid, prompt text, agent_session_id text, conversation_id uuid,
               permission_mode text, model text, effort text, tools text[], allowed_tools text[], attachments jsonb,
               kind text, credential_id uuid, ticket_id uuid, phase text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return query select * from app.bridge_take_job_inner(p_session, p_hold_execute, p_protocol);
end $$;
revoke all on function app.bridge_take_job(uuid, boolean, int) from public;
grant execute on function app.bridge_take_job(uuid, boolean, int) to kaname_app;

create or replace function app.bridge_take_job(p_session uuid, p_hold_execute boolean default false)
returns table (job_id uuid, prompt text, agent_session_id text, conversation_id uuid,
               permission_mode text, model text, effort text, tools text[], allowed_tools text[], attachments jsonb,
               kind text, credential_id uuid, ticket_id uuid, phase text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return query select * from app.bridge_take_job_inner(p_session, p_hold_execute, null);
end $$;
revoke all on function app.bridge_take_job(uuid, boolean) from public;
grant execute on function app.bridge_take_job(uuid, boolean) to kaname_app;

create or replace function app.bridge_take_gate(p_session uuid, p_challenge text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype;
begin
  select * into s from sessions
   where id = p_session and kind_id = 'bridge' and revoked_at is null and deleted_at is null for update;
  if not found or coalesce(s.bridge_protocol, 0) < 6 then return null; end if;
  if s.probe_state = 'failed' then return jsonb_build_object('result', 'held'); end if;
  if s.verified_at > now() - interval '10 minutes' then return null; end if;
  if not exists (select 1 from bridge_jobs j
                  where j.member_id in (select app.account_members(s.member_id))
                    and j.state_id = 'queued' and j.deleted_at is null
                    and app.bridge_kind_ok(j.kind, s.bridge_protocol)) then
    return null;
  end if;
  if s.probe_state = 'pending' and s.probe_asked_at > now() - interval '180 seconds' then
    return jsonb_build_object('result', 'probe', 'id', s.probe_id, 'challenge', s.probe_challenge);
  end if;
  update sessions set probe_id = gen_random_uuid(), probe_challenge = p_challenge, probe_state = 'pending',
         probe_asked_at = now(), probe_done_at = null, probe_code = null, probe_detail = null
   where id = p_session
   returning * into s;
  return jsonb_build_object('result', 'probe', 'id', s.probe_id, 'challenge', s.probe_challenge);
end $$;
revoke all on function app.bridge_take_gate(uuid, text) from public;
grant execute on function app.bridge_take_gate(uuid, text) to kaname_app;

create or replace function app.bridge_needs_update(p_session uuid, p_protocol int) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(p_protocol, 0) < 7 and exists (
    select 1 from sessions s
     where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
       and exists (select 1 from bridge_jobs j
                    where j.member_id in (select app.account_members(s.member_id))
                      and j.state_id = 'queued' and j.deleted_at is null
                      and (j.target_session_id is null or j.target_session_id = s.id)
                      and not app.bridge_kind_ok(j.kind, p_protocol))
       and not exists (select 1 from sessions o
                        where o.member_id in (select app.account_members(s.member_id)) and o.id <> s.id
                          and o.kind_id = 'bridge' and o.revoked_at is null and o.deleted_at is null
                          and coalesce(o.bridge_protocol, 0) >= 7 and o.last_seen_at > now() - interval '75 seconds'))
$$;
revoke all on function app.bridge_needs_update(uuid, int) from public;
grant execute on function app.bridge_needs_update(uuid, int) to kaname_app;
