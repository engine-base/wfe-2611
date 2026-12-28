-- 20261229090000 自分が受ける番の渡しを、一覧の「自分に関わるもの」が読む（K-2044・D-203.1・D-128.115・関門 C2）
--   一覧の口（listTickets）が、1 つの文の中で 1 回だけ読む（チケットごとに呼ばない・K-1673 と同じ流儀）。
--   入る物：待っている・消していない・返事の期限が過ぎていない 渡し（pass）と配る（distribute）で、答える人が呼んだ人の物
--     （相手が自分か、グループ宛てでそのグループを管理する人・app.handover_answerer が正）。
--   入らない物：申し出（offer。答える人は今の担当者で、もう担当として出ている）・上へ上げる（escalate・D-148.1）・決まった物・期限が切れた物。
--   返すのはチケットの id と渡しの id と渡した人だけ（題名・番号は返さない）。チケットを見せるかは tickets の行の守りが決める。
--   1 つのチケットは 1 行だけ（いちばん新しい渡し）

-- グループ宛ての待っている渡しを引く索引（相手が人の物は 0072 の ticket_handovers_to_idx）
create index if not exists ticket_handovers_to_scope_idx
  on ticket_handovers (tenant_id, to_scope_id)
  where state = 'waiting' and to_member_id is null and deleted_at is null;

create or replace function app.my_handed_tickets()
returns table (ticket_id uuid, handover_id uuid, from_member_id uuid, from_name text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select distinct on (h.ticket_id) h.ticket_id, h.id, h.from_member_id, app.member_name(h.from_member_id)
    from ticket_handovers h
   where app.member_ok()
     and h.tenant_id = app.tenant_id()
     and h.state = 'waiting' and h.deleted_at is null
     and h.kind in ('pass', 'distribute')
     and (h.reply_due is null or h.reply_due >= now())
     and (h.to_member_id = app.user_id() or (h.to_member_id is null and h.to_scope_id is not null))
     and app.handover_answerer(h.id, app.user_id())
   order by h.ticket_id, h.created_at desc, h.id desc
$$;
revoke all on function app.my_handed_tickets() from public;
grant execute on function app.my_handed_tickets() to kaname_app;

insert into app.schema_migrations (name) values ('20261229090000_my_handed_tickets.sql') on conflict do nothing;
