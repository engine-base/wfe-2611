-- K-1965 詰まり（Kaname の中のチケット DEV-88・D-125.97「条件で自動＋本人が手で上げられる」）
--   手：stuck_reason（何に詰まっているか）・stuck_at・stuck_by。完了にしたら消える（開き直したら無い状態から）
--   自動：保留が会社の日数（stuck_hold_days）以上続いた・渡しの返事が会社の日数（stuck_reply_days）以上無い。日は日本時間で数える
--   期限切れは炎の印が既に示すので、詰まりには二重に出さない
alter table tickets add column if not exists stuck_reason text;
alter table tickets add column if not exists stuck_at timestamptz;
alter table tickets add column if not exists stuck_by uuid;
alter table tickets drop constraint if exists tickets_stuck_ck;
alter table tickets add constraint tickets_stuck_ck
  check ((stuck_reason is null) = (stuck_at is null) and (stuck_reason is null or char_length(stuck_reason) between 1 and 200));

-- 完了にしたら、手で上げた物を消す
create or replace function app.ticket_stuck_clear() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.completed_at is not null and old.completed_at is null then
    new.stuck_reason := null; new.stuck_at := null; new.stuck_by := null;
  end if;
  return new;
end $$;
revoke all on function app.ticket_stuck_clear() from public;
drop trigger if exists tickets_stuck_clear on tickets;
create trigger tickets_stuck_clear before update of completed_at on tickets
  for each row execute function app.ticket_stuck_clear();

-- 今の詰まり 1 つ：{ by: hand | hold | handover, reason（手のときの字）, days（続いた日数） }。詰まっていない・見えないは null
create or replace function app.ticket_stuck(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  t record; s record; v_days jsonb; v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_at timestamptz; v_n integer; v_out jsonb;
begin
  select k.id, k.stage_id, k.updated_at, k.stuck_reason, k.stuck_at into t
    from tickets k where k.id = p_ticket and k.tenant_id = app.tenant_id() and k.deleted_at is null and k.completed_at is null;
  if t.id is null then return null; end if;
  select g.key, g.name into s from ticket_stages g where g.id = t.stage_id;
  if s.key = 'done' then return null; end if;
  v_days := app.workspace_signals();
  if t.stuck_reason is not null then
    v_out := jsonb_build_object('by', 'hand', 'reason', t.stuck_reason,
                                'days', v_today - (t.stuck_at at time zone 'Asia/Tokyo')::date);
  end if;
  if v_out is null and s.key = 'hold' then
    select m.created_at into v_at from ticket_messages m
     where m.ticket_id = t.id and m.kind = 'change' and m.deleted_at is null
       and m.changes @> jsonb_build_array(jsonb_build_object('field', 'stage', 'to', s.name))
     order by m.created_at desc, m.id desc limit 1;
    v_n := v_today - (coalesce(v_at, t.updated_at) at time zone 'Asia/Tokyo')::date;
    if v_n >= (v_days ->> 'stuck_hold_days')::integer then
      v_out := jsonb_build_object('by', 'hold', 'reason', null, 'days', v_n);
    end if;
  end if;
  if v_out is null then
    select v_today - (min(h.created_at) at time zone 'Asia/Tokyo')::date into v_n
      from ticket_handovers h
     where h.ticket_id = t.id and h.tenant_id = app.tenant_id() and h.state = 'waiting' and h.deleted_at is null;
    if v_n >= (v_days ->> 'stuck_reply_days')::integer then
      v_out := jsonb_build_object('by', 'handover', 'reason', null, 'days', v_n);
    end if;
  end if;
  if v_out is null or not app.ticket_visible(t.id) then return null; end if;
  return v_out;
end $$;
revoke all on function app.ticket_stuck(uuid) from public;
grant execute on function app.ticket_stuck(uuid) to kaname_app;

-- 上げる（stuck_reason が字）・外す（null）。列 → 更新の 1 行と証跡（ticket.stuck）。同じ値なら何も書かない
create or replace function app.ticket_stuck_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
  v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_new text; v_old text; v_msg uuid;
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  begin
    if not app.approval_member_now() then v_err := 'not_member'; end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant for no key update;
  if t.id is null or t.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  begin
    if not app.ticket_visible(t.id) then v_err := 'not_found';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if t.completed_at is not null then return jsonb_build_object('error', 'done'); end if;

  if not v_p ? 'stuck_reason' or jsonb_typeof(v_p -> 'stuck_reason') not in ('string', 'null') then
    return jsonb_build_object('error', 'bad_reason');
  end if;
  v_new := regexp_replace(regexp_replace(v_p ->> 'stuck_reason', '[\x01-\x1f\x7f-\x9f]', ' ', 'g'), '^[\s　]+|[\s　]+$', '', 'g');
  if v_new = '' or char_length(v_new) > 200 then return jsonb_build_object('error', 'bad_reason'); end if;
  v_old := t.stuck_reason;
  if v_new is distinct from v_old then
    update tickets set stuck_reason = v_new,
                       stuck_at = case when v_new is null then null else coalesce(stuck_at, now()) end,
                       stuck_by = case when v_new is null then null else v_me end,
                       updated_by = v_me
     where id = t.id returning * into t;
    v_msg := app.ticket_change_log(t.id,
      jsonb_build_array(jsonb_build_object('field', 'stuck_reason', 'from', v_old, 'to', v_new)),
      app.member_name(v_me) || case when v_new is null then ' が「詰まっています」を外した'
                                    else ' が「詰まっています」と上げた（理由：' || v_new || '）' end,
      'ticket.stuck');
  end if;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at, 'stuck_reason', t.stuck_reason),
                            'changed', v_new is distinct from v_old, 'message_id', v_msg);
end $$;
revoke all on function app.ticket_stuck_set(uuid, jsonb) from public;
grant execute on function app.ticket_stuck_set(uuid, jsonb) to kaname_app;

-- 更新の行の欄の名前（今の全文に stuck_reason を 1 行足しただけ）
CREATE OR REPLACE FUNCTION app.ticket_item_name(p_field text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'app', 'pg_temp'
AS $function$
  select case p_field
    when 'due_on' then '期限'
    when 'start_on' then '開始日'
    when 'priority' then '優先度'
    when 'assignee' then '担当者'
    when 'stage' then '状態'
    when 'parent' then '親'
    when 'estimate_minutes' then '予定時間'
    when 'actual_minutes' then '実績時間'
    when 'hold_reason' then '保留の理由'
    when 'resume_condition' then '再開の条件'
    when 'scope' then 'グループ'
    when 'title' then '題名'
    when 'kind' then '種別'
    when 'created' then '作成'
    when 'deleted' then '削除'
    when 'link' then 'リンク'
    when 'guest_share' then 'ゲストへの共有'
    when 'delegated_to_clone' then 'AI に任せる印'
    when 'no_spec_reason' then '仕様を書かない訳'
    when 'milestone' then 'マイルストーン'
    when 'stuck_reason' then '詰まり'
    else coalesce(
      case when p_field ~* '^field:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (select c.name from custom_fields c where c.id = substr(p_field, 7)::uuid and c.tenant_id = app.tenant_id())
      end, p_field)
  end
$function$;
