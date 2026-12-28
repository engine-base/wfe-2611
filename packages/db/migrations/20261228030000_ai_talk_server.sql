-- 20261228030000 ChatGPT をサーバーの側で動かす（K-1952・Kaname の中のチケット DEV-7・関門 C2）
--   決め（2026-12-28 決める人）：ChatGPT は、連携した人の ChatGPT のプランで Kaname の中（会話）で動く。呼んで結果を返す係はサーバーの側に置く。
--   bridge_jobs.runner：その仕事を動かすのは PC（pc・今までどおり）かサーバー（server）か。サーバーの仕事は最初から running で作る
--     （PC の取る口 app.bridge_take_job は queued だけを取るので、PC には渡らない）。
--   app.bridge_sweep_orphans_inner：PC が止まった時の掃除から、サーバーの仕事を外す（PC が動かしていない仕事を PC の都合で止めない）。
--   app.clone_talk_say_with(人, 会話, 字, 提供元)：提供元が chatgpt なら PC を求めず、連携（app.ai_links）を求める。
--     答え { conversation_id, job_id, message_id, runner }／{ error: not_found｜kind_mismatch｜no_link｜too_many｜no_pc }
--   app.ai_talk_take(人, 仕事) → { secret_ref, messages: [{ role, text }] }／null（その人のサーバーの仕事でない・もう動いていない）
--   app.ai_talk_finish(人, 仕事, 答え, 止まった訳) → 'done'｜'stopped'｜'cancelled'／null。止めるが押されていたら答えを書かない
--   app.ai_link_swap_ref(人, 提供元, 前の参照, 新しい参照) → boolean（token を更新した時に参照を替える。前の参照が今の行と同じ時だけ）
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形

alter table bridge_jobs add column if not exists runner text not null default 'pc';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bridge_jobs_runner_check') then
    alter table bridge_jobs add constraint bridge_jobs_runner_check check (runner in ('pc', 'server')) not valid;
  end if;
end $$;
alter table bridge_jobs validate constraint bridge_jobs_runner_check;

-- PC が止まった時の掃除：本体は 0092 のまま、サーバーの仕事（runner = 'server'）だけ外す
create or replace function app.bridge_sweep_orphans_inner(p_session uuid) returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_member uuid; n int := 0; g record; r action_runs%rowtype;
begin
  select s.member_id into v_member from sessions s where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null;
  if v_member is null then return 0; end if;
  for g in
    update bridge_jobs bj set state_id = 'stopped', finished_at = now(), partial = null,
           stopped_reason = case when bj.kind = 'ticket' then 'PC の Kaname Bridge が途中で止まったので、ここで止まりました。Bridge を開き直してから、もう一度「AI に任せる」を押してください'
                                 else 'PC の Bridge が途中で止まったので、ここで止まりました。続けるなら「続けて」と送ってください' end
     where bj.state_id in ('running', 'asking') and bj.deleted_at is null and bj.runner = 'pc'
       and (bj.taken_session_id = p_session
            or (bj.taken_session_id is null and bj.member_id in (select app.account_members(v_member))))
    returning bj.id, bj.tenant_id, bj.conversation_id, bj.agent_session_id, bj.stopped_reason, bj.kind
  loop
    n := n + 1;
    if g.conversation_id is not null then
      if g.agent_session_id is not null then
        update conversations c set agent_session_id = g.agent_session_id, updated_at = now() where c.id = g.conversation_id;
      end if;
      insert into messages (tenant_id, conversation_id, body, kind, job_id) values (g.tenant_id, g.conversation_id, g.stopped_reason, 'stopped', g.id);
    end if;
    if g.kind = 'ticket' then
      select * into r from action_runs where bridge_job_id = g.id order by created_at desc limit 1;
      if r.id is not null and r.status_id in ('queued', 'running', 'asking') then
        update action_runs set status_id = 'stopped', error_summary = g.stopped_reason, finished_at = now() where id = r.id;
        if r.phase = 'make' then
          perform app.ticket_stage_to(r.ticket_id, 'doing', r.created_by);
          update tickets set delegated_to_clone = false where id = r.ticket_id;
        end if;
        perform app.ticket_system_line(r.ticket_id, r.created_by,
                                       app.member_name(r.created_by) || 'のAI はここで止まりました（PC の Bridge が途中で止まりました）');
      end if;
    end if;
  end loop;
  return n;
end $$;
revoke all on function app.bridge_sweep_orphans_inner(uuid) from public, kaname_app;

create or replace function app.clone_talk_say_with(p_member uuid, p_conv uuid, p_text text, p_provider text)
returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare c conversations%rowtype; v jsonb; v_tenant uuid; v_scope uuid; v_job uuid; v_msg uuid; s record;
begin
  if coalesce(p_provider, 'claude') = 'claude' then
    v := app.clone_talk_say(p_member, p_conv, p_text);
    if v is null or v ? 'error' then return v; end if;
    return v || jsonb_build_object('runner', 'pc');
  end if;
  if p_provider <> 'chatgpt' then return jsonb_build_object('error', 'kind_mismatch'); end if;

  select * into c from conversations
   where id = p_conv and owner_member_id = p_member and deleted_at is null
   for update;
  if c.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if c.talk_kind is distinct from 'clone' then return jsonb_build_object('error', 'kind_mismatch'); end if;
  if not exists (select 1 from app.ai_links l where l.member_id = p_member and l.provider = 'chatgpt') then
    return jsonb_build_object('error', 'no_link');
  end if;
  -- 5 分を過ぎても動いたままのサーバーの仕事は、答えが返らなかった物：ここで止める（次の言葉を受けられるようにする）
  for s in
    update bridge_jobs j set state_id = 'stopped', finished_at = now(), partial = null,
           stopped_reason = 'ChatGPT の答えが返らなかったので、ここで止まりました。もう一度送ってください'
     where j.conversation_id = p_conv and j.runner = 'server' and j.state_id = 'running' and j.deleted_at is null
       and j.started_at < now() - interval '5 minutes'
    returning j.id, j.tenant_id, j.stopped_reason
  loop
    insert into messages (tenant_id, conversation_id, body, kind, job_id) values (s.tenant_id, p_conv, s.stopped_reason, 'stopped', s.id);
  end loop;
  if exists (select 1 from bridge_jobs j where j.conversation_id = p_conv and j.deleted_at is null
              and j.state_id in ('queued', 'running', 'asking')) then
    return jsonb_build_object('error', 'too_many');
  end if;

  select tenant_id, scope_id into v_tenant, v_scope from members where id = p_member;
  insert into messages (tenant_id, conversation_id, sender_member_id, body, kind)
    values (v_tenant, p_conv, p_member, p_text, 'human')
    returning id into v_msg;
  update conversations set title = left(regexp_replace(p_text, '\s+', ' ', 'g'), 40), updated_at = now()
   where id = p_conv and title is null;
  update conversations set updated_at = now() where id = p_conv;
  insert into bridge_jobs (tenant_id, scope_id, member_id, conversation_id, prompt, created_by, state_id, started_at, runner)
    values (v_tenant, v_scope, p_member, p_conv, p_text, p_member, 'running', now(), 'server')
    returning id into v_job;
  update messages set job_id = v_job where id = v_msg;
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (v_tenant, p_member, 'member', 'clone_talk.say', 'conversations', p_conv::text, 'C2',
            jsonb_build_object('job_id', v_job, 'provider', 'chatgpt'), p_member);
  return jsonb_build_object('conversation_id', p_conv, 'job_id', v_job, 'message_id', v_msg, 'runner', 'server');
end $$;
revoke all on function app.clone_talk_say_with(uuid, uuid, text, text) from public;
grant execute on function app.clone_talk_say_with(uuid, uuid, text, text) to kaname_app;

create or replace function app.ai_talk_take(p_member uuid, p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare j bridge_jobs%rowtype; v_ref text; v_msgs jsonb;
begin
  select * into j from bridge_jobs
   where id = p_job and member_id = p_member and runner = 'server' and state_id = 'running' and deleted_at is null;
  if j.id is null or j.conversation_id is null then return null; end if;
  select l.secret_ref into v_ref from app.ai_links l where l.member_id = p_member and l.provider = 'chatgpt';
  if v_ref is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('role', case when x.kind = 'human' then 'user' else 'assistant' end,
                                               'text', left(x.body, 60000)) order by x.created_at, x.id), '[]'::jsonb)
    into v_msgs
    from (select m.id, m.kind, m.body, m.created_at from messages m
           where m.conversation_id = j.conversation_id and m.deleted_at is null and m.kind in ('human', 'ai')
           order by m.created_at desc, m.id desc limit 40) x;
  return jsonb_build_object('secret_ref', v_ref, 'messages', v_msgs, 'stop', j.stop_requested_at is not null);
end $$;
revoke all on function app.ai_talk_take(uuid, uuid) from public;
grant execute on function app.ai_talk_take(uuid, uuid) to kaname_app;

create or replace function app.ai_talk_finish(p_member uuid, p_job uuid, p_text text, p_why text) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare j bridge_jobs%rowtype; v_state text; v_why text;
begin
  select * into j from bridge_jobs
   where id = p_job and member_id = p_member and runner = 'server' and deleted_at is null
   for update;
  if j.id is null or j.state_id <> 'running' then return null; end if;
  if j.stop_requested_at is not null then
    v_state := 'cancelled';
  elsif coalesce(btrim(p_text), '') <> '' then
    v_state := 'done';
    insert into messages (tenant_id, conversation_id, body, kind, job_id)
      values (j.tenant_id, j.conversation_id, left(p_text, 200000), 'ai', j.id);
  else
    v_state := 'stopped';
    v_why := coalesce(nullif(btrim(p_why), ''), 'ChatGPT の答えを受け取れなかったので、ここで止まりました。もう一度送ってください');
    insert into messages (tenant_id, conversation_id, body, kind, job_id)
      values (j.tenant_id, j.conversation_id, left(v_why, 2000), 'stopped', j.id);
  end if;
  update bridge_jobs set state_id = v_state, finished_at = now(), partial = null,
         result = case when v_state = 'done' then left(p_text, 200000) end,
         stopped_reason = case when v_state = 'stopped' then left(v_why, 2000) end
   where id = j.id;
  update conversations set updated_at = now() where id = j.conversation_id;
  return v_state;
end $$;
revoke all on function app.ai_talk_finish(uuid, uuid, text, text) from public;
grant execute on function app.ai_talk_finish(uuid, uuid, text, text) to kaname_app;

create or replace function app.ai_link_swap_ref(p_member uuid, p_provider text, p_old text, p_new text) returns boolean
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare n int;
begin
  if p_new is null or length(btrim(p_new)) = 0 then return false; end if;
  update app.ai_links set secret_ref = p_new, updated_at = now()
   where member_id = p_member and provider = p_provider and secret_ref = p_old;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function app.ai_link_swap_ref(uuid, text, text, text) from public;
grant execute on function app.ai_link_swap_ref(uuid, text, text, text) to kaname_app;
