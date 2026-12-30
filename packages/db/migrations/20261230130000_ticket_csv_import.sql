-- 20261230130000 チケットを CSV で取り込む（K-2067・関門 C2・D-128.83・D-128.85・D-128.119・D-219）
--   表は 0072 の ticket_imports のまま（1 行＝1 回の取り込み）。確かめ中の行の中身をこの行に置き、確定で初めてチケットを作る。
--   ① ticket_imports に列：file_name・lines（読んだ行。確定・やめたら空にする）・options（既定の値と、無い値の時の扱い）・results（入った行と番号）
--   ② 1 回に取り込める行の数の上限：表 ledger_limits の行 ticket_import_max（全体の既定と会社の行。前からの上限の表を使う）
--   ③ app.ticket_import_max・app.ticket_import_people（担当者に選べる人。決まりは作る関数と同じ app.ticket_member_ok 1 つ）
--   ④ app.ticket_import_finish：確定の締め。作る関数が 1 件ずつ書いた担当者への知らせを、担当者ごとの 1 行にまとめる。証跡を 1 行書く
--   チケットを作る決まり（番号・種別・段階・権限・記録）は app.ticket_create のまま（ここに写しを作らない）。もう 1 度当てても壊れない

-- ---------------------------------------------------------------- ① 列
alter table ticket_imports add column if not exists file_name text;
alter table ticket_imports add column if not exists lines jsonb not null default '[]'::jsonb;
alter table ticket_imports add column if not exists options jsonb not null default '{}'::jsonb;
alter table ticket_imports add column if not exists results jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------- ② 上限
insert into ledger_limits (tenant_id, key, value)
  select null, 'ticket_import_max', 200
   where not exists (select 1 from ledger_limits l where l.tenant_id is null and l.key = 'ticket_import_max');

-- ---------------------------------------------------------------- ③ 読む助け
create or replace function app.ticket_import_max() returns int
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.ledger_limit('ticket_import_max')
$$;
revoke all on function app.ticket_import_max() from public;
grant execute on function app.ticket_import_max() to kaname_app;

create or replace function app.ticket_import_people() returns table (id uuid, name text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select m.id, m.display_name
    from members m
   where m.tenant_id = app.tenant_id() and app.member_ok() and app.ticket_member_ok(m.tenant_id, m.id)
   order by m.display_name, m.id
$$;
revoke all on function app.ticket_import_people() from public;
grant execute on function app.ticket_import_people() to kaname_app;

-- ---------------------------------------------------------------- ④ 確定の締め
--   p_tickets＝この取引で作ったチケット。同じ取引で本人が作った物（created_at = now()）だけを見るので、ほかのチケットの知らせには触れない
create or replace function app.ticket_import_finish(p_import uuid, p_tickets uuid[], p_failed int) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_scope uuid;
  v_name text;
begin
  select i.scope_id into v_scope from ticket_imports i
   where i.id = p_import and i.tenant_id = v_tenant and i.uploaded_by = v_me and i.state = 'checking' and i.deleted_at is null;
  if v_scope is null then
    raise exception 'app.ticket_import_finish: 確かめ中の取り込みが無い' using errcode = '42501';
  end if;
  select m.display_name into v_name from members m where m.id = v_me and m.tenant_id = v_tenant;
  delete from notifications n
   using tickets t
   where t.id = any (p_tickets) and t.tenant_id = v_tenant and t.created_by = v_me and t.created_at = now()
     and n.tenant_id = v_tenant and n.member_id = t.assignee_member_id and n.event_kind_id = 'ticket.assigned'
     and n.dedupe_key = 'ticket_assigned:' || t.id || ':' || t.assignee_member_id;
  insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
    select v_tenant, t.assignee_member_id, 'inapp', 'ticket.imported',
           jsonb_build_object('from_member_id', v_me, 'from_name', v_name, 'count', count(*)),
           'ticket.imported:' || p_import || ':' || t.assignee_member_id, v_me
      from tickets t
     where t.id = any (p_tickets) and t.tenant_id = v_tenant and t.created_by = v_me and t.created_at = now()
       and t.assignee_member_id <> v_me
     group by t.assignee_member_id;
  perform app.record_audit('ticket.import', 'ticket_imports', p_import::text, 'C2',
                           jsonb_build_object('scope_id', v_scope, 'created', cardinality(p_tickets), 'failed', p_failed));
end $$;
revoke all on function app.ticket_import_finish(uuid, uuid[], int) from public;
grant execute on function app.ticket_import_finish(uuid, uuid[], int) to kaname_app;
