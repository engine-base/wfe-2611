-- K-1967「続く」のつながりと、続く物の期限を一緒に動かす（D-151.12・DEV-88）
--   ticket_links.kind に follows を足す：from＝あとに続く方・to＝先にやる方。輪は派生元と同じ確かめで断る。
--   app.ticket_due_move：期限を変え（app.ticket_due_set）、move_followers が真なら続く物を鎖でたどり同じ日数だけ動かす。1 つでも動かせなければ呼んだ側が取引ごと戻す。
alter table ticket_links drop constraint if exists ticket_links_kind_check;
alter table ticket_links add constraint ticket_links_kind_check check (kind in ('related', 'derived_from', 'follows'));

CREATE OR REPLACE FUNCTION app.ticket_link_put(p_from uuid, p_to uuid, p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); v_n integer; v_row ticket_links%rowtype; v_id uuid; v_cycle boolean;
begin
  if v_tenant is null or v_me is null or not app.approval_member_now() then return jsonb_build_object('error', 'gone'); end if;
  if p_kind is null or p_kind not in ('related', 'derived_from', 'follows') then return jsonb_build_object('error', 'bad_kind'); end if;
  perform 1 from tickets where id in (p_from, p_to) and tenant_id = v_tenant and deleted_at is null order by id for update;
  select count(*) into v_n from tickets where id in (p_from, p_to) and tenant_id = v_tenant and deleted_at is null;
  if v_n < (case when p_from = p_to then 1 else 2 end) then return jsonb_build_object('error', 'gone'); end if;
  if p_from = p_to then return jsonb_build_object('error', 'same'); end if;
  -- 同じ組（関連は逆向きも）に消していない行が在る
  if exists (select 1 from ticket_links l
              where l.tenant_id = v_tenant and l.deleted_at is null and l.kind = p_kind
                and ((l.from_ticket_id = p_from and l.to_ticket_id = p_to)
                     or (p_kind = 'related' and l.from_ticket_id = p_to and l.to_ticket_id = p_from))) then
    return jsonb_build_object('error', 'duplicate');
  end if;
  -- 向きのある種類（派生元・続く）の輪：相手から同じ種類を辿って自分に着くか（最大 20 段）
  if p_kind in ('derived_from', 'follows') then
    perform pg_advisory_xact_lock(hashtextextended('ticket_link_cycle:' || v_tenant::text, 0));
    with recursive chain(id, depth) as (
      select p_to, 0
      union all
      select l.to_ticket_id, c.depth + 1
        from chain c
        join ticket_links l on l.from_ticket_id = c.id and l.kind = p_kind and l.deleted_at is null and l.tenant_id = v_tenant
       where c.depth < 20
    )
    select exists (select 1 from chain where id = p_from) into v_cycle;
    if v_cycle then return jsonb_build_object('error', 'cycle'); end if;
  end if;
  -- 外した行（同じ組・関連は逆向きも）があれば生き返らせる（元の unique が消した行も数えるため。id は前のまま・向きは足した向き）
  select * into v_row from ticket_links l
   where l.tenant_id = v_tenant and l.deleted_at is not null and l.kind = p_kind
     and ((l.from_ticket_id = p_from and l.to_ticket_id = p_to)
          or (p_kind = 'related' and l.from_ticket_id = p_to and l.to_ticket_id = p_from))
   order by (l.from_ticket_id = p_from) desc, l.deleted_at desc, l.id
   limit 1 for update;
  if v_row.id is not null then
    update ticket_links set deleted_at = null, from_ticket_id = p_from, to_ticket_id = p_to, updated_by = v_me where id = v_row.id;
    return jsonb_build_object('ok', true, 'id', v_row.id, 'created', false);
  end if;
  begin
    insert into ticket_links (tenant_id, from_ticket_id, to_ticket_id, kind, created_by)
      values (v_tenant, p_from, p_to, p_kind, v_me) returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('error', 'duplicate');
  end;
  return jsonb_build_object('ok', true, 'id', v_id, 'created', true);
end $function$;

CREATE OR REPLACE FUNCTION app.ticket_link_json(p_link uuid, p_ticket uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'id', l.id,
    'kind', l.kind,
    'side', case when l.kind = 'derived_from' then (case when l.from_ticket_id = p_ticket then 'derived' else 'source' end)
                 when l.kind = 'follows' then (case when l.from_ticket_id = p_ticket then 'after' else 'before' end) else null end,
    'other', case
      when app.ticket_visible(o.id) then jsonb_build_object(
        'id', o.id, 'number', o.number, 'title', o.title,
        'stage', jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name, 'color_key', s.color_key),
        'scope', jsonb_build_object('id', g.id, 'name', g.name, 'color_key', g.color),
        'visible', true)
      else jsonb_build_object('id', null, 'number', o.number, 'title', null, 'stage', null, 'scope', null, 'visible', false)
    end,
    'can_remove', (app.ticket_visible(l.from_ticket_id) and app.ticket_writable(l.from_ticket_id))
               or (app.ticket_visible(l.to_ticket_id) and app.ticket_writable(l.to_ticket_id)),
    'created_at', l.created_at)
    from ticket_links l
    join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
    left join ticket_stages s on s.id = o.stage_id
    left join scopes g on g.id = o.scope_id
   where l.id = p_link
$function$;

CREATE OR REPLACE FUNCTION app.ticket_links_change_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
declare
  v_alive boolean;
  v_from_no text;
  v_to_no text;
  v_note_from text;
  v_note_to text;
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then return null; end if;
    v_alive := true;
  elsif old.deleted_at is not null and new.deleted_at is null then
    v_alive := true;
  elsif old.deleted_at is null and new.deleted_at is not null then
    v_alive := false;
  else
    return null;
  end if;

  -- 番号は消したチケットも引く（tickets.deleted_at で絞らない）
  select t.number into v_from_no from tickets t where t.id = new.from_ticket_id;
  select t.number into v_to_no from tickets t where t.id = new.to_ticket_id;

  if new.kind = 'derived_from' then
    v_note_from := 'derived_from';
    v_note_to := 'derived_to';
  elsif new.kind = 'follows' then
    v_note_from := 'follows';
    v_note_to := 'followed_by';
  else
    v_note_from := new.kind;
    v_note_to := new.kind;
  end if;

  -- from の側：相手は to
  perform app.ticket_change_log(
    new.from_ticket_id,
    jsonb_build_array(jsonb_build_object(
      'field', 'link',
      'from', case when v_alive then null else v_to_no end,
      'to', case when v_alive then v_to_no else null end,
      'raw_from', case when v_alive then null else new.to_ticket_id end,
      'raw_to', case when v_alive then new.to_ticket_id else null end,
      'note', v_note_from)),
    null, 'ticket.change', true);
  -- to の側：相手は from
  perform app.ticket_change_log(
    new.to_ticket_id,
    jsonb_build_array(jsonb_build_object(
      'field', 'link',
      'from', case when v_alive then null else v_from_no end,
      'to', case when v_alive then v_from_no else null end,
      'raw_from', case when v_alive then null else new.from_ticket_id end,
      'raw_to', case when v_alive then new.from_ticket_id else null end,
      'note', v_note_to)),
    null, 'ticket.change', true);
  return null;
end
$function$;

create or replace function app.ticket_due_move(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public', 'app', 'pg_temp' as $function$
declare v_tenant uuid := app.tenant_id(); v_p jsonb := coalesce(p, '{}'::jsonb) - 'move_followers';
        v_follow boolean := coalesce(p -> 'move_followers' = 'true'::jsonb, false);
        v_old date; v_new date; v_days integer; v_res jsonb; v_one jsonb; v_n integer := 0; x record;
begin
  if not v_follow then return app.ticket_due_set(p_ticket, v_p); end if;
  -- 鎖をまとめて動かす要求は会社で 1 本ずつ（行の錠の順が逆の 2 本で行き詰まらない）
  perform pg_advisory_xact_lock(hashtextextended('ticket_due_move:' || coalesce(v_tenant::text, ''), 0));
  -- 前の値は、書く前に行の錠を取って読む（ほかの人の変更と日数がずれない）
  select due_on into v_old from tickets where id = p_ticket and tenant_id = v_tenant for no key update;
  v_res := app.ticket_due_set(p_ticket, v_p);
  if v_res ? 'error' then return v_res; end if;
  select due_on into v_new from tickets where id = p_ticket and tenant_id = v_tenant;
  v_days := coalesce(v_new - v_old, 0);
  if v_days <> 0 then
    for x in
      -- 完了・消した・期限の無い物は動かさず、その先もたどらない（先の物が終わっている・日が決まっていない）
      with recursive chain(id) as (
        select p_ticket
        union
        select l.from_ticket_id
          from chain c
          join ticket_links l on l.to_ticket_id = c.id and l.kind = 'follows' and l.deleted_at is null and l.tenant_id = v_tenant
          join tickets n on n.id = l.from_ticket_id and n.tenant_id = v_tenant
                        and n.deleted_at is null and n.completed_at is null and n.due_on is not null
      )
      select t.id, t.due_on, t.start_on
        from chain c join tickets t on t.id = c.id left join tickets a on a.id = t.parent_ticket_id
       where t.id <> p_ticket
       -- 後ろへは親から、前へは子から（子は親の期限を越えられない）
       order by (case when t.parent_ticket_id is null then 0 when a.parent_ticket_id is null then 1 else 2 end) * sign(v_days)::integer, t.due_on, t.id
    loop
      v_one := app.ticket_due_set(x.id, jsonb_build_object('due_on', (x.due_on + v_days)::text, 'due_reason', v_p ->> 'due_reason')
                 || case when x.start_on is null then '{}'::jsonb else jsonb_build_object('start_on', (x.start_on + v_days)::text) end);
      if v_one ->> 'error' = 'guard_failed' then return v_one; end if;
      if v_one ? 'error' then return jsonb_build_object('error', 'follower_blocked'); end if;
      v_n := v_n + 1;
    end loop;
  end if;
  return v_res || jsonb_build_object('followers_moved', v_n);
end $function$;
revoke all on function app.ticket_due_move(uuid, jsonb) from public;
grant execute on function app.ticket_due_move(uuid, jsonb) to kaname_app;
