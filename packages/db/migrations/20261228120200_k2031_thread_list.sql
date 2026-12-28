-- 20261228120200 会話の一覧にスレッドを並べる・承認待ちになった時にスレッドへ知らせの行（K-2031・契約の口 listConversations の kinds・D-153.16）
--
-- ① app.conversation_list_kinds(p_member, p_limit, p_after_at, p_after_id, p_kinds)：自分が持ち主で消していない会話のうち、
--    talk_kind が p_kinds（clone・ticket）の物を (updated_at, id) の新しい順に p_limit + 1 件。1 行は 6 つの鍵：
--    id・title・updated_at・last_text（app.conversation_list と同じ）＋ talk_kind ＋ thread。
--    thread は clone なら null、ticket なら { ticket_id, number, title, mark }。
--    mark（先に当たった物）：チケットが終わっている → done／決まっていない承認待ちの行が在る → approval／
--      その会話の AI の仕事が動いている → working／会話の最後の行（知らせ・記憶の行を除く）が AI の吹き出し → waiting_answer／ほか → null。
--    チケットが消してある・持ち主が見られない時は number・title・mark とも null（会話の行は出す）。
--    app.conversation_list は変えない（kinds の無い呼び方は今までどおり）。
-- ② 引き金 approvals_thread_note：承認待ちの行が出来た時、そのチケットのスレッド（talk_kind が ticket の消していない会話）それぞれに、
--    知らせの行（kind note・本文「承認待ちへ ・ HH:MM」・HH:MM は会話の持ち主の時間帯）を 1 つ足し、会話の updated_at を進める。
--    同じ承認待ちの行で 2 つ足さない（options.approval_id を持たせ、会話ごとに一意）。
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.conversation_list_kinds(
  p_member uuid, p_limit int, p_after_at timestamptz, p_after_id uuid, p_kinds text[]
) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_rows jsonb; v_n int;
begin
  with picked as (
    select c.id, c.tenant_id, c.title, c.updated_at, c.talk_kind, c.ticket_id
      from conversations c
     where c.owner_member_id = p_member
       and c.talk_kind = any(p_kinds)
       and c.talk_kind in ('clone', 'ticket')
       and c.deleted_at is null
       and (p_after_at is null or (c.updated_at, c.id) < (p_after_at, p_after_id))
     order by c.updated_at desc, c.id desc
     limit greatest(p_limit, 1) + 1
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'title', coalesce(s.title, '新しい会話'),
           'updated_at', s.updated_at,
           'last_text', (select left(m.body, 60) from messages m
                          where m.conversation_id = s.id and m.deleted_at is null and m.kind in ('human', 'ai')
                          order by m.created_at desc, m.id desc limit 1),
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
               else null end) end)
           order by s.updated_at desc, s.id desc) filter (where s.rn <= greatest(p_limit, 1)), '[]'::jsonb),
         count(*)
    into v_rows, v_n
    from shaped s;
  return jsonb_build_object('items', v_rows, 'has_more', v_n > greatest(p_limit, 1));
end $$;
revoke all on function app.conversation_list_kinds(uuid, int, timestamptz, uuid, text[]) from public;
grant execute on function app.conversation_list_kinds(uuid, int, timestamptz, uuid, text[]) to kaname_app;

-- 同じ承認待ちの行の知らせは、会話ごとに 1 つだけ
create unique index if not exists messages_approval_note_uq
  on messages (conversation_id, (options ->> 'approval_id'))
  where kind = 'note' and options ? 'approval_id';

create or replace function app.approvals_thread_note() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare c record;
begin
  if new.ticket_id is null then
    return new;
  end if;
  for c in
    select v.id, v.tenant_id, coalesce(nullif(m.timezone, ''), 'Asia/Tokyo') as tz
      from conversations v
      left join members m on m.id = v.owner_member_id
     where v.ticket_id = new.ticket_id
       and v.tenant_id = new.tenant_id
       and v.talk_kind = 'ticket'
       and v.deleted_at is null
  loop
    insert into messages (tenant_id, conversation_id, sender_member_id, body, kind, options)
    values (c.tenant_id, c.id, null,
            '承認待ちへ ・ ' || to_char(now() at time zone c.tz, 'HH24:MI'),
            'note', jsonb_build_object('approval_id', new.id))
    on conflict do nothing;
    if found then
      update conversations set updated_at = now() where id = c.id;
    end if;
  end loop;
  return new;
end $$;
revoke all on function app.approvals_thread_note() from public;
drop trigger if exists approvals_thread_note on approvals;
create trigger approvals_thread_note after insert on approvals
  for each row execute function app.approvals_thread_note();
