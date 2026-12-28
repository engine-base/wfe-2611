-- 20261229130000 目標の土台（K-2053・D-209・D-032・D-034・D-035・D-061・D-200.9・関門 C2）
--   目標・配分・改訂の画面（K-2053）と、自分の進み・仮説と施策・ふりかえり（K-2054）が同じ物を読む。形の約束は変えない。
-- ① 表：goals の列（持ち主・題・理由・実績の出どころ）／goal_allocations の列（配られた側の目標）／app.goal_entries（実績の記録）／
--    app.goal_layer_rules（層ごとの見せる範囲と配り方）／app.goal_ai_notes（AI に頼んだ案）
-- ② 見える・直せる：app.goal_ok・app.goal_visible・app.goal_can_edit
-- ③ 数：app.goal_actual（積み上げた実績）・app.goal_series・app.goal_allocated・app.goal_unallocated・app.goal_rows
-- ④ 実績を足す：app.goal_entry_add
-- ⑤ 差し込み口：app.goal_plan_rows・app.goal_spend（中身は K-2054）
-- ⑥ AI の仕事 goal_ai：頼む・返す・止まった時（Bridge の約束の版 8）
--   アプリの役は app の表に直に触れない。会社の境は関数の中で app.tenant_id() と突き合わせる。断りは { error: '…' } で返す

-- ---------------------------------------------------------------- ① 表
insert into rollup_kinds (key, label) values
  ('sum', 'そのまま足す'), ('avg', '平均する'), ('convert', '変換して足す'), ('none', '足さない')
on conflict (key) do nothing;

alter table goals add column if not exists owner_kind text not null default 'scope';
alter table goals add column if not exists owner_member_id uuid references members(id);
alter table goals add column if not exists title text;
alter table goals add column if not exists why text;
alter table goals add column if not exists actual_from text not null default 'manual';
alter table goals add column if not exists entry_mode text not null default 'add';
alter table goals add column if not exists revised_at timestamptz;
-- この目標だけの配り方と見せる相手（null は層の決まりのとおり）
alter table goals add column if not exists hand_mode text;
alter table goals add column if not exists show_to text;
alter table goals add column if not exists create_key text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'goals_owner_check') then
    alter table goals add constraint goals_owner_check
      check (owner_kind in ('scope', 'member', 'ai') and (owner_kind = 'scope') = (owner_member_id is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'goals_words_check') then
    alter table goals add constraint goals_words_check
      check (actual_from in ('manual', 'tickets') and entry_mode in ('add', 'latest')
             and (hand_mode is null or hand_mode in ('agree', 'direct'))
             and (show_to is null or show_to in ('top', 'managers', 'group', 'owner', 'all')));
  end if;
end $$;
create index if not exists goals_tenant_parent_idx on goals (tenant_id, parent_id) where deleted_at is null;
create unique index if not exists goals_create_key_uidx on goals (tenant_id, created_by, create_key) where create_key is not null;

alter table goal_allocations add column if not exists child_goal_id uuid references goals(id);
-- 受けた時の数（配り直して合意を待つ間・断られた時は、前に受けた数が生きる）
alter table goal_allocations add column if not exists agreed_value numeric;
alter table goal_allocations add column if not exists answered_at timestamptz;
create unique index if not exists goal_allocations_child_uidx on goal_allocations (child_goal_id) where child_goal_id is not null and deleted_at is null;
create index if not exists goal_allocations_goal_idx on goal_allocations (tenant_id, goal_id) where deleted_at is null;

create table if not exists app.goal_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  goal_id uuid not null references goals(id),
  occurred_on date not null,
  value numeric not null,
  note text check (char_length(note) <= 400),
  entry_key text check (char_length(entry_key) <= 200),
  created_by uuid not null references members(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists goal_entries_goal_idx on app.goal_entries (goal_id, occurred_on) where deleted_at is null;
create unique index if not exists goal_entries_key_uidx on app.goal_entries (tenant_id, created_by, entry_key) where entry_key is not null;
revoke all on app.goal_entries from kaname_app;

-- 層ごとの決まり。rule_key：scope:<範囲の id>（その範囲の目標）・member（個人の目標）・ai（自分のAI の目標）・layer:<層の id>（その層へ配る時）
create table if not exists app.goal_layer_rules (
  tenant_id uuid not null references tenants(id),
  rule_key text not null check (char_length(rule_key) <= 80),
  show_to text check (show_to in ('top', 'managers', 'group', 'owner', 'all')),
  down text check (down in ('all', 'groups', 'members', 'ai', 'none')),
  side text check (side in ('show', 'hide')),
  hand_mode text check (hand_mode in ('agree', 'direct')),
  version int not null default 1,
  updated_by uuid not null references members(id),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, rule_key)
);
revoke all on app.goal_layer_rules from kaname_app;

create table if not exists app.goal_ai_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  kind text not null check (char_length(kind) between 1 and 60),
  ref text not null check (char_length(ref) between 1 and 80),
  state text not null check (state in ('pending', 'ready', 'failed')),
  bridge_job_id uuid references bridge_jobs(id),
  body jsonb,
  failed_reason text,
  requested_at timestamptz not null default now(),
  done_at timestamptz,
  unique (tenant_id, member_id, kind, ref)
);
revoke all on app.goal_ai_notes from kaname_app;

-- 題は版が正本（agent_goal_set も版に書く）。goals.title は版を足すたびに合わせる写し
create or replace function app.goal_title_sync() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.goal_id is not null and nullif(btrim(new.name), '') is not null then
    update goals set title = btrim(new.name) where id = new.goal_id and title is distinct from btrim(new.name);
  end if;
  return null;
end $$;
revoke all on function app.goal_title_sync() from public;
drop trigger if exists goal_title_sync on goal_versions;
create trigger goal_title_sync after insert on goal_versions for each row execute function app.goal_title_sync();
update goals g set title = app.goal_name(g.id) where g.title is null;

-- 目標の形 { id, title }：題は版の写しの title でなく、目標の名前（K-2017 の形のまま・読む所だけ直す）
create or replace function app.task_goal_json(p_goal uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', g.id, 'title', coalesce(nullif(btrim(g.title), ''), app.goal_name(g.id)))
    from goals g where g.id = p_goal
$$;
revoke all on function app.task_goal_json(uuid) from public;

-- ---------------------------------------------------------------- ② 見える・直せる
create or replace function app.goal_today() returns date
language sql stable set search_path = public, app, pg_temp as $$
  select (now() at time zone 'Asia/Tokyo')::date
$$;
revoke all on function app.goal_today() from public;

-- 目標の画面を使える人（依頼する人・ゲスト・客は使えない）
create or replace function app.goal_ok() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.user_id() is not null and app.tenant_id() is not null and coalesce(app.member_ok(), false)
     and coalesce(app.task_day_role(), 'requester') <> 'requester'
$$;
revoke all on function app.goal_ok() from public;
grant execute on function app.goal_ok() to kaname_app;

-- 範囲の決まり：その範囲に決めが在ればそれ。無ければ上の範囲（会社の根は含めない）の決め。どこにも無ければ既定（会社＝経営層だけ・グループ＝全員）
create or replace function app.goal_scope_rule(p_scope uuid, p_field text) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_at uuid := p_scope; v_parent uuid; v_n int := 0; v text; r app.goal_layer_rules%rowtype; v_root boolean;
begin
  select s.parent_id is null into v_root from scopes s where s.id = p_scope and s.tenant_id = app.tenant_id();
  while v_at is not null and v_n < 50 loop
    select s.parent_id into v_parent from scopes s where s.id = v_at;
    if v_parent is null and v_n > 0 then exit; end if;
    select * into r from app.goal_layer_rules where tenant_id = app.tenant_id() and rule_key = 'scope:' || v_at::text;
    v := case p_field when 'show_to' then r.show_to when 'down' then r.down when 'side' then r.side end;
    if v is not null then return v; end if;
    v_at := v_parent;
    v_n := v_n + 1;
  end loop;
  return case p_field when 'show_to' then case when v_root then 'top' else 'group' end when 'down' then 'all' else 'hide' end;
end $$;
revoke all on function app.goal_scope_rule(uuid, text) from public;

-- 見ている人がその範囲か、その下の範囲の人か（p_manager＝マネージャーだけ）
create or replace function app.goal_in_scope(p_scope uuid, p_manager boolean) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.manages_scope(p_scope)
      or exists (select 1 from scope_memberships sm
                  where sm.member_id = app.user_id() and sm.tenant_id = app.tenant_id() and sm.deleted_at is null
                    and (not p_manager or sm.role = 'manager')
                    and sm.scope_id in (select app.scope_tree(p_scope)))
      or (not p_manager and exists (select 1 from members m
                                     where m.id = app.user_id() and m.tenant_id = app.tenant_id()
                                       and m.scope_id in (select app.scope_tree(p_scope))))
$$;
revoke all on function app.goal_in_scope(uuid, boolean) from public;

create or replace function app.goal_visible(p_goal uuid) returns boolean
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_me uuid := app.user_id(); v_show text; v_down text;
begin
  if not app.goal_ok() then return false; end if;
  select * into g from goals where id = p_goal and tenant_id = app.tenant_id() and deleted_at is null;
  if g.id is null then return false; end if;
  if app.is_admin(v_me) or app.task_day_role() = 'admin' or g.owner_member_id = v_me then return true; end if;
  if g.owner_kind = 'scope' then
    v_show := coalesce(g.show_to, app.goal_scope_rule(g.scope_id, 'show_to'));
    if v_show = 'all' then return true; end if;
    if v_show = 'top' then return false; end if;
    if v_show = 'owner' then return app.manages_scope(g.scope_id); end if;
    return app.goal_in_scope(g.scope_id, v_show = 'managers');
  end if;
  -- 人と自分のAI の目標：グループのマネージャーは「下をどこまで見るか」まで・同じグループの人は「横」が見せるの時だけ
  v_down := app.goal_scope_rule(g.scope_id, 'down');
  if app.manages_scope(g.scope_id) then
    return case g.owner_kind when 'member' then v_down in ('all', 'members', 'ai') else v_down in ('all', 'ai') end;
  end if;
  v_show := coalesce(g.show_to, (select r.show_to from app.goal_layer_rules r where r.tenant_id = g.tenant_id and r.rule_key = g.owner_kind), 'owner');
  if v_show = 'all' then return true; end if;
  if v_show = 'group' then return app.goal_in_scope(g.scope_id, false); end if;
  return g.owner_kind = 'member' and g.show_to is null and app.goal_scope_rule(g.scope_id, 'side') = 'show'
     and app.goal_in_scope(g.scope_id, false);
end $$;
revoke all on function app.goal_visible(uuid) from public;
grant execute on function app.goal_visible(uuid) to kaname_app;

create or replace function app.goal_can_edit(p_goal uuid) returns boolean
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_me uuid := app.user_id();
begin
  if not app.goal_visible(p_goal) or app.task_day_role() = 'viewer' then return false; end if;
  select * into g from goals where id = p_goal;
  if g.owner_member_id = v_me then return true; end if;
  if g.owner_kind = 'scope' and exists (select 1 from scopes s where s.id = g.scope_id and s.parent_id is null) then
    return app.is_admin(v_me) or app.task_day_role() = 'admin';
  end if;
  return app.manages_scope(g.scope_id) or app.task_day_role() = 'admin';
end $$;
revoke all on function app.goal_can_edit(uuid) from public;
grant execute on function app.goal_can_edit(uuid) to kaname_app;

-- ---------------------------------------------------------------- ③ 数
-- 積み上げ：自分の記録（手で入れた実績か、結んだチケットの完了の数）＋ 下の目標。無ければ null（0 にしない）
create or replace function app.goal_actual_at(p_goal uuid, p_to date, p_depth int) returns numeric
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; c record; v_own numeric; v_child numeric; v_sum numeric; v_avg numeric; v_n int := 0; v_total numeric;
begin
  if p_depth > 50 then return null; end if;
  select * into g from goals where id = p_goal and tenant_id = app.tenant_id() and deleted_at is null;
  if g.id is null then return null; end if;
  if g.actual_from = 'tickets' then
    select nullif(count(*), 0)::numeric into v_own
      from app.ticket_task_marks k join tickets t on t.id = k.ticket_id
     where k.goal_id = g.id and k.goal_state = 'goal' and k.tenant_id = g.tenant_id and t.deleted_at is null
       and t.completed_at is not null and (t.completed_at at time zone 'Asia/Tokyo')::date <= p_to;
  elsif g.entry_mode = 'latest' then
    select e.value into v_own from app.goal_entries e
     where e.goal_id = g.id and e.deleted_at is null and e.occurred_on <= p_to
     order by e.occurred_on desc, e.created_at desc limit 1;
  else
    select sum(e.value) into v_own from app.goal_entries e
     where e.goal_id = g.id and e.deleted_at is null and e.occurred_on <= p_to;
  end if;
  for c in select x.id, x.rollup_kind_id, x.rollup_spec from goals x
            where x.parent_id = g.id and x.tenant_id = g.tenant_id and x.deleted_at is null
              and coalesce(x.rollup_kind_id, 'none') <> 'none' loop
    v_child := app.goal_actual_at(c.id, p_to, p_depth + 1);
    if v_child is null then continue; end if;
    if c.rollup_kind_id = 'avg' then
      v_avg := coalesce(v_avg, 0) + v_child;
      v_n := v_n + 1;
    elsif c.rollup_kind_id = 'convert' then
      v_sum := coalesce(v_sum, 0) + v_child * coalesce((c.rollup_spec->>'factor')::numeric, 0);
    else
      v_sum := coalesce(v_sum, 0) + v_child;
    end if;
  end loop;
  if v_n > 0 then return v_avg / v_n; end if;   -- 平均でつなぐ目標は、下の平均がそのまま実績
  if v_own is null and v_sum is null then return null; end if;
  v_total := coalesce(v_own, 0) + coalesce(v_sum, 0);
  return v_total;
end $$;
revoke all on function app.goal_actual_at(uuid, date, int) from public;

create or replace function app.goal_actual(p_goal uuid, p_to date default null) returns numeric
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case when app.goal_visible(p_goal)
              then app.goal_actual_at(p_goal, least(coalesce(p_to, app.goal_today()), app.goal_today()), 0) end
$$;
revoke all on function app.goal_actual(uuid, date) from public;
grant execute on function app.goal_actual(uuid, date) to kaname_app;

create or replace function app.goal_series(p_goal uuid, p_from date, p_to date) returns table (day date, total numeric)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select d::date, app.goal_actual_at(p_goal, d::date, 0)
    from generate_series(p_from::timestamp, least(p_to, p_from + 800)::timestamp, interval '1 day') as d
   where app.goal_visible(p_goal)
$$;
revoke all on function app.goal_series(uuid, date, date) from public;
grant execute on function app.goal_series(uuid, date, date) to kaname_app;

-- 配った合計：同じ単位で そのまま足す 下の目標（同じ持ち主の月のゴールは配った物に数えない）。合意を待つ分は待っている数・断られた分は前に受けた数
create or replace function app.goal_allocated(p_goal uuid) returns numeric
language sql stable security definer set search_path = public, app, pg_temp as $$
  select sum(case a.agreement_status_id
               when 'waiting' then a.allocated_value
               when 'declined' then a.agreed_value
               else c.target_value end)
    from goals g
    join goals c on c.parent_id = g.id and c.tenant_id = g.tenant_id and c.deleted_at is null and c.ended_at is null
    left join goal_allocations a on a.child_goal_id = c.id and a.deleted_at is null
   where g.id = p_goal and g.tenant_id = app.tenant_id()
     and c.rollup_kind_id = 'sum' and c.unit_id is not distinct from g.unit_id
     and not (c.owner_kind = g.owner_kind and c.scope_id = g.scope_id and c.owner_member_id is not distinct from g.owner_member_id)
$$;
revoke all on function app.goal_allocated(uuid) from public;

-- まだ配っていない数。会社とグループの目標だけ（人の目標は配り先）。足さない・平均・変換だけでつないだ目標は数えない（null）
create or replace function app.goal_unallocated(p_goal uuid) returns numeric
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
           when g.owner_kind <> 'scope' or g.target_value is null or g.ended_at is not null then null
           when app.goal_allocated(g.id) is not null then greatest(g.target_value - app.goal_allocated(g.id), 0)
           when exists (select 1 from goals c where c.parent_id = g.id and c.deleted_at is null and c.ended_at is null
                           and c.rollup_kind_id in ('avg', 'convert', 'none')) then null
           else g.target_value
         end
    from goals g where g.id = p_goal and g.tenant_id = app.tenant_id()
$$;
revoke all on function app.goal_unallocated(uuid) from public;

create or replace function app.goal_owner_name(p_goal uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case g.owner_kind
           when 'scope' then (select s.name from scopes s where s.id = g.scope_id)
           when 'member' then app.member_name(g.owner_member_id)
           else app.member_name(g.owner_member_id) || 'のAI' end
    from goals g where g.id = p_goal
$$;
revoke all on function app.goal_owner_name(uuid) from public;

-- 段の名前：会社の層の名前から出す。月のゴールは月の名前
create or replace function app.goal_layer_name(p_goal uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
           when p.id is not null and p.owner_kind = g.owner_kind and p.scope_id = g.scope_id
                and p.owner_member_id is not distinct from g.owner_member_id and g.period_start is not null then
             case when date_trunc('month', g.period_start) = date_trunc('month', coalesce(g.period_end, g.period_start))
                  then extract(month from g.period_start)::int || '月' else '期間のゴール' end
           when g.owner_kind = 'ai' then '自分のAI'
           when g.owner_kind = 'member' then case when g.parent_id is null then '自主目標' else '個人' end
           else coalesce((select l.label from layers l where l.id = s.layer_id and l.deleted_at is null),
                         case when s.parent_id is null then '会社' else 'グループ' end)
         end
    from goals g join scopes s on s.id = g.scope_id
    left join goals p on p.id = g.parent_id and p.deleted_at is null
   where g.id = p_goal
$$;
revoke all on function app.goal_layer_name(uuid) from public;

create or replace function app.goal_rows(p_ended boolean default false)
returns table (id uuid, parent_id uuid, depth int, owner_kind text, owner_scope_id uuid, owner_member_id uuid, owner_name text,
               layer text, title text, why text, unit text, decimals int, target_value numeric, actual_value numeric, pct int,
               period_start date, period_end date, ended_at timestamptz, version int, revised_at timestamptz,
               rollup_kind text, rollup_spec jsonb, actual_from text,
               allocated numeric, unallocated numeric, agreement text, mine boolean, can_edit boolean, entry_mode text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  with recursive v as materialized (
    select g.*, lpad(case when g.owner_kind = 'scope' then '0' when g.parent_id is not null then '1' else '2' end, 1)
                || to_char(coalesce(g.period_start, date '1970-01-01'), 'YYYYMMDD')
                || to_char(g.created_at at time zone 'UTC', 'YYYYMMDDHH24MISSUS') || g.id::text as ord
      from goals g
     where g.tenant_id = app.tenant_id() and g.deleted_at is null and (p_ended or g.ended_at is null)
       and app.goal_visible(g.id)
  ),
  t(goal_id, up, depth, path) as (
    select v.id, null::uuid, 0, array[v.ord] from v
     where v.parent_id is null or not exists (select 1 from v p where p.id = v.parent_id)
    union all
    select c.id, c.parent_id, t.depth + 1, t.path || c.ord
      from v c join t on c.parent_id = t.goal_id where t.depth < 50
  )
  select v.id, t.up, t.depth, v.owner_kind, case when v.owner_kind = 'scope' then v.scope_id end, v.owner_member_id,
         app.goal_owner_name(v.id), app.goal_layer_name(v.id), coalesce(nullif(btrim(v.title), ''), app.goal_name(v.id)), v.why,
         (select coalesce(nullif(u.symbol, ''), u.label) from units u where u.id = v.unit_id),
         coalesce((select u.decimals from units u where u.id = v.unit_id), 0),
         v.target_value, n.actual,
         case when n.actual is not null and v.target_value > 0 then least(round(n.actual / v.target_value * 100), 100000)::int end,
         v.period_start, v.period_end, v.ended_at, v.version, v.revised_at,
         case when v.parent_id is not null then coalesce(v.rollup_kind_id, 'none') end, v.rollup_spec, v.actual_from,
         app.goal_allocated(v.id), app.goal_unallocated(v.id),
         (select a.agreement_status_id from goal_allocations a where a.child_goal_id = v.id and a.deleted_at is null limit 1),
         coalesce(v.owner_member_id = app.user_id(), false), app.goal_can_edit(v.id), v.entry_mode
    from t join v on v.id = t.goal_id
    cross join lateral (select app.goal_actual_at(v.id, app.goal_today(), 0) as actual) n
   order by t.path
$$;
revoke all on function app.goal_rows(boolean) from public;
grant execute on function app.goal_rows(boolean) to kaname_app;

-- ---------------------------------------------------------------- ④ 実績を足す
create or replace function app.goal_entry_add(p_goal uuid, p_on date, p_value numeric, p_note text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_me uuid := app.user_id(); v_id uuid; v_key text := nullif(btrim(coalesce(p_key, '')), '');
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.goal_can_edit(p_goal) then return jsonb_build_object('error', 'forbidden'); end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('goal_entry:' || v_me::text || ':' || v_key, 0));
    select e.id into v_id from app.goal_entries e where e.tenant_id = app.tenant_id() and e.created_by = v_me and e.entry_key = v_key;
    if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id); end if;
  end if;
  select * into g from goals where id = p_goal for update;
  if g.ended_at is not null then return jsonb_build_object('error', 'ended'); end if;
  -- チケットの完了を数える目標に手で足すと 2 重に数える
  if p_on is null or p_value is null or p_on > app.goal_today() or p_on < app.goal_today() - 3660
     or abs(p_value) > 1e15 or char_length(coalesce(p_note, '')) > 400 or g.actual_from <> 'manual' then
    return jsonb_build_object('error', 'input');
  end if;
  insert into app.goal_entries (tenant_id, goal_id, occurred_on, value, note, entry_key, created_by)
    values (g.tenant_id, g.id, p_on, p_value, nullif(btrim(coalesce(p_note, '')), ''), v_key, v_me) returning id into v_id;
  perform app.record_audit('goal.entry_add', 'goals', g.id::text, 'C2', jsonb_build_object('entry_id', v_id, 'on', p_on));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke all on function app.goal_entry_add(uuid, date, numeric, text, text) from public;
grant execute on function app.goal_entry_add(uuid, date, numeric, text, text) to kaname_app;

-- ---------------------------------------------------------------- ⑤ 差し込み口（中身は K-2054 が create or replace で入れる）
create or replace function app.goal_plan_rows()
returns table (id uuid, parent_id uuid, goal_id uuid, kind text, title text, owner_member_id uuid, owner_ai boolean, owner_name text,
               status_label text, status_tone text, start_on date, end_on date, note text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select null::uuid, null::uuid, null::uuid, null::text, null::text, null::uuid, null::boolean, null::text,
         null::text, null::text, null::date, null::date, null::text where false
$$;
revoke all on function app.goal_plan_rows() from public;
grant execute on function app.goal_plan_rows() to kaname_app;

create or replace function app.goal_spend(p_goal uuid)
returns table (id uuid, title text, budget numeric, cost numeric, minutes int, outcome text, verdict_label text, verdict_tone text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select null::uuid, null::text, null::numeric, null::numeric, null::int, null::text, null::text, null::text where false
$$;
revoke all on function app.goal_spend(uuid) from public;
grant execute on function app.goal_spend(uuid) to kaname_app;

-- ---------------------------------------------------------------- ⑥ AI の仕事 goal_ai
alter table bridge_jobs add column if not exists goal_ai_note_id uuid references app.goal_ai_notes(id) on delete set null;
create index if not exists bridge_jobs_goal_ai_idx on bridge_jobs (goal_ai_note_id) where goal_ai_note_id is not null;
-- 消す訳：K-2053（仕事の種類に goal_ai を足す。前の種類は全部残す）
-- squawk-ignore ban-drop-constraint
alter table bridge_jobs drop constraint if exists bridge_jobs_kind_check;
alter table bridge_jobs add constraint bridge_jobs_kind_check
  check (kind in ('chat', 'login_check', 'ticket', 'client_request_draft', 'task_letter', 'task_candidates', 'task_evening', 'task_digest',
                  'ledger_ai', 'knowledge_file', 'goal_ai'));

-- その版の PC に渡してよい種類か（種類と版の並びはここ 1 か所）。goal_ai は 8 から
create or replace function app.bridge_kind_ok(p_kind text, p_protocol int) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select coalesce(p_protocol, 0) >= case
           when p_kind = 'goal_ai' then 8
           when p_kind in ('ledger_ai', 'task_letter', 'task_candidates', 'task_evening', 'task_digest') then 7
           else 0 end
$$;
revoke all on function app.bridge_kind_ok(text, int) from public;

-- 渡せない仕事が待っていて、代わりに受け取れる生きた PC も無い → 真。版の数をここに書かず bridge_kind_ok に聞く
create or replace function app.bridge_needs_update(p_session uuid, p_protocol int) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (
    select 1 from sessions s
      join bridge_jobs j on j.member_id in (select app.account_members(s.member_id))
     where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
       and j.state_id = 'queued' and j.deleted_at is null
       and (j.target_session_id is null or j.target_session_id = s.id)
       and not app.bridge_kind_ok(j.kind, p_protocol)
       and not exists (select 1 from sessions o
                        where o.member_id in (select app.account_members(s.member_id)) and o.id <> s.id
                          and o.kind_id = 'bridge' and o.revoked_at is null and o.deleted_at is null
                          and app.bridge_kind_ok(j.kind, o.bridge_protocol) and o.last_seen_at > now() - interval '75 seconds'))
$$;
revoke all on function app.bridge_needs_update(uuid, int) from public;
grant execute on function app.bridge_needs_update(uuid, int) to kaname_app;

create or replace function app.goal_ai_enqueue(p_kind text, p_ref text, p_prompt text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_me uuid := app.user_id(); v_tenant uuid := app.tenant_id(); n app.goal_ai_notes%rowtype; v_job uuid := gen_random_uuid(); v_old uuid; v_note uuid;
begin
  if not app.goal_ok() or app.task_day_role() = 'viewer' then return jsonb_build_object('error', 'forbidden'); end if;
  if not app.account_pc_live(v_me) then return jsonb_build_object('error', 'pc'); end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_ai:' || v_tenant::text || ':' || v_me::text || ':' || p_kind || ':' || p_ref, 0));
  select * into n from app.goal_ai_notes where tenant_id = v_tenant and member_id = v_me and kind = p_kind and ref = p_ref for update;
  if n.state = 'pending' and n.requested_at > now() - interval '10 minutes' then return jsonb_build_object('error', 'busy'); end if;
  if n.state = 'pending' then v_old := n.bridge_job_id; end if;   -- 10 分より古い：前の仕事をやめて積み直す
  if n.id is null then
    insert into app.goal_ai_notes (tenant_id, member_id, kind, ref, state) values (v_tenant, v_me, p_kind, p_ref, 'pending') returning id into v_note;
  else
    v_note := n.id;
  end if;
  insert into bridge_jobs (id, tenant_id, member_id, prompt, created_by, kind, goal_ai_note_id)
    values (v_job, v_tenant, v_me, replace(p_prompt, '<<仕事の番号>>', v_job::text), v_me, 'goal_ai', v_note);
  -- 案を先に新しい仕事へ向ける（前の仕事をやめても、引き金は新しい仕事を指す案を failed にしない）
  update app.goal_ai_notes
     set state = 'pending', bridge_job_id = v_job, body = null, failed_reason = null, requested_at = now(), done_at = null
   where id = v_note;
  if v_old is not null then
    update bridge_jobs set state_id = 'cancelled', finished_at = now() where id = v_old and state_id in ('queued', 'running', 'asking');
  end if;
  perform app.record_audit('goal_ai.requested', 'goal_ai_notes', v_note::text, 'C2', jsonb_build_object('kind', p_kind, 'ref', p_ref, 'job_id', v_job));
  return jsonb_build_object('ok', true, 'note_id', v_note, 'job_id', v_job);
end $$;
revoke all on function app.goal_ai_enqueue(text, text, text) from public;
grant execute on function app.goal_ai_enqueue(text, text, text) to kaname_app;

create or replace function app.goal_ai_notes_of(p_kind text) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', n.kind, 'ref', n.ref, 'state', n.state, 'body', n.body, 'failed_reason', n.failed_reason,
           'requested_at', app.me_ts(n.requested_at), 'done_at', app.me_ts(n.done_at)) order by n.requested_at desc), '[]'::jsonb)
    from app.goal_ai_notes n
   where app.goal_ok() and n.tenant_id = app.tenant_id() and n.member_id = app.user_id() and n.kind = p_kind
$$;
revoke all on function app.goal_ai_notes_of(text) from public;
grant execute on function app.goal_ai_notes_of(text) to kaname_app;

-- PC が返す前に、仕事の種類を知る（種類ごとに読み取り方が違う）。その PC の動いている goal_ai の仕事でなければ null
create or replace function app.goal_ai_job_kind(p_session uuid, p_job uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select n.kind from bridge_jobs j join app.goal_ai_notes n on n.id = j.goal_ai_note_id
   where j.id = p_job and app.bridge_job_of(p_session, p_job) is not null and j.kind = 'goal_ai' and j.state_id in ('running', 'asking')
$$;
revoke all on function app.goal_ai_job_kind(uuid, uuid) from public;
grant execute on function app.goal_ai_job_kind(uuid, uuid) to kaname_app;

create or replace function app.goal_ai_report(p_session uuid, p_job uuid, p_body jsonb, p_failed text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare j bridge_jobs%rowtype; n app.goal_ai_notes%rowtype; v_state text;
begin
  if app.bridge_job_of(p_session, p_job) is null then return null; end if;
  select * into j from bridge_jobs where id = p_job and kind = 'goal_ai' and state_id in ('running', 'asking') for update;
  if j.id is null then return null; end if;
  select * into n from app.goal_ai_notes where id = j.goal_ai_note_id for update;
  if n.id is null or n.state <> 'pending' or n.bridge_job_id is distinct from j.id then
    update bridge_jobs set state_id = 'done', finished_at = now() where id = j.id;
    return jsonb_build_object('ok', true, 'state', 'discarded');
  end if;
  v_state := case when p_failed is null and jsonb_typeof(p_body) = 'object' then 'ready' else 'failed' end;
  update app.goal_ai_notes
     set state = v_state, body = case when v_state = 'ready' then p_body end,
         failed_reason = case when v_state = 'failed' then left(coalesce(p_failed, '答えの形が違いました'), 400) end, done_at = now()
   where id = n.id;
  update bridge_jobs set state_id = 'done', finished_at = now() where id = j.id;
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (j.tenant_id, j.member_id, 'bridge', 'goal_ai.' || v_state, 'goal_ai_notes', n.id::text, 'C2', jsonb_build_object('kind', n.kind), j.member_id);
  return jsonb_build_object('ok', true, 'state', v_state);
end $$;
revoke all on function app.goal_ai_report(uuid, uuid, jsonb, text) from public;
grant execute on function app.goal_ai_report(uuid, uuid, jsonb, text) to kaname_app;

create or replace function app.goal_ai_job_stopped() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update app.goal_ai_notes set state = 'failed', failed_reason = coalesce(failed_reason, '仕事が止まりました'), done_at = now()
   where id = new.goal_ai_note_id and bridge_job_id = new.id and state = 'pending';
  return null;
end $$;
revoke all on function app.goal_ai_job_stopped() from public;
drop trigger if exists goal_ai_job_stopped on bridge_jobs;
create trigger goal_ai_job_stopped
  after update of state_id on bridge_jobs
  for each row
  when (new.goal_ai_note_id is not null and new.state_id in ('stopped', 'cancelled') and old.state_id is distinct from new.state_id)
  execute function app.goal_ai_job_stopped();
