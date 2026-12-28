-- 20261228100000 タスク /tasks の「今日の分」（K-2017・契約の口 getMyTaskDay・commitMyTaskDay・closeMyTaskDay・getMyTaskNotes・requestMyTaskNote・
--   reportTaskNote・updateTalkDigestItem・setTicketTaskMark・listMyTaskQueue・D-068・D-071・関門 C2）
--   タスクは別のデータを持たない：行はチケット（tickets）。足すのは「チケットに付ける今日の分の印」だけ。
--
-- ① 表：daily_plans に一意の索引と列 candidate_count／app.task_day_items（その日に選んだチケット）／app.ticket_task_marks（次の一手・目標の選び）／
--    app.task_day_notes（申し送り・AI の候補・夕方の案・会話のまとめ）／app.talk_digest_items（まとめの行）／bridge_jobs に案を結ぶ列と仕事の種類 4 つ。
--    新しい 4 つの表はアプリの役が直に触れない（前例 app.scope_favorites）。会社の境は関数の中で app.tenant_id() と突き合わせる
-- ② 助けの関数：会社の役・使えるチケット・行の形
-- ③ 今日の分：app.my_task_day（読む）・app.my_task_day_commit（確定）・app.my_task_day_close（締め）
-- ④ 案：app.my_task_notes（読む）・app.task_note_material（指示文の材料）・app.task_note_enqueue（頼む）・app.task_note_report（PC が返す）・
--    引き金 task_note_job_stopped（仕事が止まったら案を failed に・G-15）
-- ⑤ 印と見え方：app.ticket_task_mark_set・app.my_task_queue・app.talk_digest_item_update
--   関数は plpgsql・security definer。断りは { error: '…' } で返し、口が状態と番号に直す（例外は 503）

-- ---------------------------------------------------------------- ① 表
create unique index if not exists daily_plans_member_day_uidx on daily_plans (tenant_id, member_id, plan_date) where deleted_at is null;
alter table daily_plans add column if not exists candidate_count integer;

create table if not exists app.task_day_items (
  daily_plan_id uuid not null references daily_plans(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  ticket_id uuid not null references tickets(id) on delete cascade,
  position integer not null check (position >= 1),
  created_at timestamptz not null default now(),
  primary key (daily_plan_id, ticket_id)
);
create index if not exists task_day_items_ticket_idx on app.task_day_items (tenant_id, ticket_id);
revoke all on app.task_day_items from kaname_app;

create table if not exists app.ticket_task_marks (
  ticket_id uuid primary key references tickets(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  next_move text check (char_length(next_move) <= 200),
  goal_state text check (goal_state in ('goal', 'own', 'none')),
  goal_id uuid references goals(id),
  updated_by uuid not null references members(id),
  updated_at timestamptz not null default now(),
  check ((goal_state = 'goal') = (goal_id is not null))
);
create index if not exists ticket_task_marks_tenant_idx on app.ticket_task_marks (tenant_id, goal_state);
revoke all on app.ticket_task_marks from kaname_app;

create table if not exists app.task_day_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  plan_date date not null,
  kind text not null check (kind in ('letter', 'candidates', 'evening', 'digest')),
  state text not null check (state in ('pending', 'ready', 'failed')),
  bridge_job_id uuid references bridge_jobs(id),
  body jsonb,
  failed_reason text,
  requested_at timestamptz not null default now(),
  done_at timestamptz,
  unique (tenant_id, member_id, plan_date, kind)
);
revoke all on app.task_day_notes from kaname_app;

create table if not exists app.talk_digest_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  note_id uuid not null references app.task_day_notes(id) on delete cascade,
  grp text not null check (grp in ('learned', 'merged', 'raise', 'dropped', 'upper')),
  title text not null,
  note text not null default '',
  state text not null default 'kept' check (state in ('kept', 'removed', 'sent')),
  raise_group_id uuid references scopes(id),
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists talk_digest_items_note_idx on app.talk_digest_items (note_id, position);
revoke all on app.talk_digest_items from kaname_app;

alter table bridge_jobs add column if not exists task_note_id uuid references app.task_day_notes(id) on delete set null;
create index if not exists bridge_jobs_task_note_idx on bridge_jobs (task_note_id) where task_note_id is not null;
-- 消す訳：K-2017（仕事の種類の候補に task_letter・task_candidates・task_evening・task_digest を足すため、同じ名前の check を次の行で広げて作り直す）
-- squawk-ignore ban-drop-constraint
alter table bridge_jobs drop constraint if exists bridge_jobs_kind_check;
alter table bridge_jobs add constraint bridge_jobs_kind_check
  check (kind in ('chat', 'login_check', 'ticket', 'client_request_draft', 'task_letter', 'task_candidates', 'task_evening', 'task_digest'));

-- ---------------------------------------------------------------- ② 助けの関数
-- 見ている人の会社の役（席の行が無ければ、持ち主は管理者・ほかはメンバー）
create or replace function app.task_day_role() returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(tm.role, case when m.role_id = 'owner' then 'admin' else 'member' end)
    from members m
    left join tenant_memberships tm on tm.tenant_id = app.tenant_id() and tm.member_id = m.id and tm.deleted_at is null
   where m.id = app.user_id()
   limit 1
$$;
revoke all on function app.task_day_role() from public;

-- タスクの口を使える人か（会社の人・閲覧のみと依頼する側でない）
create or replace function app.task_day_ok() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.user_id() is not null and app.tenant_id() is not null and coalesce(app.member_ok(), false)
     and coalesce(app.task_day_role(), 'viewer') not in ('viewer', 'requester')
$$;
revoke all on function app.task_day_ok() from public;

-- その人が今日の分に入れられるチケットか（自分の会社・消していない・自分が担当・見える・取り込みの下書きでない）
create or replace function app.task_ticket_usable(p_ticket uuid, p_member uuid, p_tenant uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (
    select 1 from tickets t
     where t.id = p_ticket and t.tenant_id = p_tenant and t.deleted_at is null and t.assignee_member_id = p_member
       and app.ticket_visible_for(t.id, p_member) and app.ticket_draft_ok(t.draft_import_id, p_member))
$$;
revoke all on function app.task_ticket_usable(uuid, uuid, uuid) from public;

create or replace function app.task_stage_json(p_stage uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'key', s.key, 'color_key', s.color_key) from ticket_stages s where s.id = p_stage
$$;
revoke all on function app.task_stage_json(uuid) from public;

-- 今日の分の 1 行（鍵 17）。見えるかは呼ぶ側が確かめる
create or replace function app.task_item_json(p_ticket uuid, p_today date, p_reason text, p_moved text, p_ai boolean, p_proposal text)
returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', t.id, 'number', t.number, 'title', t.title, 'stage', app.task_stage_json(t.stage_id),
    'due_on', t.due_on, 'start_on', t.start_on, 'estimate_minutes', t.estimate_minutes, 'actual_minutes', t.actual_minutes,
    'done', t.completed_at is not null,
    'overdue', t.completed_at is null and t.due_on is not null and t.due_on < p_today,
    'delegated_to_clone', t.delegated_to_clone,
    'reason', p_reason, 'moved', p_moved,
    'next_move', (select k.next_move from app.ticket_task_marks k where k.ticket_id = t.id),
    'ai_pick', p_ai, 'proposal', p_proposal,
    'children', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'number', c.number, 'title', c.title, 'stage', app.task_stage_json(c.stage_id),
               'due_on', c.due_on, 'estimate_minutes', c.estimate_minutes, 'actual_minutes', c.actual_minutes,
               'done', c.completed_at is not null, 'delegated_to_clone', c.delegated_to_clone)
             order by c.created_at, c.id)
        from tickets c
       where c.parent_ticket_id = t.id and c.tenant_id = t.tenant_id and c.deleted_at is null and app.ticket_visible(c.id)), '[]'::jsonb))
    from tickets t where t.id = p_ticket
$$;
revoke all on function app.task_item_json(uuid, date, text, text, boolean, text) from public;

-- jsonb の並びから uuid の形の字だけを順に取る
create or replace function app.task_uuid_list(p jsonb) returns uuid[]
language sql immutable set search_path = public, app, pg_temp as $$
  select coalesce(array_agg((x.v #>> '{}')::uuid order by x.n), '{}'::uuid[])
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality as x(v, n)
   where jsonb_typeof(x.v) = 'string'
     and (x.v #>> '{}') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
$$;
revoke all on function app.task_uuid_list(jsonb) from public;

-- ---------------------------------------------------------------- ③ 今日の分
create or replace function app.my_task_day(p_date date, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  p daily_plans%rowtype;
  v_state text;
  v_tomorrow uuid[] := '{}'; v_dropped uuid[] := '{}'; v_carry uuid[] := '{}'; v_ai uuid[] := '{}';
  v_moves jsonb := '{}'::jsonb;
  v_items jsonb; v_cands jsonb := '[]'::jsonb; v_n int := 0;
  v_est int; v_unest int;
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into p from daily_plans
   where tenant_id = v_tenant and member_id = v_me and plan_date = p_date and deleted_at is null;
  v_state := case when p.closed_at is not null then 'closed' when p.committed_at is not null then 'committed' else 'open' end;
  if p.id is not null then
    v_tomorrow := app.task_uuid_list(p.carry_over->'tomorrow');
    v_dropped := app.task_uuid_list(p.carry_over->'dropped');
  end if;
  -- 夕方の案（ready）の行き先：チケットの id → 行き先
  select coalesce(jsonb_object_agg(m.value->>'ticket_id', m.value->>'to'), '{}'::jsonb) into v_moves
    from app.task_day_notes n, jsonb_array_elements(case when jsonb_typeof(n.body->'moves') = 'array' then n.body->'moves' else '[]'::jsonb end) m
   where n.tenant_id = v_tenant and n.member_id = v_me and n.plan_date = p_date and n.kind = 'evening' and n.state = 'ready'
     and m.value->>'to' in ('tomorrow', 'handover', 'drop');

  select coalesce(jsonb_agg(app.task_item_json(t.id, p_today, 'picked',
                    case when t.id = any (v_dropped) then 'drop' when t.id = any (v_tomorrow) then 'tomorrow' end,
                    false,
                    case when t.completed_at is null and v_state <> 'closed' then v_moves->>(t.id::text) end)
                  order by i.position), '[]'::jsonb),
         coalesce(sum(t.estimate_minutes) filter (where t.completed_at is null), 0)::int,
         (count(*) filter (where t.completed_at is null and t.estimate_minutes is null))::int
    into v_items, v_est, v_unest
    from app.task_day_items i join tickets t on t.id = i.ticket_id
   where i.daily_plan_id = p.id and app.task_ticket_usable(t.id, v_me, v_tenant);

  if v_state <> 'closed' and p_date >= p_today then
    -- 持ち越し：その日より前の、いちばん新しい締めの「明日へ」
    select app.task_uuid_list(d.carry_over->'tomorrow') into v_carry
      from daily_plans d
     where d.tenant_id = v_tenant and d.member_id = v_me and d.plan_date < p_date and d.closed_at is not null and d.deleted_at is null
     order by d.plan_date desc limit 1;
    v_carry := coalesce(v_carry, '{}'::uuid[]);
    -- AI の候補（ready）の並び
    select app.task_uuid_list(n.body->'ticket_ids') into v_ai
      from app.task_day_notes n
     where n.tenant_id = v_tenant and n.member_id = v_me and n.plan_date = p_date and n.kind = 'candidates' and n.state = 'ready';
    v_ai := coalesce(v_ai, '{}'::uuid[]);

    with mine as (
      select t.id, t.parent_ticket_id, t.due_on, t.start_on, t.created_at,
             array_position(v_ai, t.id) as ai_at,
             case when t.id = any (v_carry) then 'carry'
                  when t.due_on < p_date then 'overdue'
                  when t.due_on = p_date then 'due'
                  when t.start_on <= p_date then 'start' end as why
        from tickets t
       where t.tenant_id = v_tenant and t.deleted_at is null and t.assignee_member_id = v_me and t.completed_at is null
         and app.ticket_visible(t.id) and app.ticket_draft_ok(t.draft_import_id, v_me)
         and not exists (select 1 from app.task_day_items i where i.daily_plan_id = p.id and i.ticket_id = t.id)
    ), picked as (
      select m.* from mine m where m.ai_at is not null or m.why is not null
    ), shown as (
      -- 子は候補に重ねて出さない（親が今日の分か候補に在れば、親の下に出る）。AI が選んだ物はそのまま出す
      select c.* from picked c
       where c.ai_at is not null or c.parent_ticket_id is null
          or not (exists (select 1 from picked q where q.id = c.parent_ticket_id)
                  or exists (select 1 from app.task_day_items i where i.daily_plan_id = p.id and i.ticket_id = c.parent_ticket_id))
    ), ranked as (
      select s.*, row_number() over (
               order by (s.ai_at is null), s.ai_at,
                        case s.why when 'carry' then 0 when 'overdue' then 1 when 'due' then 2 else 3 end,
                        array_position(v_carry, s.id), s.due_on nulls last, s.created_at, s.id) as rn
        from shown s
    )
    select coalesce(jsonb_agg(app.task_item_json(r.id, p_today, coalesce(r.why, 'picked'), null, r.ai_at is not null, null) order by r.rn)
                      filter (where r.rn <= 50), '[]'::jsonb),
           count(*)::int
      into v_cands, v_n
      from ranked r;
  end if;

  return jsonb_build_object(
    'date', p_date, 'today', p_today,
    'view', case when app.task_day_role() = 'member' then 'member' else 'full' end,
    'plan', jsonb_build_object(
      'state', v_state, 'capacity_minutes', p.capacity_minutes,
      'committed_at', app.me_ts(p.committed_at), 'closed_at', app.me_ts(p.closed_at),
      'estimate_minutes', coalesce(v_est, 0), 'unestimated', coalesce(v_unest, 0),
      'over', p.capacity_minutes is not null and coalesce(v_est, 0) > p.capacity_minutes,
      'candidate_count', p.candidate_count),
    'items', v_items, 'candidates', v_cands, 'more', v_n > 50);
end $$;
revoke all on function app.my_task_day(date, date) from public;
grant execute on function app.my_task_day(date, date) to kaname_app;

-- 確定：{ ok, day } か { error: 'past' | 'ticket' | 'closed' | 'forbidden' }
create or replace function app.my_task_day_commit(p_date date, p_today date, p_ids uuid[], p_capacity integer, p_has_capacity boolean)
returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  p daily_plans%rowtype;
  v_plan uuid;
  v_count int;
  v_kept uuid[];
  v_ids uuid[] := coalesce(p_ids, '{}'::uuid[]);
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  if p_date < p_today then return jsonb_build_object('error', 'past'); end if;
  -- 同じ人・同じ日の 2 本を順に通す（計画の行がまだ無い時も）
  perform pg_advisory_xact_lock(hashtextextended('task_day:' || v_me::text || ':' || p_date::text, 0));
  select * into p from daily_plans
   where tenant_id = v_tenant and member_id = v_me and plan_date = p_date and deleted_at is null;
  if p.closed_at is not null then return jsonb_build_object('error', 'closed'); end if;
  if exists (select 1 from unnest(v_ids) x(id)
              where not app.task_ticket_usable(x.id, v_me, v_tenant)
                 or exists (select 1 from tickets t where t.id = x.id and t.completed_at is not null)) then
    return jsonb_build_object('error', 'ticket');
  end if;
  if p.id is null or p.candidate_count is null then
    v_count := jsonb_array_length(app.my_task_day(p_date, p_today)->'candidates');
  end if;

  insert into daily_plans (tenant_id, member_id, plan_date, capacity_minutes, committed_at, candidate_count, created_by, updated_by)
    values (v_tenant, v_me, p_date, case when p_has_capacity then p_capacity end, now(), v_count, v_me, v_me)
  on conflict (tenant_id, member_id, plan_date) where deleted_at is null do update
    set capacity_minutes = case when p_has_capacity then excluded.capacity_minutes else daily_plans.capacity_minutes end,
        committed_at = coalesce(daily_plans.committed_at, excluded.committed_at),
        candidate_count = coalesce(daily_plans.candidate_count, excluded.candidate_count),
        updated_by = v_me, updated_at = now()
  returning id into v_plan;

  -- 入れ替え：終えた物は残し、その後ろに選んだ順で並べる
  select coalesce(array_agg(i.ticket_id order by i.position), '{}'::uuid[]) into v_kept
    from app.task_day_items i join tickets t on t.id = i.ticket_id
   where i.daily_plan_id = v_plan and t.completed_at is not null;
  delete from app.task_day_items where daily_plan_id = v_plan;
  insert into app.task_day_items (daily_plan_id, tenant_id, ticket_id, position)
    select v_plan, v_tenant, x.id, x.n::int from unnest(v_kept || v_ids) with ordinality as x(id, n);

  perform app.record_audit('task_day.commit', 'daily_plans', v_plan::text, 'C2',
    jsonb_build_object('date', p_date, 'count', coalesce(array_length(v_ids, 1), 0)));
  return jsonb_build_object('ok', true, 'day', app.my_task_day(p_date, p_today));
end $$;
revoke all on function app.my_task_day_commit(date, date, uuid[], integer, boolean) from public;
grant execute on function app.my_task_day_commit(date, date, uuid[], integer, boolean) to kaname_app;

-- 締め：{ ok, day } か { error: 'ticket' | 'closed' | 'not_ready' | 'forbidden' }。行き先を渡していない残りは「明日へ」
create or replace function app.my_task_day_close(p_date date, p_today date, p_moves jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  p daily_plans%rowtype;
  v_moves jsonb := case when jsonb_typeof(p_moves) = 'array' then p_moves else '[]'::jsonb end;
  v_left uuid[]; v_drop uuid[]; v_tomorrow uuid[];
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  perform pg_advisory_xact_lock(hashtextextended('task_day:' || v_me::text || ':' || p_date::text, 0));
  select * into p from daily_plans
   where tenant_id = v_tenant and member_id = v_me and plan_date = p_date and deleted_at is null for update;
  if p.id is null or p.committed_at is null then return jsonb_build_object('error', 'not_ready'); end if;
  if p.closed_at is not null then return jsonb_build_object('error', 'closed'); end if;
  if p_date > p_today then return jsonb_build_object('error', 'not_ready'); end if;

  -- 残り：選んだ物のうち、今も使えて終えていない物（並びの順）
  select coalesce(array_agg(i.ticket_id order by i.position), '{}'::uuid[]) into v_left
    from app.task_day_items i join tickets t on t.id = i.ticket_id
   where i.daily_plan_id = p.id and t.completed_at is null and app.task_ticket_usable(t.id, v_me, v_tenant);
  if exists (select 1 from jsonb_array_elements(v_moves) m where not ((m.value->>'ticket_id')::uuid = any (v_left))) then
    return jsonb_build_object('error', 'ticket');
  end if;
  select coalesce(array_agg(x.id order by x.n), '{}'::uuid[]) into v_drop
    from unnest(v_left) with ordinality as x(id, n)
   where exists (select 1 from jsonb_array_elements(v_moves) m
                  where (m.value->>'ticket_id')::uuid = x.id and m.value->>'to' = 'drop');
  select coalesce(array_agg(x.id order by x.n), '{}'::uuid[]) into v_tomorrow
    from unnest(v_left) with ordinality as x(id, n) where not (x.id = any (v_drop));

  update daily_plans
     set closed_at = now(), carry_over = jsonb_build_object('tomorrow', to_jsonb(v_tomorrow), 'dropped', to_jsonb(v_drop)),
         updated_by = v_me, updated_at = now()
   where id = p.id;
  perform app.record_audit('task_day.close', 'daily_plans', p.id::text, 'C2',
    jsonb_build_object('date', p_date, 'tomorrow', coalesce(array_length(v_tomorrow, 1), 0), 'dropped', coalesce(array_length(v_drop, 1), 0)));
  return jsonb_build_object('ok', true, 'day', app.my_task_day(p_date, p_today));
end $$;
revoke all on function app.my_task_day_close(date, date, jsonb) from public;
grant execute on function app.my_task_day_close(date, date, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ④ 案
-- 案 1 つの形（Note）。body は ready の時だけ。候補は今も使えるチケットだけ・まとめは行を付ける
create or replace function app.task_note_json(p_member uuid, p_tenant uuid, p_date date, p_kind text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare n app.task_day_notes%rowtype; v_body jsonb;
begin
  select * into n from app.task_day_notes
   where tenant_id = p_tenant and member_id = p_member and plan_date = p_date and kind = p_kind;
  if n.id is null then
    return jsonb_build_object('state', 'none', 'requested_at', null, 'done_at', null, 'body', null);
  end if;
  if n.state = 'ready' then
    v_body := coalesce(n.body, '{}'::jsonb);
    if p_kind = 'candidates' then
      v_body := v_body || jsonb_build_object(
        'ticket_ids', (select coalesce(jsonb_agg(x.id order by x.n), '[]'::jsonb)
                         from unnest(app.task_uuid_list(v_body->'ticket_ids')) with ordinality as x(id, n)
                        where app.task_ticket_usable(x.id, p_member, p_tenant)));
    elsif p_kind = 'digest' then
      v_body := v_body || jsonb_build_object(
        'items', (select coalesce(jsonb_agg(jsonb_build_object(
                           'id', i.id, 'group', i.grp, 'title', i.title, 'note', i.note, 'state', i.state,
                           'raise_group_id', i.raise_group_id) order by i.position, i.created_at, i.id), '[]'::jsonb)
                    from app.talk_digest_items i where i.note_id = n.id));
    end if;
  end if;
  return jsonb_build_object('state', n.state, 'requested_at', app.me_ts(n.requested_at), 'done_at', app.me_ts(n.done_at), 'body', v_body);
end $$;
revoke all on function app.task_note_json(uuid, uuid, date, text) from public;

-- まとめが読み始める日：前のまとめの日。無ければ 30 日前
create or replace function app.task_digest_since(p_member uuid, p_tenant uuid, p_today date) returns date
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(max(n.plan_date), p_today - 30) from app.task_day_notes n
   where n.tenant_id = p_tenant and n.member_id = p_member and n.kind = 'digest' and n.state = 'ready'
$$;
revoke all on function app.task_digest_since(uuid, uuid, date) from public;

-- 前のまとめの後の自分の会話（記憶に残さない会話は数えない・読まない）
create or replace function app.task_digest_talks(p_member uuid, p_tenant uuid, p_today date)
returns table (id uuid, title text, day date)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select c.id, c.title, (c.updated_at at time zone 'Asia/Tokyo')::date
    from conversations c
   where c.tenant_id = p_tenant and c.owner_member_id = p_member and c.deleted_at is null and not c.incognito
     and (c.updated_at at time zone 'Asia/Tokyo')::date < p_today
     and (c.updated_at at time zone 'Asia/Tokyo')::date >= app.task_digest_since(p_member, p_tenant, p_today)
$$;
revoke all on function app.task_digest_talks(uuid, uuid, date) from public;

create or replace function app.my_task_notes(p_date date, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_days int; v_talks int;
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  select count(distinct t.day)::int, count(*)::int into v_days, v_talks from app.task_digest_talks(v_me, v_tenant, p_today) t;
  return jsonb_build_object('ok', true, 'notes', jsonb_build_object(
    'date', p_date,
    'pc', case when app.account_pc_live(v_me) then 'live' else 'asleep' end,
    'backlog', jsonb_build_object('days', coalesce(v_days, 0), 'conversations', coalesce(v_talks, 0)),
    'letter', app.task_note_json(v_me, v_tenant, p_date, 'letter'),
    'candidates', app.task_note_json(v_me, v_tenant, p_date, 'candidates'),
    'evening', app.task_note_json(v_me, v_tenant, p_date, 'evening'),
    'digest', app.task_note_json(v_me, v_tenant, p_date, 'digest')));
end $$;
revoke all on function app.my_task_notes(date, date) from public;
grant execute on function app.my_task_notes(date, date) to kaname_app;

-- 指示文の材料（行の並び）。自分の担当・自分の会話だけ。ほかの人の担当の題は入れない
create or replace function app.task_note_material(p_date date, p_today date, p_kind text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_out jsonb;
begin
  if not app.task_day_ok() then return '[]'::jsonb; end if;
  if p_kind in ('letter', 'candidates') then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title, 'due_on', x.due_on,
                                                  'estimate_minutes', x.estimate_minutes)), '[]'::jsonb) into v_out
      from (select t.id, t.number, t.title, t.due_on, t.estimate_minutes
              from tickets t
             where t.tenant_id = v_tenant and t.deleted_at is null and t.assignee_member_id = v_me and t.completed_at is null
               and app.ticket_visible(t.id) and app.ticket_draft_ok(t.draft_import_id, v_me)
             order by t.due_on nulls last, t.created_at, t.id limit 100) x;
  elsif p_kind = 'evening' then
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'number', t.number, 'title', t.title, 'due_on', t.due_on,
                                                  'estimate_minutes', t.estimate_minutes) order by i.position), '[]'::jsonb) into v_out
      from daily_plans d join app.task_day_items i on i.daily_plan_id = d.id join tickets t on t.id = i.ticket_id
     where d.tenant_id = v_tenant and d.member_id = v_me and d.plan_date = p_date and d.deleted_at is null
       and t.completed_at is null and app.task_ticket_usable(t.id, v_me, v_tenant);
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'title', k.title,
             'lines', (select coalesce(jsonb_agg(left(coalesce(m.body, ''), 400) order by m.created_at, m.id), '[]'::jsonb)
                         from (select mm.body, mm.created_at, mm.id from messages mm
                                where mm.conversation_id = k.id and mm.tenant_id = v_tenant and mm.deleted_at is null
                                order by mm.created_at, mm.id limit 40) m))), '[]'::jsonb) into v_out
      from (select t.id, t.title from app.task_digest_talks(v_me, v_tenant, p_today) t order by t.day, t.id limit 30) k;
    -- 自分が決めた承認・差し戻し（題は自分が担当のチケットの物だけ）
    v_out := v_out || (
      select coalesce(jsonb_agg(jsonb_build_object(
               'decision', a.decision, 'number', a.number, 'title', a.title, 'note', left(coalesce(a.return_reason, a.note, ''), 400))
             order by a.decided_at, a.id), '[]'::jsonb)
        from (select ap.id, ap.decision, ap.decided_at, ap.return_reason, ap.note, tk.number, tk.title
                from approvals ap
                left join tickets tk on tk.id = ap.ticket_id and app.task_ticket_usable(tk.id, v_me, v_tenant)
               where ap.tenant_id = v_tenant and ap.approver_member_id = v_me and ap.deleted_at is null and ap.decided_at is not null
                 and (ap.decided_at at time zone 'Asia/Tokyo')::date < p_today
                 and (ap.decided_at at time zone 'Asia/Tokyo')::date >= app.task_digest_since(v_me, v_tenant, p_today)
               order by ap.decided_at, ap.id limit 50) a);
  end if;
  return v_out;
end $$;
revoke all on function app.task_note_material(date, date, text) from public;
grant execute on function app.task_note_material(date, date, text) to kaname_app;

-- 案を頼む：{ ok, job_id } か { error: 'forbidden' | 'not_today' | 'pc' | 'busy' | 'not_ready' }
--   指示文の中の「<<仕事の番号>>」を仕事の id に替える（囲みの印を仕事ごとにする）
create or replace function app.task_note_enqueue(p_date date, p_today date, p_kind text, p_prompt text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  n app.task_day_notes%rowtype;
  v_job uuid := gen_random_uuid();
  v_old uuid;
  v_note uuid;
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  if p_kind not in ('letter', 'candidates', 'evening', 'digest') then
    raise exception '案の種類が違う' using errcode = '22023';
  end if;
  if p_date <> p_today then return jsonb_build_object('error', 'not_today'); end if;
  if not app.account_pc_live(v_me) then return jsonb_build_object('error', 'pc'); end if;
  perform pg_advisory_xact_lock(hashtextextended('task_note:' || v_me::text || ':' || p_date::text || ':' || p_kind, 0));
  select * into n from app.task_day_notes
   where tenant_id = v_tenant and member_id = v_me and plan_date = p_date and kind = p_kind for update;
  if n.state = 'pending' and n.requested_at > now() - interval '10 minutes' then
    return jsonb_build_object('error', 'busy');
  end if;
  if p_kind = 'evening' and not exists (
       select 1 from daily_plans d
        where d.tenant_id = v_tenant and d.member_id = v_me and d.plan_date = p_date and d.deleted_at is null
          and d.committed_at is not null and d.closed_at is null) then
    return jsonb_build_object('error', 'not_ready');
  end if;
  if n.state = 'pending' then v_old := n.bridge_job_id; end if;   -- 10 分より古い pending：前の仕事をやめて積み直す

  if n.id is null then
    insert into app.task_day_notes (tenant_id, member_id, plan_date, kind, state)
      values (v_tenant, v_me, p_date, p_kind, 'pending') returning id into v_note;
  else
    v_note := n.id;
    if p_kind = 'digest' then delete from app.talk_digest_items where note_id = v_note; end if;
  end if;
  insert into bridge_jobs (id, tenant_id, member_id, prompt, created_by, kind, task_note_id)
    values (v_job, v_tenant, v_me, replace(p_prompt, '<<仕事の番号>>', v_job::text), v_me, 'task_' || p_kind, v_note);
  -- 案を先に新しい仕事へ向ける（前の仕事をやめても、引き金は新しい仕事を指す案を failed にしない）
  update app.task_day_notes
     set state = 'pending', bridge_job_id = v_job, body = null, failed_reason = null, requested_at = now(), done_at = null
   where id = v_note;
  if v_old is not null then
    update bridge_jobs set state_id = 'cancelled', finished_at = now()
     where id = v_old and state_id in ('queued', 'running', 'asking');
  end if;
  perform app.record_audit('task_note.requested', 'task_day_notes', v_note::text, 'C2',
    jsonb_build_object('kind', p_kind, 'date', p_date, 'job_id', v_job));
  return jsonb_build_object('ok', true, 'job_id', v_job);
end $$;
revoke all on function app.task_note_enqueue(date, date, text, text) from public;
grant execute on function app.task_note_enqueue(date, date, text, text) to kaname_app;

-- PC が案を返す。p_notes は口が種類ごとに整えた物（{ letter?, candidates?, evening?, digest? }・その種類の形に合わなければ鍵が無い）。
--   null＝その PC の人の、動いている案の仕事でない／{ ok, state: 'ready' | 'failed' | 'discarded' }／{ error: 'invalid', kind }
create or replace function app.task_note_report(p_session uuid, p_job uuid, p_notes jsonb, p_failed text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  j bridge_jobs%rowtype;
  n app.task_day_notes%rowtype;
  v jsonb; v_body jsonb; v_from date; e record; v_suggest uuid;
  v_prev_tenant text := current_setting('app.tenant_id', true);
begin
  if app.bridge_job_of(p_session, p_job) is null then return null; end if;
  select * into j from bridge_jobs
   where id = p_job and kind in ('task_letter', 'task_candidates', 'task_evening', 'task_digest')
     and state_id in ('running', 'asking') for update;
  if j.id is null then return null; end if;
  select * into n from app.task_day_notes where id = j.task_note_id for update;
  -- 捨てる：案の行が無い・もう pending でない・押し直されて別の仕事を指している
  if n.id is null or n.state <> 'pending' or n.bridge_job_id is distinct from j.id then
    update bridge_jobs set state_id = 'done', finished_at = now() where id = j.id;
    return jsonb_build_object('ok', true, 'state', 'discarded');
  end if;

  if p_failed is not null then
    update app.task_day_notes set state = 'failed', failed_reason = left(p_failed, 400), body = null, done_at = now() where id = n.id;
    update bridge_jobs set state_id = 'done', finished_at = now() where id = j.id;
    insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
      values (j.tenant_id, j.member_id, 'bridge', 'task_note.failed', 'task_day_notes', n.id::text, 'C2',
              jsonb_build_object('kind', n.kind), j.member_id);
    return jsonb_build_object('ok', true, 'state', 'failed');
  end if;

  v := p_notes->n.kind;
  if v is null or jsonb_typeof(v) <> 'object' then return jsonb_build_object('error', 'invalid', 'kind', n.kind); end if;
  if n.kind = 'letter' then
    v_body := v;
  elsif n.kind = 'candidates' then
    -- PC の印の口には会社の文脈が無い。使えるチケットかの確かめ（app.ticket_visible_for）が会社を読むので、仕事の会社を入れてから見て、後で戻す
    perform set_config('app.tenant_id', j.tenant_id::text, true);
    v_suggest := (app.task_uuid_list(jsonb_build_array(v->'suggest_ticket_id')))[1];
    if v_suggest is not null and not app.task_ticket_usable(v_suggest, j.member_id, j.tenant_id) then v_suggest := null; end if;
    v_body := jsonb_build_object(
      'ticket_ids', (select coalesce(jsonb_agg(x.id order by x.n), '[]'::jsonb)
                       from unnest(app.task_uuid_list(v->'ticket_ids')) with ordinality as x(id, n)
                      where app.task_ticket_usable(x.id, j.member_id, j.tenant_id)),
      'text', coalesce(v->>'text', ''),
      'suggest_ticket_id', v_suggest,
      'suggest_label', case when v_suggest is not null then v->>'suggest_label' end);
  elsif n.kind = 'evening' then
    perform set_config('app.tenant_id', j.tenant_id::text, true);
    v_body := jsonb_build_object(
      'lead', v->>'lead', 'text', v->>'text',
      'moves', (select coalesce(jsonb_agg(jsonb_build_object('ticket_id', m.value->>'ticket_id', 'to', m.value->>'to') order by m.n), '[]'::jsonb)
                  from jsonb_array_elements(case when jsonb_typeof(v->'moves') = 'array' then v->'moves' else '[]'::jsonb end)
                       with ordinality as m(value, n)
                 where app.task_ticket_usable((app.task_uuid_list(jsonb_build_array(m.value->'ticket_id')))[1], j.member_id, j.tenant_id)));
  else
    delete from app.talk_digest_items where note_id = n.id;
    for e in select value, ord from jsonb_array_elements(case when jsonb_typeof(v->'items') = 'array' then v->'items' else '[]'::jsonb end)
                    with ordinality as x(value, ord) order by ord loop
      insert into app.talk_digest_items (tenant_id, member_id, note_id, grp, title, note, state, position)
        values (j.tenant_id, j.member_id, n.id, e.value->>'group', e.value->>'title', coalesce(e.value->>'note', ''),
                case when e.value->>'group' = 'dropped' then 'removed' else 'kept' end, e.ord::int);
    end loop;
    -- 範囲：前のまとめの次の日〜その日（前のまとめが無ければ前の日から）
    select max(o.plan_date) + 1 into v_from from app.task_day_notes o
     where o.tenant_id = j.tenant_id and o.member_id = j.member_id and o.kind = 'digest' and o.state = 'ready' and o.plan_date < n.plan_date;
    v_body := jsonb_build_object(
      'from_on', coalesce(v_from, n.plan_date - 1), 'to_on', n.plan_date,
      'conversations', coalesce((v->>'conversations')::int, 0), 'decisions', coalesce((v->>'decisions')::int, 0));
  end if;
  perform set_config('app.tenant_id', coalesce(v_prev_tenant, ''), true);

  update app.task_day_notes set state = 'ready', body = v_body, failed_reason = null, done_at = now() where id = n.id;
  update bridge_jobs set state_id = 'done', finished_at = now() where id = j.id;
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (j.tenant_id, j.member_id, 'bridge', 'task_note.ready', 'task_day_notes', n.id::text, 'C2',
            jsonb_build_object('kind', n.kind), j.member_id);
  return jsonb_build_object('ok', true, 'state', 'ready');
end $$;
revoke all on function app.task_note_report(uuid, uuid, jsonb, text) from public;
grant execute on function app.task_note_report(uuid, uuid, jsonb, text) to kaname_app;

-- 仕事が止まった・やめた → その仕事を指す pending の案を failed に（G-15）
create or replace function app.task_note_job_stopped() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update app.task_day_notes set state = 'failed', failed_reason = coalesce(failed_reason, '仕事が止まりました'), done_at = now()
   where id = new.task_note_id and bridge_job_id = new.id and state = 'pending';
  return null;
end $$;
revoke all on function app.task_note_job_stopped() from public;
drop trigger if exists task_note_job_stopped on bridge_jobs;
create trigger task_note_job_stopped
  after update of state_id on bridge_jobs
  for each row
  when (new.task_note_id is not null and new.state_id in ('stopped', 'cancelled') and old.state_id is distinct from new.state_id)
  execute function app.task_note_job_stopped();

-- ---------------------------------------------------------------- ⑤ 印と見え方
-- 目標の形 { id, title }（題は最新の版の写しの title）
create or replace function app.task_goal_json(p_goal uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', g.id, 'title',
           coalesce((select v.snapshot->>'title' from goal_versions v
                      where v.goal_id = g.id and v.tenant_id = g.tenant_id order by v.version desc limit 1), ''))
    from goals g where g.id = p_goal
$$;
revoke all on function app.task_goal_json(uuid) from public;

-- 印を書く：{ ok, mark } か { error: 'not_found' | 'forbidden' | 'goal' }。p_patch は渡した鍵だけを変える
create or replace function app.ticket_task_mark_set(p_ticket uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  k app.ticket_task_marks%rowtype;
  v_goal uuid;
begin
  if v_me is null or v_tenant is null or not coalesce(app.member_ok(), false) then return jsonb_build_object('error', 'forbidden'); end if;
  if not exists (select 1 from tickets t where t.id = p_ticket and t.tenant_id = v_tenant and t.deleted_at is null)
     or not app.ticket_visible(p_ticket) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if not app.task_day_ok() or not app.ticket_writable(p_ticket) then return jsonb_build_object('error', 'forbidden'); end if;
  select * into k from app.ticket_task_marks where ticket_id = p_ticket for update;
  if p_patch ? 'next_move' then k.next_move := p_patch->>'next_move'; end if;
  if p_patch ? 'goal_state' then
    k.goal_state := p_patch->>'goal_state';
    k.goal_id := null;
    if k.goal_state = 'goal' then
      v_goal := (app.task_uuid_list(jsonb_build_array(p_patch->'goal_id')))[1];
      if v_goal is null or not exists (
           select 1 from goals g where g.id = v_goal and g.tenant_id = v_tenant and g.deleted_at is null and g.ended_at is null) then
        return jsonb_build_object('error', 'goal');
      end if;
      k.goal_id := v_goal;
    end if;
  end if;
  insert into app.ticket_task_marks (ticket_id, tenant_id, next_move, goal_state, goal_id, updated_by)
    values (p_ticket, v_tenant, k.next_move, k.goal_state, k.goal_id, v_me)
  on conflict (ticket_id) do update
    set next_move = excluded.next_move, goal_state = excluded.goal_state, goal_id = excluded.goal_id,
        updated_by = v_me, updated_at = now();
  perform app.record_audit('ticket.task_mark', 'tickets', p_ticket::text, 'C2',
    jsonb_build_object('goal_state', k.goal_state, 'has_next_move', k.next_move is not null));
  return jsonb_build_object('ok', true, 'mark', jsonb_build_object(
    'ticket_id', p_ticket, 'next_move', k.next_move, 'goal_state', k.goal_state,
    'goal', case when k.goal_id is not null then app.task_goal_json(k.goal_id) end));
end $$;
revoke all on function app.ticket_task_mark_set(uuid, jsonb) from public;
grant execute on function app.ticket_task_mark_set(uuid, jsonb) to kaname_app;

-- 詰まっている・引き継げる仕事・行き先のないタスク：{ ok, queue: { view, counts, rows（50 行まで）, more } }
create or replace function app.my_task_queue(p_view text, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_pc boolean;
  v_counts jsonb; v_rows jsonb; v_n int;
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  v_pc := app.account_pc_live(v_me);
  return (
    with open_t as (
      select t.* from tickets t
       where t.tenant_id = v_tenant and t.deleted_at is null and t.completed_at is null and t.assignee_member_id is not null
         and app.ticket_visible(t.id)
    ), q as (
      -- 詰まっている：自分の担当で、保留の理由・承認待ち・止まった実行・任せたが PC が閉じている
      select 'blocked'::text as view, t.id, b.kind, b.txt, t.updated_at as since
        from open_t t
        cross join lateral (
          select case
                   when nullif(btrim(coalesce(t.hold_reason, '')), '') is not null then 'hold'
                   when exists (select 1 from approvals a where a.ticket_id = t.id and a.tenant_id = v_tenant
                                   and a.status_id = 'pending' and a.deleted_at is null) then 'approval'
                   when (select r.status_id from action_runs r where r.ticket_id = t.id and r.deleted_at is null
                          order by r.created_at desc limit 1) = 'stopped' then 'stopped'
                   when t.delegated_to_clone and not v_pc then 'pc'
                 end as kind,
                 nullif(btrim(coalesce(t.hold_reason, '')), '') as txt) b
       where t.assignee_member_id = v_me and app.ticket_draft_ok(t.draft_import_id, v_me) and b.kind is not null
      union all
      -- 引き継げる仕事：自分のグループの、ほかの人が担当の終えていない物
      select 'pool', t.id, null, null, t.created_at
        from open_t t
       where t.assignee_member_id <> v_me
         and t.scope_id in (select sm.scope_id from scope_memberships sm
                             where sm.member_id = v_me and sm.tenant_id = v_tenant and sm.deleted_at is null)
      union all
      -- 行き先のないタスク：印が「まだ決めない」の物
      select 'orphan', t.id, 'no_goal', null, k.updated_at
        from open_t t join app.ticket_task_marks k on k.ticket_id = t.id and k.goal_state = 'none'
       where t.assignee_member_id = v_me and app.ticket_draft_ok(t.draft_import_id, v_me)
    ), ranked as (
      select q.*, t.number, t.title, t.stage_id, t.assignee_member_id, t.delegated_to_clone, t.due_on, t.estimate_minutes,
             row_number() over (partition by q.view order by t.due_on nulls last, t.created_at, t.id) as rn
        from q join tickets t on t.id = q.id
    )
    select jsonb_build_object('ok', true, 'queue', jsonb_build_object(
      'view', p_view,
      'counts', jsonb_build_object(
        'blocked', count(*) filter (where r.view = 'blocked'),
        'pool', count(*) filter (where r.view = 'pool'),
        'orphan', count(*) filter (where r.view = 'orphan')),
      'rows', coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'number', r.number, 'title', r.title, 'stage', app.task_stage_json(r.stage_id),
          'owner', jsonb_build_object('member_id', r.assignee_member_id,
                                      'name', (select coalesce(nullif(btrim(m.display_name), ''), '') from members m where m.id = r.assignee_member_id),
                                      'ai', r.delegated_to_clone),
          'due_on', r.due_on, 'estimate_minutes', r.estimate_minutes,
          'overdue', r.due_on is not null and r.due_on < p_today,
          'next_move', (select k.next_move from app.ticket_task_marks k where k.ticket_id = r.id),
          'reason', case when r.kind is not null then jsonb_build_object('kind', r.kind, 'text', r.txt) end,
          'since', app.me_ts(r.since),
          'goal', (select app.task_goal_json(k.goal_id) from app.ticket_task_marks k where k.ticket_id = r.id and k.goal_id is not null))
        order by r.rn) filter (where r.view = p_view and r.rn <= 50), '[]'::jsonb),
      'more', coalesce(max(r.rn) filter (where r.view = p_view), 0) > 50))
    from ranked r);
end $$;
revoke all on function app.my_task_queue(text, date) from public;
grant execute on function app.my_task_queue(text, date) to kaname_app;

-- まとめの 1 行を変える：{ ok, item } か { error: 'forbidden' | 'not_found' | 'invalid' }
--   learned＝題と補足を直せる・removed／kept／merged＝removed／kept／raise＝上げ先を変えられる・sent（sent の後は変えられない）／
--   dropped＝kept にすると learned に移る／upper＝変えられない
create or replace function app.talk_digest_item_update(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  i app.talk_digest_items%rowtype;
  v_state text := p_patch->>'state';
  v_group uuid;
  bad constant jsonb := jsonb_build_object('error', 'invalid');
begin
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into i from app.talk_digest_items where id = p_id and tenant_id = v_tenant and member_id = v_me for update;
  if i.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if i.grp = 'upper' or i.state = 'sent' then return bad; end if;
  if (p_patch ? 'title' or p_patch ? 'note') and i.grp <> 'learned' then return bad; end if;
  if p_patch ? 'raise_group_id' then
    if i.grp <> 'raise' then return bad; end if;
    v_group := (app.task_uuid_list(jsonb_build_array(p_patch->'raise_group_id')))[1];
    if v_group is null or not exists (select 1 from scopes s where s.id = v_group and s.tenant_id = v_tenant and s.deleted_at is null) then
      return bad;
    end if;
    i.raise_group_id := v_group;
  end if;
  if p_patch ? 'state' then
    if i.grp in ('learned', 'merged') and v_state in ('kept', 'removed') then i.state := v_state;
    elsif i.grp = 'raise' and v_state in ('kept', 'sent') then i.state := v_state;
    elsif i.grp = 'dropped' and v_state = 'kept' then i.state := 'kept'; i.grp := 'learned';
    elsif i.grp = 'dropped' and v_state = 'removed' then i.state := 'removed';
    else return bad;
    end if;
  end if;
  if p_patch ? 'title' then i.title := p_patch->>'title'; end if;
  if p_patch ? 'note' then i.note := coalesce(p_patch->>'note', ''); end if;
  update app.talk_digest_items
     set grp = i.grp, title = i.title, note = i.note, state = i.state, raise_group_id = i.raise_group_id, updated_at = now()
   where id = i.id;
  perform app.record_audit('talk_digest.item_changed', 'talk_digest_items', i.id::text, 'C2',
    jsonb_build_object('group', i.grp, 'state', i.state));
  return jsonb_build_object('ok', true, 'item', jsonb_build_object(
    'id', i.id, 'group', i.grp, 'title', i.title, 'note', i.note, 'state', i.state, 'raise_group_id', i.raise_group_id));
end $$;
revoke all on function app.talk_digest_item_update(uuid, jsonb) from public;
grant execute on function app.talk_digest_item_update(uuid, jsonb) to kaname_app;

insert into app.schema_migrations (name) values ('20261228100000_task_day.sql') on conflict do nothing;
