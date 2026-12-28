-- 20261229140000 仮説と施策（K-2054・D-210・画面 /hypotheses・行為 A27・関門 C2）
--   目標 → 課題 → 仮説 → 施策 → チケット → 検証 を 1 本につなぐ（D-035）。効かなかった仮説も消さない（D-035.3）。
--   表は 0008 の hypotheses・measures・validations を使い、足りない列だけを足す。施策とチケットの結びは app.measure_tickets。
--   目標の側（見える・直せる・木）は K-2053 の関数（app.goal_visible・app.goal_can_edit・app.goal_rows・20261229130000）を使う。
--   見る・書く役：管理者とグループの長（app.goal_lead）。その目標が見える物だけ・直せるのは目標を直せる人か、その仮説の担当の本人。
--   効き目（-100〜100）・件数・合計は DB が数える（口から受け取らない）。
--   関数の答えは { ok, … } か { error, field? }。中に begin／commit を書かない。もう一度当てても誤りにならない形

-- ---------------------------------------------------------------- ① 列と表
alter table hypotheses add column if not exists need text;
alter table hypotheses add column if not exists status text not null default 'candidate';
alter table hypotheses add column if not exists source text not null default 'person';
alter table hypotheses add column if not exists source_note_id uuid;
alter table hypotheses add column if not exists member_id uuid references members(id);
alter table hypotheses add column if not exists metric text;
alter table hypotheses add column if not exists metric_unit text;
alter table hypotheses add column if not exists baseline_value numeric;
alter table hypotheses add column if not exists target_value numeric;
alter table hypotheses add column if not exists judge_on date;
alter table hypotheses add column if not exists judged_at timestamptz;
alter table hypotheses add column if not exists learned text;
alter table hypotheses add column if not exists adopted_at timestamptz;
alter table hypotheses add column if not exists adopted_by uuid references members(id);
alter table hypotheses add column if not exists version integer not null default 1;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'hypotheses_status_ck') then
    alter table hypotheses add constraint hypotheses_status_ck
      check (status in ('candidate', 'running', 'worked', 'failed', 'unknown', 'dropped'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hypotheses_source_ck') then
    alter table hypotheses add constraint hypotheses_source_ck check (source in ('person', 'ai'));
  end if;
end $$;
create index if not exists hypotheses_live_idx on hypotheses (tenant_id, goal_id, created_at) where deleted_at is null;

alter table measures add column if not exists member_id uuid references members(id);
alter table measures add column if not exists budget_yen numeric;
alter table measures add column if not exists cost_yen numeric;
alter table measures add column if not exists starts_on date;
alter table measures add column if not exists ends_on date;
alter table measures add column if not exists draft_steps jsonb not null default '[]'::jsonb;   -- 採ると作るチケットの題（採るまで作らない）
alter table measures add column if not exists version integer not null default 1;

alter table validations add column if not exists hypothesis_id uuid references hypotheses(id);
alter table validations add column if not exists effect integer;
alter table validations add column if not exists confidence text;
alter table validations add column if not exists sample_size integer;
alter table validations add column if not exists note text;
create index if not exists validations_hypothesis_idx on validations (hypothesis_id, measured_at desc) where deleted_at is null;

create table if not exists app.measure_tickets (
  measure_id uuid not null references measures(id) on delete cascade,
  ticket_id uuid not null references tickets(id) on delete cascade,
  tenant_id uuid not null references tenants(id),
  created_at timestamptz not null default now(),
  created_by uuid references members(id),
  primary key (measure_id, ticket_id)
);
create index if not exists measure_tickets_ticket_idx on app.measure_tickets (tenant_id, ticket_id);
revoke all on app.measure_tickets from kaname_app;

-- ---------------------------------------------------------------- ② 助けの関数
-- 会社の管理者か、どこかのグループの長（閲覧のみ・依頼する人は入らない）
create or replace function app.goal_lead() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(app.member_ok(), false) and exists (
    select 1 from tenant_memberships tm
     where tm.tenant_id = app.tenant_id() and tm.member_id = app.user_id() and tm.status = 'active' and tm.deleted_at is null
       and (tm.role in ('admin', 'manager')
            or (tm.role = 'member' and exists (
                  select 1 from scope_memberships sm
                   where sm.tenant_id = tm.tenant_id and sm.member_id = tm.member_id and sm.role = 'manager' and sm.deleted_at is null))))
$$;
revoke all on function app.goal_lead() from public;

create or replace function app.hyp_person(p_member uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', m.id, 'name', m.display_name, 'ai', m.kind_id <> 'human')
    from members m where m.id = p_member and m.tenant_id = app.tenant_id()
$$;
revoke all on function app.hyp_person(uuid) from public;

-- 状態の字と色（画面の札と同じ言葉。ここ 1 か所）
create or replace function app.hyp_status_look(p_status text) returns text[]
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_status
    when 'candidate' then array['候補', 'neutral']
    when 'running' then array['試している', 'progress']
    when 'worked' then array['効いた', 'success']
    when 'failed' then array['効かなかった', 'danger']
    when 'unknown' then array['分からない', 'warning']
    else array['やめた', 'neutral'] end
$$;
revoke all on function app.hyp_status_look(text) from public;

-- 効き目：今 → 目標 の道のりのうち、どれだけ動いたか（-100〜100）。数が足りなければ null（作った数を出さない）
create or replace function app.hyp_effect(p_from numeric, p_to numeric, p_now numeric) returns integer
language sql immutable set search_path = public, app, pg_temp as $$
  select case when p_from is null or p_to is null or p_now is null or p_from = p_to then null
              else greatest(-100, least(100, round((p_now - p_from) / (p_to - p_from) * 100)))::int end
$$;
revoke all on function app.hyp_effect(numeric, numeric, numeric) from public;

create or replace function app.hyp_can_edit(h hypotheses) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.goal_lead() and (h.member_id is not distinct from app.user_id() or coalesce(app.goal_can_edit(h.goal_id), false))
$$;
revoke all on function app.hyp_can_edit(hypotheses) from public;

-- 施策 1 つの中身。チケットは見ている人に見える物だけ
create or replace function app.hyp_measure_json(m measures) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', m.id, 'title', coalesce(m.statement, ''), 'owner', app.hyp_person(m.member_id),
    'budget_yen', m.budget_yen, 'cost_yen', m.cost_yen,
    'starts_on', to_char(m.starts_on, 'YYYY-MM-DD'), 'ends_on', to_char(m.ends_on, 'YYYY-MM-DD'),
    'draft_steps', m.draft_steps, 'version', m.version,
    'minutes', (select sum(t.actual_minutes)::int from app.measure_tickets mt join tickets t on t.id = mt.ticket_id
                 where mt.measure_id = m.id and t.deleted_at is null),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'number', t.number, 'title', t.title, 'done', t.completed_at is not null,
               'due_on', to_char(t.due_on, 'YYYY-MM-DD'), 'start_on', to_char(t.start_on, 'YYYY-MM-DD'),
               'stage', s.name, 'color_key', s.color_key, 'owner', app.hyp_person(t.assignee_member_id))
             order by mt.created_at, t.id)
        from app.measure_tickets mt join tickets t on t.id = mt.ticket_id left join ticket_stages s on s.id = t.stage_id
       where mt.measure_id = m.id and t.deleted_at is null and app.ticket_visible(t.id)), '[]'::jsonb))
$$;
revoke all on function app.hyp_measure_json(measures) from public;

-- 仮説 1 件の中身
create or replace function app.hyp_json(h hypotheses) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', h.id, 'goal_id', h.goal_id, 'need', h.need, 'title', coalesce(h.statement, ''), 'reason', h.evidence,
    'status', h.status, 'source', h.source, 'created_by', app.hyp_person(h.created_by), 'created_at', h.created_at,
    'owner', app.hyp_person(h.member_id), 'mine', h.member_id is not distinct from app.user_id(),
    'can_edit', app.hyp_can_edit(h), 'version', h.version,
    'metric', h.metric, 'unit', h.metric_unit, 'baseline', h.baseline_value, 'target', h.target_value,
    'judge_on', to_char(h.judge_on, 'YYYY-MM-DD'), 'judged_at', h.judged_at, 'adopted_at', h.adopted_at, 'learned', h.learned,
    'results', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'value', v.measured_value, 'verdict', v.verdict_id, 'effect', v.effect, 'confidence', v.confidence,
               'sample_size', v.sample_size, 'note', v.note, 'at', v.measured_at, 'by', app.hyp_person(v.created_by))
             order by v.measured_at desc, v.id)
        from validations v where v.hypothesis_id = h.id and v.tenant_id = h.tenant_id and v.deleted_at is null), '[]'::jsonb),
    'measures', coalesce((
      select jsonb_agg(app.hyp_measure_json(m) order by m.created_at, m.id)
        from measures m where m.hypothesis_id = h.id and m.tenant_id = h.tenant_id and m.deleted_at is null), '[]'::jsonb))
$$;
revoke all on function app.hyp_json(hypotheses) from public;

-- 書く前の確かめと鍵：直せる仮説の行を for update で取る。断りは p_error に入る
create or replace function app.hyp_lock(p_id uuid, p_version int, out h hypotheses, out p_error text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if not app.goal_lead() then p_error := 'forbidden'; return; end if;
  select * into h from hypotheses x where x.id = p_id and x.tenant_id = app.tenant_id() and x.deleted_at is null for update;
  if h.id is null or not coalesce(app.goal_visible(h.goal_id), false) then p_error := 'not_found'; return; end if;
  if not app.hyp_can_edit(h) then p_error := 'forbidden'; return; end if;
  if p_version is not null and p_version <> h.version then p_error := 'stale'; end if;
end $$;
revoke all on function app.hyp_lock(uuid, int) from public;

-- 台帳からチケットを作る関数（20261228201900）に期限を足す。作った後に期限を書き替えると、更新の行の無い変わりになる（K-1467）ので、作る時に入れる。
--   台帳の呼び手（引数 4 つ）は、期限なしのまま同じに動く
drop function if exists app.ledger_ticket_make(uuid, text, text, uuid);
create or replace function app.ledger_ticket_make(p_scope uuid, p_title text, p_note text, p_assignee uuid, p_due date default null) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_kind uuid; v_stage uuid; v_id uuid; v_number text; v_sid uuid;
  v_note text := coalesce(p_note, '');
  v_body jsonb;
begin
  select k.id into v_kind from ticket_kinds k
   where k.tenant_id = v_tenant and k.deleted_at is null order by k.position, k.id limit 1;
  select s.id into v_stage from ticket_stages s
   where s.tenant_id = v_tenant and s.deleted_at is null order by s.position, s.id limit 1;
  if v_kind is null or v_stage is null or not app.ticket_member_ok(v_tenant, p_assignee) then
    raise exception '台帳からチケットを作れない（種別・段・担当）' using errcode = '22023';
  end if;
  v_body := jsonb_build_object(
    'doc', jsonb_build_object('type', 'doc', 'content',
      case when v_note = '' then '[]'::jsonb
           else jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content',
                  jsonb_build_array(jsonb_build_object('type', 'text', 'text', v_note)))) end),
    'text', v_note);
  insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, priority, due_on, created_by, updated_by)
    values (v_tenant, p_scope, 'pending', v_kind, v_stage, p_title, p_assignee, 'mid', p_due, v_me, v_me)
    returning id, number into v_id, v_number;
  insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
    values (v_tenant, v_id, 'body', 0, v_body, 1, v_me, v_me) returning id into v_sid;
  insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, created_by)
    values (v_tenant, v_id, v_sid, 1, v_body, v_me, v_me);
  if p_assignee <> v_me then
    insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
      values (v_tenant, p_assignee, 'inapp', 'ticket.assigned', jsonb_build_object('ticket_id', v_id, 'number', v_number, 'title', p_title),
              'ticket_assigned:' || v_id || ':' || p_assignee, v_me);
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number, 'title', p_title);
end $$;
revoke all on function app.ledger_ticket_make(uuid, text, text, uuid, date) from public;

-- 施策からチケットを 1 つ作る（目標の印と、施策との結びを付ける）
create or replace function app.hyp_ticket_make(p_goal uuid, p_measure uuid, p_scope uuid, p_title text, p_note text, p_assignee uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_id uuid;
begin
  v_id := (app.ledger_ticket_make(p_scope, p_title, p_note, p_assignee, p_due)->>'id')::uuid;
  insert into app.measure_tickets (measure_id, ticket_id, tenant_id, created_by) values (p_measure, v_id, app.tenant_id(), app.user_id());
  insert into app.ticket_task_marks (ticket_id, tenant_id, goal_state, goal_id, updated_by)
    values (v_id, app.tenant_id(), 'goal', p_goal, app.user_id())
    on conflict (ticket_id) do update set goal_state = 'goal', goal_id = excluded.goal_id, updated_by = excluded.updated_by, updated_at = now();
  return v_id;
end $$;
revoke all on function app.hyp_ticket_make(uuid, uuid, uuid, text, text, uuid, date) from public;

-- 施策の手順（チケットの題）を全部チケットにして、手順を空にする。作ったチケットの id を返す
create or replace function app.hyp_steps_make(h hypotheses, m measures) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  s record;
  v_made jsonb := '[]'::jsonb;
begin
  for s in select e.v as title from jsonb_array_elements_text(m.draft_steps) with ordinality as e(v, n) order by e.n loop
    v_made := v_made || to_jsonb(app.hyp_ticket_make(h.goal_id, m.id, m.scope_id, s.title, coalesce(m.statement, ''),
                                                     coalesce(m.member_id, h.member_id, app.user_id()), m.ends_on));
  end loop;
  update measures set draft_steps = '[]'::jsonb, updated_by = app.user_id() where id = m.id and draft_steps <> '[]'::jsonb;
  return v_made;
end $$;
revoke all on function app.hyp_steps_make(hypotheses, measures) from public;

-- 施策の中身（足す・直す）の確かめ：担当は会社の人・AI社員、期間は始まりが先
create or replace function app.hyp_measure_bad(p jsonb) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
    when p->>'owner_id' is not null and not app.ticket_member_ok(app.tenant_id(), (p->>'owner_id')::uuid) then 'owner_id'
    when (p->>'starts_on')::date > (p->>'ends_on')::date then 'ends_on' end
$$;
revoke all on function app.hyp_measure_bad(jsonb) from public;

create or replace function app.hyp_measure_add(h hypotheses, p jsonb) returns uuid
language sql security definer set search_path = public, app, pg_temp as $$
  insert into measures (tenant_id, scope_id, hypothesis_id, statement, member_id, budget_yen, cost_yen, starts_on, ends_on, draft_steps, created_by, updated_by)
    values (h.tenant_id, h.scope_id, h.id, p->>'title', coalesce((p->>'owner_id')::uuid, h.member_id), (p->>'budget_yen')::numeric,
            (p->>'cost_yen')::numeric, (p->>'starts_on')::date, (p->>'ends_on')::date, coalesce(p->'steps', '[]'::jsonb), app.user_id(), app.user_id())
    returning id
$$;
revoke all on function app.hyp_measure_add(hypotheses, jsonb) from public;

-- ---------------------------------------------------------------- ③ 読む
create or replace function app.hypothesis_list() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if not app.goal_lead() then return jsonb_build_object('error', 'forbidden'); end if;
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'today', to_char((now() at time zone 'Asia/Tokyo')::date, 'YYYY-MM-DD'),
    'goals', coalesce((select jsonb_agg(to_jsonb(g)) from app.goal_rows(true) g), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(app.hyp_json(h) order by h.created_at, h.id)
        from hypotheses h
       where h.tenant_id = app.tenant_id() and h.deleted_at is null
         and h.goal_id in (select g.id from app.goal_rows(true) g)), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.display_name, 'ai', m.kind_id <> 'human') order by m.kind_id desc, m.display_name, m.id)
        from members m
       where m.tenant_id = app.tenant_id() and m.kind_id in ('human', 'ai_employee') and app.ticket_member_ok(m.tenant_id, m.id)), '[]'::jsonb),
    'ideas', coalesce((
      select jsonb_agg(jsonb_build_object('ref', n->>'ref', 'state', n->>'state', 'text', n->'body'->>'text',
                                          'failed_reason', n->>'failed_reason', 'requested_at', n->>'requested_at', 'done_at', n->>'done_at'))
        from jsonb_array_elements(coalesce(app.goal_ai_notes_of('hypothesis_ideas'), '[]'::jsonb)) n), '[]'::jsonb)));
end $$;
revoke all on function app.hypothesis_list() from public;
grant execute on function app.hypothesis_list() to kaname_app;

-- ---------------------------------------------------------------- ④ 書く
create or replace function app.hypothesis_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  g goals%rowtype;
  h hypotheses%rowtype;
  v_bad text;
begin
  if not app.goal_lead() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into g from goals where id = (p->>'goal_id')::uuid and tenant_id = app.tenant_id() and deleted_at is null for share;
  if g.id is null or not coalesce(app.goal_visible(g.id), false) then return jsonb_build_object('error', 'bad_goal', 'field', 'goal_id'); end if;
  if g.ended_at is not null then return jsonb_build_object('error', 'bad_goal', 'field', 'goal_id'); end if;
  if p->>'owner_id' is not null and not app.ticket_member_ok(g.tenant_id, (p->>'owner_id')::uuid) then
    return jsonb_build_object('error', 'bad_owner', 'field', 'owner_id');
  end if;
  if jsonb_typeof(p->'measure') = 'object' then
    v_bad := app.hyp_measure_bad(p->'measure');
    if v_bad is not null then return jsonb_build_object('error', 'bad_measure', 'field', 'measure.' || v_bad); end if;
  end if;
  insert into hypotheses (tenant_id, scope_id, goal_id, statement, evidence, need, metric, metric_unit, baseline_value, target_value, judge_on, member_id, created_by, updated_by)
    values (g.tenant_id, g.scope_id, g.id, p->>'title', p->>'reason', p->>'need', p->>'metric', p->>'unit', (p->>'baseline')::numeric,
            (p->>'target')::numeric, (p->>'judge_on')::date, coalesce((p->>'owner_id')::uuid, v_me), v_me, v_me)
    returning * into h;
  if jsonb_typeof(p->'measure') = 'object' then perform app.hyp_measure_add(h, p->'measure'); end if;
  perform app.record_audit('hypotheses.create', 'hypotheses', h.id::text, 'C2', jsonb_build_object('goal_id', g.id));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h));
end $$;
revoke all on function app.hypothesis_create(jsonb) from public;
grant execute on function app.hypothesis_create(jsonb) to kaname_app;

-- 渡した鍵だけを変える
create or replace function app.hypothesis_update(p_id uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
  v_goal goals%rowtype;
begin
  select * into l from app.hyp_lock(p_id, p_version);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  if p ? 'goal_id' and (p->>'goal_id')::uuid is distinct from h.goal_id then
    select * into v_goal from goals where id = (p->>'goal_id')::uuid and tenant_id = h.tenant_id and deleted_at is null and ended_at is null for share;
    if v_goal.id is null or not coalesce(app.goal_visible(v_goal.id), false) then
      return jsonb_build_object('error', 'bad_goal', 'field', 'goal_id');
    end if;
    h.goal_id := v_goal.id;
    h.scope_id := v_goal.scope_id;
  end if;
  if p ? 'owner_id' then
    if p->>'owner_id' is null or not app.ticket_member_ok(h.tenant_id, (p->>'owner_id')::uuid) then
      return jsonb_build_object('error', 'bad_owner', 'field', 'owner_id');
    end if;
    h.member_id := (p->>'owner_id')::uuid;
  end if;
  update hypotheses set
    goal_id = h.goal_id, scope_id = h.scope_id, member_id = h.member_id,
    statement = case when p ? 'title' then p->>'title' else statement end,
    evidence = case when p ? 'reason' then p->>'reason' else evidence end,
    need = case when p ? 'need' then p->>'need' else need end,
    metric = case when p ? 'metric' then p->>'metric' else metric end,
    metric_unit = case when p ? 'unit' then p->>'unit' else metric_unit end,
    baseline_value = case when p ? 'baseline' then (p->>'baseline')::numeric else baseline_value end,
    target_value = case when p ? 'target' then (p->>'target')::numeric else target_value end,
    judge_on = case when p ? 'judge_on' then (p->>'judge_on')::date else judge_on end,
    learned = case when p ? 'learned' then p->>'learned' else learned end,
    version = version + 1, updated_by = app.user_id()
   where id = h.id returning * into h;
  -- 目標を替えたら、施策のグループとチケットの目標の印も替える
  if v_goal.id is not null then
    update measures set scope_id = h.scope_id, updated_by = app.user_id() where hypothesis_id = h.id and deleted_at is null;
    update app.ticket_task_marks k set goal_state = 'goal', goal_id = h.goal_id, updated_by = app.user_id(), updated_at = now()
     where k.ticket_id in (select mt.ticket_id from app.measure_tickets mt join measures m on m.id = mt.measure_id where m.hypothesis_id = h.id);
  end if;
  -- 見る数字を変えたら、残っている検証の効き目を数え直す
  if p ?| array['baseline', 'target'] then
    update validations v set effect = app.hyp_effect(h.baseline_value, h.target_value, v.measured_value)
     where v.hypothesis_id = h.id and v.deleted_at is null;
  end if;
  perform app.record_audit('hypotheses.update', 'hypotheses', h.id::text, 'C2',
    jsonb_build_object('version', h.version, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p) k)));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h));
end $$;
revoke all on function app.hypothesis_update(uuid, int, jsonb) from public;
grant execute on function app.hypothesis_update(uuid, int, jsonb) to kaname_app;

-- 採る（adopt）・落とす（drop）・戻す（reopen）。採ると施策の手順をチケットにする（1 回だけ）
create or replace function app.hypothesis_status(p_id uuid, p_version int, p_action text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
  v_to text;
  m measures%rowtype;
  v_made jsonb := '[]'::jsonb;
  v_first boolean;
begin
  if p_action not in ('adopt', 'drop', 'reopen') then raise exception '知らない操作' using errcode = '22023'; end if;
  select * into l from app.hyp_lock(p_id, p_version);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  v_to := case
    when p_action = 'adopt' and h.status = 'candidate' then 'running'
    when p_action = 'drop' and h.status in ('candidate', 'running') then 'dropped'
    when p_action = 'reopen' and h.status = 'dropped' then case when h.adopted_at is null then 'candidate' else 'running' end
    when p_action = 'reopen' and h.status in ('worked', 'failed', 'unknown') then 'running' end;
  if v_to is null then return jsonb_build_object('error', 'state'); end if;
  v_first := p_action = 'adopt' and h.adopted_at is null;
  update hypotheses set status = v_to, version = version + 1, updated_by = app.user_id(),
         adopted_at = case when v_first then now() else adopted_at end,
         adopted_by = case when v_first then app.user_id() else adopted_by end,
         judged_at = case when p_action = 'reopen' then null else judged_at end
   where id = h.id returning * into h;
  if v_first then
    for m in select * from measures x where x.hypothesis_id = h.id and x.deleted_at is null order by x.created_at, x.id for update loop
      v_made := v_made || app.hyp_steps_make(h, m);
    end loop;
  end if;
  perform app.record_audit('hypotheses.' || p_action, 'hypotheses', h.id::text, 'C2',
    jsonb_build_object('status', h.status, 'tickets', v_made));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h), 'made', v_made);
end $$;
revoke all on function app.hypothesis_status(uuid, int, text) from public;
grant execute on function app.hypothesis_status(uuid, int, text) to kaname_app;

-- 判定を残す（効いた・効かなかった・分からない）。効き目は DB が数える。前の判定は消さない
create or replace function app.hypothesis_result(p_id uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
begin
  select * into l from app.hyp_lock(p_id, p_version);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  if h.status not in ('running', 'worked', 'failed', 'unknown') then return jsonb_build_object('error', 'state'); end if;
  insert into validations (tenant_id, hypothesis_id, measured_value, verdict_id, measured_at, effect, confidence, sample_size, note, created_by, updated_by)
    values (h.tenant_id, h.id, (p->>'value')::numeric, p->>'verdict', now(),
            app.hyp_effect(h.baseline_value, h.target_value, (p->>'value')::numeric),
            p->>'confidence', (p->>'sample_size')::int, p->>'note', app.user_id(), app.user_id());
  update hypotheses set status = p->>'verdict', judged_at = now(), version = version + 1, updated_by = app.user_id(),
         learned = case when p ? 'note' and p->>'note' is not null then p->>'note' else learned end,
         judge_on = case when p->>'next_judge_on' is not null then (p->>'next_judge_on')::date else judge_on end
   where id = h.id returning * into h;
  perform app.record_audit('hypotheses.result', 'hypotheses', h.id::text, 'C2', jsonb_build_object('verdict', p->>'verdict'));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h));
end $$;
revoke all on function app.hypothesis_result(uuid, int, jsonb) from public;
grant execute on function app.hypothesis_result(uuid, int, jsonb) to kaname_app;

create or replace function app.hypothesis_measure_create(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
  v_err text;
  v_id uuid;
  m measures%rowtype;
  v_made jsonb := '[]'::jsonb;
begin
  select * into l from app.hyp_lock(p_id, null);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  if h.status = 'dropped' then return jsonb_build_object('error', 'state'); end if;
  v_err := app.hyp_measure_bad(p);
  if v_err is not null then return jsonb_build_object('error', 'bad_measure', 'field', v_err); end if;
  v_id := app.hyp_measure_add(h, p);
  -- 採った後に足した施策の手順は、その場でチケットにする（採る前の物は、採った時に作る）
  if h.adopted_at is not null then
    select * into m from measures where id = v_id;
    v_made := app.hyp_steps_make(h, m);
  end if;
  perform app.record_audit('measures.create', 'measures', v_id::text, 'C2', jsonb_build_object('hypothesis_id', h.id, 'tickets', v_made));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h));
end $$;
revoke all on function app.hypothesis_measure_create(uuid, jsonb) from public;
grant execute on function app.hypothesis_measure_create(uuid, jsonb) to kaname_app;

-- 施策を直す（予算・期間・使ったお金・担当・題）。渡した鍵だけを変える
create or replace function app.hypothesis_measure_update(p_id uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
  m measures%rowtype;
  v_err text;
  v_hyp uuid;
begin
  if not app.goal_lead() then return jsonb_build_object('error', 'forbidden'); end if;
  select hypothesis_id into v_hyp from measures where id = p_id and tenant_id = app.tenant_id() and deleted_at is null;
  if v_hyp is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into l from app.hyp_lock(v_hyp, null);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  select * into m from measures where id = p_id and deleted_at is null for update;
  if m.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if m.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  v_err := app.hyp_measure_bad(jsonb_build_object('starts_on', m.starts_on, 'ends_on', m.ends_on) || p);
  if v_err is not null then return jsonb_build_object('error', 'bad_measure', 'field', v_err); end if;
  update measures set
    statement = case when p ? 'title' then p->>'title' else statement end,
    member_id = case when p->>'owner_id' is not null then (p->>'owner_id')::uuid else member_id end,
    budget_yen = case when p ? 'budget_yen' then (p->>'budget_yen')::numeric else budget_yen end,
    cost_yen = case when p ? 'cost_yen' then (p->>'cost_yen')::numeric else cost_yen end,
    starts_on = case when p ? 'starts_on' then (p->>'starts_on')::date else starts_on end,
    ends_on = case when p ? 'ends_on' then (p->>'ends_on')::date else ends_on end,
    version = version + 1, updated_by = app.user_id()
   where id = m.id returning * into m;
  perform app.record_audit('measures.update', 'measures', m.id::text, 'C2',
    jsonb_build_object('version', m.version, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p) k)));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h));
end $$;
revoke all on function app.hypothesis_measure_update(uuid, int, jsonb) from public;
grant execute on function app.hypothesis_measure_update(uuid, int, jsonb) to kaname_app;

-- 施策からチケットを足す（採った後だけ）
create or replace function app.hypothesis_ticket_create(p_measure uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  h hypotheses%rowtype;
  l record;
  m measures%rowtype;
  v_who uuid;
  v_ticket uuid;
begin
  if not app.goal_lead() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into m from measures where id = p_measure and tenant_id = app.tenant_id() and deleted_at is null;
  if m.id is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into l from app.hyp_lock(m.hypothesis_id, null);
  if l.p_error is not null then return jsonb_build_object('error', l.p_error); end if;
  h := l.h;
  if h.status in ('candidate', 'dropped') then return jsonb_build_object('error', 'state'); end if;
  v_who := coalesce((p->>'assignee_id')::uuid, m.member_id, h.member_id, app.user_id());
  if not app.ticket_member_ok(h.tenant_id, v_who) then return jsonb_build_object('error', 'bad_owner', 'field', 'assignee_id'); end if;
  v_ticket := app.hyp_ticket_make(h.goal_id, m.id, h.scope_id, p->>'title', coalesce(m.statement, ''), v_who, (p->>'due_on')::date);
  perform app.record_audit('measures.ticket', 'measures', m.id::text, 'C2', jsonb_build_object('ticket_id', v_ticket));
  return jsonb_build_object('ok', true, 'data', app.hyp_json(h), 'made', jsonb_build_array(v_ticket));
end $$;
revoke all on function app.hypothesis_ticket_create(uuid, jsonb) from public;
grant execute on function app.hypothesis_ticket_create(uuid, jsonb) to kaname_app;

insert into app.schema_migrations (name) values ('20261229140000_hypotheses.sql') on conflict do nothing;
