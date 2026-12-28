-- 20261229170000 会話の一覧を、星と言葉で絞る（K-2057・契約の口 listConversations の q・starred・D-213）
--
-- ① app.conversation_find(p_member, p_limit, p_after_at, p_after_id, p_kinds, p_starred, p_q)：会話の一覧の本体。
--    自分が持ち主で消していない会話を (updated_at, id) の新しい順に p_limit + 1 件。絞りと件数はどちらもここで決める（画面に出ている分だけで済ませない）。
--    p_kinds が null なら clone だけ（1 行は id・title・updated_at・last_text・starred）。在れば talk_kind と thread を足す（中身は K-2031 のまま）。
--    p_starred が true なら星の付いた会話だけ。
--    p_q は app.search_norm でそろえて（全角半角・大文字小文字・空白）、題・スレッドのチケットの番号と題・人と AI の行の本文に当てる。% _ は字として探す。
--      1 行に hit を足す：話した中身に当たれば、当たった所のまわり（前 12 字・続き 60 字）。題だけに当たれば null。
--      知らせ・記憶・AI の案の行は探さない。チケットが消してある・見られないスレッドは、番号と題では当てない。
-- ② app.conversation_list・app.conversation_list_kinds は ① を呼ぶだけにする（引数と権限は同じ・1 行に starred が付く）。
-- ③ app.conversation_view の conversation に starred を足す（ほかは 20261125023700 のまま）。
-- ④ 引き金 conversations_updated_at：星の付け外しでは updated_at を進めない（星を付けただけで会話が一番上へ動かないように）。
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.conversation_find(
  p_member uuid, p_limit int, p_after_at timestamptz, p_after_id uuid, p_kinds text[], p_starred boolean, p_q text
) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_rows jsonb;
  v_n int;
  v_max int := greatest(p_limit, 1);
  v_kinds text[] := coalesce(p_kinds, array['clone']);
  q text := nullif(trim(app.search_norm(p_q)), '');
  pat text;
begin
  pat := '%' || replace(replace(replace(coalesce(q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with picked as (
    select c.id, c.tenant_id, c.title, c.updated_at, c.talk_kind, c.ticket_id, c.starred_at
      from conversations c
     where c.owner_member_id = p_member
       and c.talk_kind = any(v_kinds)
       and c.talk_kind in ('clone', 'ticket')
       and c.deleted_at is null
       and (p_after_at is null or (c.updated_at, c.id) < (p_after_at, p_after_id))
       and (not coalesce(p_starred, false) or c.starred_at is not null)
       and (q is null
            or app.search_norm(coalesce(c.title, '新しい会話')) like pat
            or (c.talk_kind = 'ticket' and exists (
                  select 1 from tickets t
                   where t.id = c.ticket_id and t.tenant_id = c.tenant_id and t.deleted_at is null
                     and app.search_norm(coalesce(t.number, '') || ' ' || t.title) like pat
                     and app.ticket_draft_ok(t.draft_import_id, p_member)
                     and (t.scope_id = any(visible_scopes(p_member)) or t.assignee_member_id = p_member or app.ticket_involved(t.id, p_member))))
            or exists (select 1 from messages m
                        where m.conversation_id = c.id and m.deleted_at is null and m.kind in ('human', 'ai')
                          and app.search_norm(m.body) like pat))
     order by c.updated_at desc, c.id desc
     limit v_max + 1
  ), numbered as (
    select p.*, row_number() over (order by p.updated_at desc, p.id desc) as rn from picked p
  ), shaped as (
    select n.*,
           t.id as seen_ticket, t.number as t_number, t.title as t_title, t.completed_at as t_done
      from numbered n
      left join tickets t
        on n.talk_kind = 'ticket'
       and t.id = n.ticket_id
       and t.tenant_id = n.tenant_id
       and t.deleted_at is null
       and app.ticket_draft_ok(t.draft_import_id, p_member)
       and (t.scope_id = any(visible_scopes(p_member)) or t.assignee_member_id = p_member or app.ticket_involved(t.id, p_member))
  )
  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', s.id,
             'title', coalesce(s.title, '新しい会話'),
             'updated_at', s.updated_at,
             'last_text', (select left(m.body, 60) from messages m
                            where m.conversation_id = s.id and m.deleted_at is null and m.kind in ('human', 'ai')
                            order by m.created_at desc, m.id desc limit 1),
             'starred', s.starred_at is not null)
           || case when p_kinds is null then '{}'::jsonb else jsonb_build_object(
             'talk_kind', s.talk_kind,
             'thread', case when s.talk_kind = 'ticket' then jsonb_build_object(
               'ticket_id', s.ticket_id,
               'number', case when s.seen_ticket is null then null else nullif(s.t_number, '') end,
               'title', case when s.seen_ticket is null then null else s.t_title end,
               'mark', case
                 when s.seen_ticket is null then null
                 when s.t_done is not null then 'done'
                 when exists (select 1 from approvals a
                               where a.ticket_id = s.ticket_id and a.tenant_id = s.tenant_id
                                 and a.status_id = 'pending' and a.deleted_at is null) then 'approval'
                 when exists (select 1 from bridge_jobs j
                               where j.conversation_id = s.id and j.state_id in ('queued', 'running')) then 'working'
                 when (select m.kind from messages m
                        where m.conversation_id = s.id and m.deleted_at is null and m.kind not in ('note', 'memo')
                        order by m.created_at desc, m.id desc limit 1) = 'ai' then 'waiting_answer'
                 else null end) end) end
           || case when q is null then '{}'::jsonb else jsonb_build_object(
             -- 当たった所のまわり。そろえても長さが変わらない本文は書かれたとおりの字から、変わる本文はそろえた字から切る
             'hit', (select substr(case when length(x.norm) = length(x.body) then x.body else x.norm end,
                                   greatest(1, strpos(x.norm, q) - 12), least(strpos(x.norm, q) - 1, 12) + length(q) + 60)
                       from (select m.body, app.search_norm(m.body) as norm, m.created_at, m.id
                               from messages m
                              where m.conversation_id = s.id and m.deleted_at is null and m.kind in ('human', 'ai')
                                and app.search_norm(m.body) like pat
                              order by m.created_at desc, m.id desc limit 1) x)) end
           order by s.updated_at desc, s.id desc) filter (where s.rn <= v_max), '[]'::jsonb),
         count(*)
    into v_rows, v_n
    from shaped s;
  return jsonb_build_object('items', v_rows, 'has_more', v_n > v_max);
end $$;
revoke all on function app.conversation_find(uuid, int, timestamptz, uuid, text[], boolean, text) from public;
grant execute on function app.conversation_find(uuid, int, timestamptz, uuid, text[], boolean, text) to kaname_app;

create or replace function app.conversation_list(p_member uuid, p_limit int, p_after_at timestamptz, p_after_id uuid)
returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.conversation_find(p_member, p_limit, p_after_at, p_after_id, null, false, null)
$$;
revoke all on function app.conversation_list(uuid, int, timestamptz, uuid) from public;
grant execute on function app.conversation_list(uuid, int, timestamptz, uuid) to kaname_app;

create or replace function app.conversation_list_kinds(
  p_member uuid, p_limit int, p_after_at timestamptz, p_after_id uuid, p_kinds text[]
) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.conversation_find(p_member, p_limit, p_after_at, p_after_id, coalesce(p_kinds, '{}'::text[]), false, null)
$$;
revoke all on function app.conversation_list_kinds(uuid, int, timestamptz, uuid, text[]) from public;
grant execute on function app.conversation_list_kinds(uuid, int, timestamptz, uuid, text[]) to kaname_app;

create or replace function app.conversation_view(p_member uuid, p_conv uuid)
returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare c conversations%rowtype; v_msgs jsonb; v_state jsonb; w jsonb;
begin
  select * into c from conversations x where x.id = p_conv and x.owner_member_id = p_member and x.deleted_at is null;
  if c.id is null then return null; end if;
  v_msgs := app.conversation_messages(p_member, p_conv, null, null, 50);
  v_state := app.agent_state(p_member, p_conv);
  w := v_state->'work';
  return jsonb_build_object(
    'conversation', jsonb_build_object('id', c.id, 'title', coalesce(c.title, '新しい会話'), 'talk_kind', c.talk_kind,
                                       'ticket_id', c.ticket_id, 'updated_at', c.updated_at, 'starred', c.starred_at is not null),
    'messages', v_msgs->'messages',
    'has_more', v_msgs->'has_more',
    'running_job_id', v_state->'running_job_id',
    'work', case when w is null or jsonb_typeof(w) = 'null' then null else jsonb_build_object(
              'job_id', w->'job_id', 'state', w->'state', 'status', w->'status', 'partial', w->'partial',
              'elapsed_ms', w->'elapsed_ms', 'stopping', w->'stopping', 'last_at', w->'last_at') end,
    'stopped', case when jsonb_typeof(v_state->'stopped') = 'object'
                    then jsonb_build_object('job_id', v_state->'stopped'->'job_id', 'reason', v_state->'stopped'->'reason') end);
end $$;
revoke all on function app.conversation_view(uuid, uuid) from public;
grant execute on function app.conversation_view(uuid, uuid) to kaname_app;

drop trigger if exists conversations_updated_at on conversations;
create trigger conversations_updated_at before update on conversations
  for each row when (old.starred_at is not distinct from new.starred_at)
  execute function app.set_updated_at();
