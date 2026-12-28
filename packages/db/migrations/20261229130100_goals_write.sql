-- 20261229130100 目標を作る・直す・配る・改訂する・終える（K-2053・D-209・D-034・D-035・D-061・関門 C2）
-- ① 列：goals.alloc_version（配分の同時の書き換え）／ticket_task_marks.from_goal_id（終えた目標から外れたチケットの、前の目標）
-- ② 作る・直す：app.goal_create・app.goal_update・app.goal_unit_create
-- ③ 配る・受ける：app.goal_alloc_read・app.goal_allocate・app.goal_answer・app.goal_layer_rule_set
-- ④ 改訂・終える・付け替える：app.goal_revision_read・app.goal_revise・app.goal_end・app.goal_links_move
-- ⑤ 画面の残り：app.goal_board_read（層・グループ・チケット）
-- ⑥ 前からの関数：app.goal_title_sync（題だけの版）・app.ticket_task_mark_set（見えない目標は選べない）
--   断りは { error: '…' }：not_found・forbidden・ended・stale（ほかの人が先に変えた）・input・parent・owner・allocated・not_waiting・dup・ticket・goal

-- ---------------------------------------------------------------- ① 列
alter table goals add column if not exists alloc_version int not null default 1;
alter table app.ticket_task_marks add column if not exists from_goal_id uuid references goals(id);
create index if not exists ticket_task_marks_goal_idx on app.ticket_task_marks (goal_id) where goal_id is not null;
create index if not exists ticket_task_marks_from_goal_idx on app.ticket_task_marks (from_goal_id) where from_goal_id is not null;

create or replace function app.goal_title_sync() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v text := coalesce(nullif(btrim(new.name), ''), nullif(btrim(new.snapshot->>'title'), ''));
begin
  if new.goal_id is not null and v is not null then
    update goals set title = v where id = new.goal_id and title is distinct from v;
  end if;
  return null;
end $$;
revoke all on function app.goal_title_sync() from public;
update goals g set title = coalesce(
    (select nullif(btrim(v.snapshot->>'title'), '') from goal_versions v
      where v.goal_id = g.id and v.tenant_id = g.tenant_id and nullif(btrim(v.name), '') is null order by v.version desc limit 1), g.title)
 where not exists (select 1 from goal_versions v where v.goal_id = g.id and nullif(btrim(v.name), '') is not null);

-- ---------------------------------------------------------------- ② 作る・直す
-- 直す前の確かめ（通れば null）
create or replace function app.goal_gate(p_goal uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  if not app.goal_visible(p_goal) then return 'not_found'; end if;
  if not app.goal_can_edit(p_goal) then return 'forbidden'; end if;
  if exists (select 1 from goals g where g.id = p_goal and g.ended_at is not null) then return 'ended'; end if;
  return null;
end $$;
revoke all on function app.goal_gate(uuid) from public;

create or replace function app.goal_version_add(p_goal uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype;
begin
  select * into g from goals where id = p_goal;
  insert into goal_versions (tenant_id, goal_id, version, name, snapshot, changed_at, changed_by, created_by)
    values (g.tenant_id, g.id, g.version, g.title,
            jsonb_build_object('title', g.title, 'target_value', g.target_value,
              'unit', (select coalesce(nullif(u.symbol, ''), u.label) from units u where u.id = g.unit_id),
              'period_start', g.period_start, 'period_end', g.period_end, 'reason', nullif(btrim(coalesce(p_reason, '')), '')),
            now(), app.user_id(), app.user_id());
end $$;
revoke all on function app.goal_version_add(uuid, text) from public;

-- 人の主の範囲（主の所属・無ければメンバーの行の範囲）
create or replace function app.goal_member_scope(p_member uuid) returns uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(
    (select sm.scope_id from scope_memberships sm join scopes s on s.id = sm.scope_id and s.deleted_at is null
      where sm.member_id = p_member and sm.tenant_id = app.tenant_id() and sm.deleted_at is null
      order by sm.is_primary desc, sm.created_at, sm.id limit 1),
    (select m.scope_id from members m where m.id = p_member and m.tenant_id = app.tenant_id()))
$$;
revoke all on function app.goal_member_scope(uuid) from public;

-- 子から親をたどって、親にすると輪になるか
create or replace function app.goal_under(p_goal uuid, p_root uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  with recursive up(id, n) as (
    select p_goal, 0
    union all
    select g.parent_id, up.n + 1 from goals g join up on g.id = up.id where g.parent_id is not null and up.n < 100
  )
  select exists (select 1 from up where up.id = p_root)
$$;
revoke all on function app.goal_under(uuid, uuid) from public;

create or replace function app.goal_unit_create(p_label text, p_symbol text, p_decimals int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_label text := btrim(coalesce(p_label, '')); v_symbol text := btrim(coalesce(p_symbol, '')); v_id uuid; v_me uuid := app.user_id();
begin
  if not app.goal_ok() or app.task_day_role() = 'viewer' then return jsonb_build_object('error', 'forbidden'); end if;
  if v_label = '' or char_length(v_label) > 20 or char_length(v_symbol) > 20 or p_decimals is null or p_decimals not between 0 and 6 then
    return jsonb_build_object('error', 'input');
  end if;
  v_symbol := coalesce(nullif(v_symbol, ''), v_label);
  perform pg_advisory_xact_lock(hashtextextended('goal_unit:' || app.tenant_id()::text, 0));
  if exists (select 1 from units u where u.tenant_id = app.tenant_id() and u.deleted_at is null
                and (lower(u.label) in (lower(v_label), lower(v_symbol)) or lower(u.symbol) in (lower(v_label), lower(v_symbol)))) then
    return jsonb_build_object('error', 'dup');
  end if;
  insert into units (tenant_id, scope_id, key, label, symbol, decimals, created_by, updated_by)
    values (app.tenant_id(), app.goal_member_scope(v_me), 'g-' || replace(gen_random_uuid()::text, '-', ''), v_label, v_symbol, p_decimals, v_me, v_me)
    returning id into v_id;
  perform app.record_audit('goal.unit_create', 'units', v_id::text, 'C2', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'unit', jsonb_build_object('id', v_id, 'label', v_label, 'symbol', v_symbol, 'decimals', p_decimals));
end $$;
revoke all on function app.goal_unit_create(text, text, int) from public;
grant execute on function app.goal_unit_create(text, text, int) to kaname_app;

create or replace function app.goal_unit_id(p_scope uuid, p_label text) returns uuid
language sql security definer set search_path = public, app, pg_temp as $$
  select app.agent_unit(app.tenant_id(), p_scope, p_label)
$$;
revoke all on function app.goal_unit_id(uuid, text) from public;

-- 単位を足さずに探す。空は null・無い名前は「どの単位でもない」印（断る前に単位を増やさない）
create or replace function app.goal_unit_peek(p_label text) returns uuid
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case when left(btrim(coalesce(p_label, '')), 20) = '' then null
              else coalesce((select u.id from units u
                              where u.tenant_id = app.tenant_id() and u.deleted_at is null and left(btrim(p_label), 20) in (u.label, u.symbol)
                              order by u.created_at limit 1), '00000000-0000-0000-0000-000000000000'::uuid) end
$$;
revoke all on function app.goal_unit_peek(text) from public;

-- 作る。p：owner_kind・owner_scope_id・owner_member_id・parent_id・title・why・target_value・unit・period_start・period_end・actual_from・entry_mode・rollup_kind・factor・note
create or replace function app.goal_create(p jsonb, p_key text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_t uuid := app.tenant_id();
  v_kind text := coalesce(p->>'owner_kind', 'member');
  v_member uuid := (p->>'owner_member_id')::uuid;
  v_scope uuid := (p->>'owner_scope_id')::uuid;
  v_parent uuid := (p->>'parent_id')::uuid;
  v_title text := btrim(coalesce(p->>'title', ''));
  v_target numeric := (p->>'target_value')::numeric;
  v_from date := (p->>'period_start')::date;
  v_to date := (p->>'period_end')::date;
  v_key text := nullif(btrim(coalesce(p_key, '')), '');
  v_roll text := coalesce(p->>'rollup_kind', 'sum');
  v_factor numeric := (p->>'factor')::numeric;
  v_admin boolean;
  v_err text;
  v_id uuid;
  v_unit uuid;
begin
  if not app.goal_ok() or app.task_day_role() = 'viewer' then return jsonb_build_object('error', 'forbidden'); end if;
  v_admin := app.is_admin(v_me) or app.task_day_role() = 'admin';
  if v_title = '' or char_length(v_title) > 80 or (v_target is not null and (v_target < 0 or v_target > 1e15))
     or (v_from is not null and v_to is not null and v_to < v_from) then
    return jsonb_build_object('error', 'input');
  end if;
  if v_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('goal_create:' || v_me::text || ':' || v_key, 0));
    select g.id into v_id from goals g where g.tenant_id = v_t and g.created_by = v_me and g.create_key = v_key;
    if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id); end if;
  end if;
  if v_kind = 'scope' then
    v_member := null;
    if not exists (select 1 from scopes s where s.id = v_scope and s.tenant_id = v_t and s.deleted_at is null) then
      return jsonb_build_object('error', 'owner');
    end if;
    if not v_admin and (not app.manages_scope(v_scope) or exists (select 1 from scopes s where s.id = v_scope and s.parent_id is null)) then
      return jsonb_build_object('error', 'forbidden');
    end if;
  else
    v_member := coalesce(v_member, v_me);
    if not app.ticket_member_ok(v_t, v_member) then return jsonb_build_object('error', 'owner'); end if;
    v_scope := app.goal_member_scope(v_member);
    -- 人の目標は本人かそのグループのマネージャー・自分のAI の目標は本人だけ
    if v_member <> v_me and (v_kind = 'ai' or not (v_admin or app.manages_scope(v_scope))) then
      return jsonb_build_object('error', 'forbidden');
    end if;
  end if;
  if v_scope is null then return jsonb_build_object('error', 'owner'); end if;
  if v_parent is not null then
    v_err := app.goal_gate(v_parent);
    if v_err is not null then return jsonb_build_object('error', 'parent'); end if;
    if v_roll = 'convert' and (v_factor is null or v_factor <= 0) then return jsonb_build_object('error', 'input'); end if;
  end if;
  v_unit := app.goal_unit_peek(p->>'unit');
  if v_parent is not null and v_roll in ('sum', 'avg')
     and v_unit is distinct from (select g.unit_id from goals g where g.id = v_parent) then
    return jsonb_build_object('error', 'unit');   -- 単位が違う時は、変換して足すか足さない
  end if;
  v_unit := app.goal_unit_id(v_scope, p->>'unit');
  insert into goals (tenant_id, scope_id, owner_kind, owner_member_id, parent_id, title, why, target_value, unit_id, period_start, period_end,
                     actual_from, entry_mode, rollup_kind_id, rollup_spec, create_key, created_by, updated_by)
    values (v_t, v_scope, v_kind, v_member, v_parent, v_title, nullif(btrim(coalesce(p->>'why', '')), ''), v_target, v_unit, v_from, v_to,
            coalesce(p->>'actual_from', 'manual'), coalesce(p->>'entry_mode', 'add'),
            case when v_parent is not null then v_roll end,
            case when v_parent is not null then jsonb_strip_nulls(jsonb_build_object('factor', case when v_roll = 'convert' then v_factor end,
              'note', nullif(btrim(coalesce(p->>'note', '')), ''))) end,
            v_key, v_me, v_me)
    returning id into v_id;
  perform app.goal_version_add(v_id, null);
  perform app.record_audit('goal.create', 'goals', v_id::text, 'C2', jsonb_build_object('owner_kind', v_kind, 'parent_id', v_parent));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke all on function app.goal_create(jsonb, text) from public;
grant execute on function app.goal_create(jsonb, text) to kaname_app;

-- 数を変えない直し。p は渡した鍵だけ：title・why・actual_from・entry_mode・hand_mode・show_to・parent_id・rollup_kind・factor・note
create or replace function app.goal_update(p_goal uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_err text; v_title text; v_parent uuid; v_roll text; v_factor numeric; v_rank constant text[] := array['top', 'owner', 'managers', 'group', 'all']; v_max text;
begin
  v_err := app.goal_gate(p_goal);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into g from goals where id = p_goal for update;
  if g.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  v_title := case when p ? 'title' then btrim(coalesce(p->>'title', '')) else g.title end;
  if v_title is null or v_title = '' or char_length(v_title) > 80 then return jsonb_build_object('error', 'input'); end if;
  if p ? 'show_to' and p->>'show_to' is not null then
    -- 目標 1 本の「見せる相手」は、層で決めた範囲より広くできない
    v_max := case when g.owner_kind = 'scope' then app.goal_scope_rule(g.scope_id, 'show_to')
                  else coalesce((select r.show_to from app.goal_layer_rules r where r.tenant_id = g.tenant_id and r.rule_key = g.owner_kind), 'owner') end;
    if array_position(v_rank, p->>'show_to') > array_position(v_rank, v_max) then return jsonb_build_object('error', 'wide'); end if;
  end if;
  v_parent := g.parent_id;
  v_roll := g.rollup_kind_id;
  if p ? 'parent_id' then
    -- 上から配られた目標のつなぎ先は、配った側だけが変える
    if exists (select 1 from goal_allocations a where a.child_goal_id = g.id and a.deleted_at is null)
       and not (app.is_admin(app.user_id()) or app.manages_scope(g.scope_id)) then
      return jsonb_build_object('error', 'allocated');
    end if;
    v_parent := (p->>'parent_id')::uuid;
    if v_parent is not null and (app.goal_gate(v_parent) is not null or app.goal_under(v_parent, g.id)) then
      return jsonb_build_object('error', 'parent');
    end if;
  end if;
  if p ? 'rollup_kind' then v_roll := p->>'rollup_kind'; end if;
  if v_parent is null then v_roll := null; else v_roll := coalesce(v_roll, 'none'); end if;
  v_factor := case when p ? 'factor' then (p->>'factor')::numeric else (g.rollup_spec->>'factor')::numeric end;
  if v_roll = 'convert' and (v_factor is null or v_factor <= 0) then return jsonb_build_object('error', 'input'); end if;
  if (p ? 'parent_id' or p ? 'rollup_kind') and v_roll in ('sum', 'avg')
     and g.unit_id is distinct from (select x.unit_id from goals x where x.id = v_parent) then
    return jsonb_build_object('error', 'unit');
  end if;
  update goals set
    title = v_title,
    why = case when p ? 'why' then nullif(btrim(coalesce(p->>'why', '')), '') else why end,
    actual_from = coalesce(p->>'actual_from', actual_from), entry_mode = coalesce(p->>'entry_mode', entry_mode),
    hand_mode = case when p ? 'hand_mode' then p->>'hand_mode' else hand_mode end,
    show_to = case when p ? 'show_to' then p->>'show_to' else show_to end,
    parent_id = v_parent, rollup_kind_id = v_roll,
    rollup_spec = case when v_parent is null then null else jsonb_strip_nulls(jsonb_build_object(
      'factor', case when v_roll = 'convert' then v_factor end,
      'note', case when p ? 'note' then nullif(btrim(coalesce(p->>'note', '')), '') else rollup_spec->>'note' end)) end,
    version = version + case when v_title is distinct from g.title then 1 else 0 end,
    updated_by = app.user_id()
   where id = g.id;
  if v_parent is distinct from g.parent_id then
    update goal_allocations set deleted_at = now(), updated_by = app.user_id() where child_goal_id = g.id and deleted_at is null;
  end if;
  if v_title is distinct from g.title then perform app.goal_version_add(g.id, null); end if;
  perform app.record_audit('goal.update', 'goals', g.id::text, 'C2',
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(p) as k)));
  return jsonb_build_object('ok', true, 'id', g.id);
end $$;
revoke all on function app.goal_update(uuid, int, jsonb) from public;
grant execute on function app.goal_update(uuid, int, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ③ 配る・受ける
-- 配り方：この目標の決め → 層の決め → 既定（人には合意を取る・グループと自分のAI にはそのまま指示）
create or replace function app.goal_hand_mode(p_goal uuid, p_kind text, p_scope uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(
    (select g.hand_mode from goals g where g.id = p_goal),
    (select r.hand_mode from app.goal_layer_rules r
      where r.tenant_id = app.tenant_id()
        and r.rule_key = case when p_kind = 'scope' then 'layer:' || coalesce((select s.layer_id::text from scopes s where s.id = p_scope), 'none') else p_kind end),
    case when p_kind = 'member' then 'agree' else 'direct' end)
$$;
revoke all on function app.goal_hand_mode(uuid, text, uuid) from public;

-- 配れる先：下のグループ・その範囲の人・自分のAI
create or replace function app.goal_receivers(p_goal uuid)
returns table (key text, owner_kind text, scope_id uuid, member_id uuid, name text, layer text, ord int)
language sql stable security definer set search_path = public, app, pg_temp as $$
  with g as (select * from goals where id = p_goal and tenant_id = app.tenant_id())
  select 'scope:' || s.id, 'scope', s.id, null::uuid, s.name,
         coalesce((select l.label from layers l where l.id = s.layer_id and l.deleted_at is null), 'グループ'), 1
    from g join scopes s on s.parent_id = g.scope_id and s.tenant_id = g.tenant_id and s.deleted_at is null
   where g.owner_kind = 'scope'
  union all
  select 'member:' || m.id, 'member', g.scope_id, m.id, app.member_name(m.id), '個人', 2
    from g join members m on m.tenant_id = g.tenant_id and m.deleted_at is null
   where g.owner_kind = 'scope' and app.ticket_member_ok(g.tenant_id, m.id)
     and exists (select 1 from tenant_memberships tm where tm.member_id = m.id and tm.tenant_id = g.tenant_id and tm.deleted_at is null
                    and tm.status = 'active' and tm.role in ('admin', 'manager', 'member'))
     and (exists (select 1 from scope_memberships sm where sm.member_id = m.id and sm.scope_id = g.scope_id and sm.deleted_at is null)
          or m.scope_id = g.scope_id)
  union all
  select 'ai:' || app.user_id(), 'ai', app.goal_member_scope(app.user_id()), app.user_id(), app.member_name(app.user_id()) || 'のAI', '自分のAI', 3
    from g where g.owner_kind = 'member' and g.owner_member_id = app.user_id()
       or (g.owner_kind = 'scope' and app.goal_member_scope(app.user_id()) = g.scope_id)
$$;
revoke all on function app.goal_receivers(uuid) from public;

create or replace function app.goal_alloc_read(p_goal uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_me uuid := app.user_id(); v_admin boolean;
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  select * into g from goals where id = p_goal;
  v_admin := app.is_admin(v_me) or app.task_day_role() = 'admin';
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'goal_id', g.id, 'version', g.version, 'alloc_version', g.alloc_version, 'hand_mode', g.hand_mode, 'show_to', g.show_to,
    'can_edit', app.goal_can_edit(g.id) and g.ended_at is null, 'pc', app.account_pc_live(v_me), 'can_layers', v_admin and app.admin_can('layers', 'edit'),
    -- 配れる先と、もう配った先
    'receivers', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'key', r.key, 'owner_kind', r.owner_kind, 'name', r.name, 'layer', r.layer, 'me', r.member_id is not distinct from v_me and r.member_id is not null,
               'mode', app.goal_hand_mode(g.id, r.owner_kind, r.scope_id),
               'child_goal_id', c.id, 'value', case when a.agreement_status_id = 'waiting' then a.allocated_value else c.target_value end,
               'agreed_value', a.agreed_value, 'agreement', a.agreement_status_id, 'actual', case when c.id is not null then app.goal_actual_at(c.id, app.goal_today(), 0) end,
               'unit', (select coalesce(nullif(u.symbol, ''), u.label) from units u where u.id = coalesce(c.unit_id, g.unit_id)),
               'rollup_kind', c.rollup_kind_id) order by r.ord, r.name, r.key), '[]'::jsonb)
        from app.goal_receivers(g.id) r
        left join lateral (select x.* from goals x
                            where x.parent_id = g.id and x.deleted_at is null and x.ended_at is null and x.owner_kind = r.owner_kind
                              and (case when r.owner_kind = 'scope' then x.scope_id = r.scope_id else x.owner_member_id = r.member_id end)
                              and app.goal_visible(x.id)
                            order by exists (select 1 from goal_allocations b where b.child_goal_id = x.id and b.deleted_at is null) desc, x.created_at, x.id
                            limit 1) c on true
        left join goal_allocations a on a.child_goal_id = c.id and a.deleted_at is null),
    'visibility', case when v_admin or app.manages_scope(g.scope_id) then (
      select coalesce(jsonb_agg(jsonb_build_object('key', q.key, 'label', q.label, 'show_to', q.show_to, 'down', q.down, 'side', q.side,
                                                   'version', coalesce(r.version, 0), 'can_edit', q.can_edit) order by q.ord, q.label, q.key), '[]'::jsonb)
        from (
          select 'scope:' || s.id as key, case when s.parent_id is null then s.name else
                   coalesce((select l.label from layers l where l.id = s.layer_id and l.deleted_at is null), 'グループ') || ' ' || s.name end as label,
                 app.goal_scope_rule(s.id, 'show_to') as show_to, app.goal_scope_rule(s.id, 'down') as down, app.goal_scope_rule(s.id, 'side') as side,
                 v_admin or (s.parent_id is not null and app.manages_scope(s.id)) as can_edit, case when s.parent_id is null then 0 else 1 end as ord
            from scopes s where s.tenant_id = g.tenant_id and s.deleted_at is null and (v_admin or app.manages_scope(s.id))
          union all
          select k.key, k.label, coalesce((select x.show_to from app.goal_layer_rules x where x.tenant_id = g.tenant_id and x.rule_key = k.key), 'owner'),
                 null, null, v_admin, k.ord
            from (values ('member', '個人', 2), ('ai', '自分のAI', 3)) as k(key, label, ord)
        ) q left join app.goal_layer_rules r on r.tenant_id = g.tenant_id and r.rule_key = q.key) else '[]'::jsonb end,
    'modes', (
      select coalesce(jsonb_agg(jsonb_build_object('key', q.key, 'path', q.path, 'base', coalesce(r.hand_mode, q.dflt),
                                                   'version', coalesce(r.version, 0), 'can_edit', v_admin) order by q.ord, q.path, q.key), '[]'::jsonb)
        from (
          select distinct 'layer:' || coalesce(s.layer_id::text, 'none') as key,
                 '上の層 → ' || coalesce((select l.label from layers l where l.id = s.layer_id and l.deleted_at is null), 'グループ') as path, 'direct' as dflt,
                 coalesce((select l.order_no from layers l where l.id = s.layer_id), 0) as ord
            from scopes s where s.tenant_id = g.tenant_id and s.deleted_at is null and s.parent_id is not null
          union all select 'member', 'グループ → 個人', 'agree', 100
          union all select 'ai', '個人 → 自分のAI', 'direct', 101
        ) q left join app.goal_layer_rules r on r.tenant_id = g.tenant_id and r.rule_key = q.key),
    'units', (select coalesce(jsonb_agg(jsonb_build_object('label', u.label, 'symbol', coalesce(nullif(u.symbol, ''), u.label), 'decimals', coalesce(u.decimals, 0))
                                        order by u.label, u.id), '[]'::jsonb)
                from units u where u.tenant_id = g.tenant_id and u.deleted_at is null)));
end $$;
revoke all on function app.goal_alloc_read(uuid) from public;
grant execute on function app.goal_alloc_read(uuid) to kaname_app;

-- 配られた数で、下の目標を新しい版にする
create or replace function app.goal_take(p_goal uuid, p_value numeric, p_reason text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  update goals set target_value = p_value, version = version + 1, revised_at = now(), updated_by = app.user_id()
   where id = p_goal and target_value is distinct from p_value;
  if found then perform app.goal_version_add(p_goal, p_reason); end if;
end $$;
revoke all on function app.goal_take(uuid, numeric, text) from public;

-- 合意を待っている数 { 目標の id: 待っている数 }。逆算の案は、待っている数をその目標の今の数として割る（2 回配っても案が動かない）
create or replace function app.goal_waiting_values() returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_object_agg(a.child_goal_id, a.allocated_value), '{}'::jsonb)
    from goal_allocations a
   where a.tenant_id = app.tenant_id() and a.deleted_at is null and a.agreement_status_id = 'waiting'
     and a.child_goal_id is not null and app.goal_visible(a.child_goal_id)
$$;
revoke all on function app.goal_waiting_values() from public;
grant execute on function app.goal_waiting_values() to kaname_app;

-- 終える（下に配った目標もいっしょに）。結んだチケットのうち終えていない物は「まだ決めない」に戻し、前の目標を残す
create or replace function app.goal_close(p_goal uuid) returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_ids uuid[];
begin
  with recursive d(id, n) as (
    select p_goal, 0
    union all
    select a.child_goal_id, d.n + 1 from goal_allocations a join d on a.goal_id = d.id where a.child_goal_id is not null and a.deleted_at is null and d.n < 50
  )
  select array_agg(distinct d.id) into v_ids from d;
  update goals set ended_at = now(), updated_by = app.user_id() where id = any(v_ids) and ended_at is null and deleted_at is null;
  update app.ticket_task_marks k set goal_state = 'none', goal_id = null, from_goal_id = k.goal_id, updated_by = app.user_id(), updated_at = now()
   where k.goal_id = any(v_ids) and exists (select 1 from tickets t where t.id = k.ticket_id and t.deleted_at is null and t.completed_at is null);
  return coalesce(array_length(v_ids, 1), 0);
end $$;
revoke all on function app.goal_close(uuid) from public;

-- 配る。p_rows：[{ key, value }]（value が null は配るのをやめる）。並びに無い先は変えない
create or replace function app.goal_allocate(p_goal uuid, p_alloc_version int, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  g goals%rowtype; v_me uuid := app.user_id(); v_err text; e record; r record; c goals%rowtype; a goal_allocations%rowtype;
  v_value numeric; v_wait boolean; v_new uuid; v_n int := 0; v_waiting int := 0;
begin
  v_err := app.goal_gate(p_goal);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into g from goals where id = p_goal for update;
  if g.alloc_version <> p_alloc_version then return jsonb_build_object('error', 'stale'); end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0
     or (select count(distinct x->>'key') from jsonb_array_elements(p_rows) x) <> jsonb_array_length(p_rows) then
    return jsonb_build_object('error', 'input');
  end if;
  -- 1 行でも駄目なら、どれも配らない（書く前に全部の行を見る）
  if exists (select 1 from jsonb_array_elements(p_rows) x where (x->>'value')::numeric not between 0 and 1e15) then
    return jsonb_build_object('error', 'input');
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x where not exists (select 1 from app.goal_receivers(g.id) q where q.key = x->>'key')) then
    return jsonb_build_object('error', 'owner');
  end if;
  for e in select x.value as v from jsonb_array_elements(p_rows) x loop
    select * into r from app.goal_receivers(g.id) q where q.key = e.v->>'key';
    v_value := (e.v->>'value')::numeric;
    c := null;
    a := null;
    select x.* into c from goals x
     where x.parent_id = g.id and x.deleted_at is null and x.ended_at is null and x.owner_kind = r.owner_kind
       and (case when r.owner_kind = 'scope' then x.scope_id = r.scope_id else x.owner_member_id = r.member_id end)
     order by exists (select 1 from goal_allocations b where b.child_goal_id = x.id and b.deleted_at is null) desc, x.created_at, x.id
     limit 1 for update;
    if c.id is not null then select * into a from goal_allocations x where x.child_goal_id = c.id and x.deleted_at is null for update; end if;
    if v_value is null then
      if c.id is not null then
        perform app.goal_close(c.id);
        update goal_allocations set deleted_at = now(), updated_by = v_me where child_goal_id = c.id and deleted_at is null;
        v_n := v_n + 1;
      end if;
      continue;
    end if;
    -- 同じ数で、もう決まっている・待っている物は触らない
    if c.id is not null and ((a.id is null or a.agreement_status_id = 'agreed') and c.target_value is not distinct from v_value
                             or a.agreement_status_id = 'waiting' and a.allocated_value is not distinct from v_value) then
      continue;
    end if;
    -- 合意を待つのは、受ける人が自分でない時だけ（グループは、自分のほかにマネージャーが居る時）
    v_wait := app.goal_hand_mode(g.id, r.owner_kind, r.scope_id) = 'agree' and case r.owner_kind
      when 'scope' then exists (select 1 from scope_memberships sm where sm.scope_id = r.scope_id and sm.role = 'manager' and sm.deleted_at is null and sm.member_id <> v_me)
                        and not exists (select 1 from scope_memberships sm where sm.scope_id = r.scope_id and sm.role = 'manager' and sm.deleted_at is null and sm.member_id = v_me)
      else r.member_id <> v_me end;
    if c.id is null then
      insert into goals (tenant_id, scope_id, owner_kind, owner_member_id, parent_id, title, target_value, unit_id, period_start, period_end,
                         entry_mode, rollup_kind_id, rollup_spec, created_by, updated_by)
        values (g.tenant_id, r.scope_id, r.owner_kind, r.member_id, g.id, g.title, v_value, g.unit_id, g.period_start, g.period_end,
                g.entry_mode, case when g.entry_mode = 'latest' then 'avg' else 'sum' end, '{}'::jsonb, v_me, v_me) returning id into v_new;
      perform app.goal_version_add(v_new, null);
      insert into goal_allocations (tenant_id, goal_id, child_goal_id, assignee_member_id, allocated_value, agreed_value, agreement_status_id, created_by, updated_by)
        values (g.tenant_id, g.id, v_new, r.member_id, v_value, case when not v_wait then v_value end,
                case when v_wait then 'waiting' else 'agreed' end, v_me, v_me);
    else
      if a.id is null then
        insert into goal_allocations (tenant_id, goal_id, child_goal_id, assignee_member_id, allocated_value, agreed_value, agreement_status_id, created_by, updated_by)
          values (g.tenant_id, g.id, c.id, r.member_id, v_value, case when v_wait then c.target_value else v_value end,
                  case when v_wait then 'waiting' else 'agreed' end, v_me, v_me);
      else
        update goal_allocations set allocated_value = v_value, agreed_value = case when v_wait then agreed_value else v_value end,
               agreement_status_id = case when v_wait then 'waiting' else 'agreed' end, answered_at = null, updated_by = v_me where id = a.id;
      end if;
      -- 合意を待つ間は、下の数字は変わらない（一度も受けていない目標だけ、待っている数を出す）
      if not v_wait or (a.id is not null and a.agreed_value is null) then perform app.goal_take(c.id, v_value, '配り直し'); end if;
    end if;
    v_n := v_n + 1;
    if v_wait then v_waiting := v_waiting + 1; end if;
  end loop;
  if v_n > 0 then update goals set alloc_version = alloc_version + 1, updated_by = v_me where id = g.id; end if;
  perform app.record_audit('goal.allocate', 'goals', g.id::text, 'C2', jsonb_build_object('changed', v_n, 'waiting', v_waiting));
  return jsonb_build_object('ok', true, 'changed', v_n, 'waiting', v_waiting, 'alloc_version', g.alloc_version + case when v_n > 0 then 1 else 0 end);
end $$;
revoke all on function app.goal_allocate(uuid, int, jsonb) from public;
grant execute on function app.goal_allocate(uuid, int, jsonb) to kaname_app;

-- 配られた目標に答える：人の目標は本人・グループの目標はそのマネージャー
create or replace function app.goal_answer(p_goal uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; a goal_allocations%rowtype; v_me uuid := app.user_id();
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  if p_answer not in ('agree', 'decline') then return jsonb_build_object('error', 'input'); end if;
  select * into g from goals where id = p_goal for update;
  if app.task_day_role() = 'viewer' or not (case when g.owner_kind = 'scope' then app.manages_scope(g.scope_id) else g.owner_member_id = v_me end) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if g.ended_at is not null then return jsonb_build_object('error', 'ended'); end if;
  select * into a from goal_allocations x where x.child_goal_id = g.id and x.deleted_at is null for update;
  if a.id is null or a.agreement_status_id <> 'waiting' then return jsonb_build_object('error', 'not_waiting'); end if;
  update goal_allocations
     set agreement_status_id = case when p_answer = 'agree' then 'agreed' else 'declined' end,
         agreed_value = case when p_answer = 'agree' then allocated_value else agreed_value end, answered_at = now(), updated_by = v_me
   where id = a.id;
  if p_answer = 'agree' then perform app.goal_take(g.id, a.allocated_value, '配られた数を受けた'); end if;
  perform app.record_audit('goal.answer', 'goals', g.id::text, 'C2', jsonb_build_object('answer', p_answer));
  return jsonb_build_object('ok', true, 'agreement', case when p_answer = 'agree' then 'agreed' else 'declined' end);
end $$;
revoke all on function app.goal_answer(uuid, text) from public;
grant execute on function app.goal_answer(uuid, text) to kaname_app;

-- 層の決まりを変える（p は渡した鍵だけ：show_to・down・side・hand_mode）。会社の決まりは管理者・グループの見せる範囲はそのマネージャーも
create or replace function app.goal_layer_rule_set(p_key text, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_t uuid := app.tenant_id(); v_me uuid := app.user_id(); v_admin boolean; v_scope uuid; r app.goal_layer_rules%rowtype; v_ver int;
begin
  if not app.goal_ok() or app.task_day_role() = 'viewer' then return jsonb_build_object('error', 'forbidden'); end if;
  v_admin := app.is_admin(v_me) or app.task_day_role() = 'admin';
  if p_key like 'scope:%' then
    v_scope := (app.task_uuid_list(jsonb_build_array(substr(p_key, 7))))[1];
    if not exists (select 1 from scopes s where s.id = v_scope and s.tenant_id = v_t and s.deleted_at is null)
       then return jsonb_build_object('error', 'not_found'); end if;
    -- 会社の根は会社の人の全員が知っているので 403。ほかの直せないグループは、在るかを答えない（404）
    if not v_admin and exists (select 1 from scopes s where s.id = v_scope and s.parent_id is null) then return jsonb_build_object('error', 'forbidden'); end if;
    if not (v_admin or app.manages_scope(v_scope)) then return jsonb_build_object('error', 'not_found'); end if;
    if p ? 'hand_mode' then return jsonb_build_object('error', 'input'); end if;
  elsif p_key in ('member', 'ai') or p_key = 'layer:none'
        or exists (select 1 from layers l where 'layer:' || l.id::text = p_key and l.tenant_id = v_t and l.deleted_at is null) then
    if not v_admin then return jsonb_build_object('error', 'forbidden'); end if;
    if p ? 'down' or p ? 'side' or (p_key like 'layer:%' and p ? 'show_to') then return jsonb_build_object('error', 'input'); end if;
  else
    return jsonb_build_object('error', 'not_found');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_rule:' || v_t::text || ':' || p_key, 0));
  select * into r from app.goal_layer_rules where tenant_id = v_t and rule_key = p_key;
  if coalesce(r.version, 0) <> p_version then return jsonb_build_object('error', 'stale'); end if;
  insert into app.goal_layer_rules as x (tenant_id, rule_key, show_to, down, side, hand_mode, updated_by)
    values (v_t, p_key, p->>'show_to', p->>'down', p->>'side', p->>'hand_mode', v_me)
  on conflict (tenant_id, rule_key) do update set
    show_to = coalesce(p->>'show_to', x.show_to), down = coalesce(p->>'down', x.down), side = coalesce(p->>'side', x.side),
    hand_mode = coalesce(p->>'hand_mode', x.hand_mode), version = x.version + 1, updated_by = v_me, updated_at = now()
  returning x.version into v_ver;
  perform app.record_audit('goal.layer_rule', 'goal_layer_rules', p_key, 'C2', p);
  return jsonb_build_object('ok', true, 'key', p_key, 'version', v_ver);
end $$;
revoke all on function app.goal_layer_rule_set(text, int, jsonb) from public;
grant execute on function app.goal_layer_rule_set(text, int, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ④ 改訂・終える・付け替える
-- 改訂の画面が読む物：版の履歴・結んだチケット・行き先の決まっていない物
create or replace function app.goal_revision_read(p_goal uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_ids uuid[];
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  select * into g from goals where id = p_goal;
  with recursive d(id, n) as (
    select p_goal, 0
    union all
    select c.id, d.n + 1 from goals c join d on c.parent_id = d.id where c.deleted_at is null and d.n < 50
  )
  select array_agg(d.id) into v_ids from d where app.goal_visible(d.id);
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'goal_id', g.id, 'version', g.version, 'can_edit', app.goal_can_edit(g.id) and g.ended_at is null, 'ended_at', app.me_ts(g.ended_at), 'pc', app.account_pc_live(app.user_id()), 'ai_name', app.member_name(app.user_id()) || 'のAI',
    'versions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'version', v.version, 'title', v.name, 'target_value', (v.snapshot->>'target_value')::numeric, 'unit', v.snapshot->>'unit',
               'period_start', v.snapshot->>'period_start', 'period_end', v.snapshot->>'period_end', 'reason', v.snapshot->>'reason',
               'changed_at', app.me_ts(coalesce(v.changed_at, v.created_at)), 'by', app.member_name(v.changed_by),
               -- 前の版で結ばれていて、この版の後に見直した印の数
               'marked', (select count(*)::int from app.ticket_task_marks k where k.goal_id = any(v_ids) and v.version > 1
                             and k.updated_at < coalesce(v.changed_at, v.created_at)),
               'looked', (select count(*)::int from app.ticket_task_marks k where k.goal_id = any(v_ids) and v.version > 1
                             and k.updated_at >= coalesce(v.changed_at, v.created_at))) order by v.version desc), '[]'::jsonb)
        from goal_versions v where v.goal_id = g.id and v.deleted_at is null),
    'tickets', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'number', t.number, 'title', t.title, 'owner', app.member_name(t.assignee_member_id), 'done', t.completed_at is not null,
               'goal_id', k.goal_id, 'from_goal_id', case when k.goal_state = 'none' then k.from_goal_id end,
               'changed', coalesce(k.goal_id is not null and t.completed_at is null
                          and k.updated_at < (select x.revised_at from goals x where x.id = k.goal_id), false),
               'can_move', app.ticket_writable(t.id)) order by t.completed_at is not null, t.number), '[]'::jsonb)
        from app.ticket_task_marks k join tickets t on t.id = k.ticket_id
       where k.tenant_id = g.tenant_id and (k.goal_id = any(v_ids) or (k.goal_state = 'none' and k.from_goal_id = any(v_ids)))
         and t.deleted_at is null and app.ticket_visible(t.id))));
end $$;
revoke all on function app.goal_revision_read(uuid) from public;
grant execute on function app.goal_revision_read(uuid) to kaname_app;

-- 改訂する（新しい版）。p は渡した鍵だけ：target_value・unit・period_start・period_end・reason。下の数字は変わらない
create or replace function app.goal_revise(p_goal uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_err text; v_unit uuid; v_target numeric; v_from date; v_to date;
begin
  v_err := app.goal_gate(p_goal);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into g from goals where id = p_goal for update;
  if g.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  -- 上から配られた数は、配った側（グループのマネージャー・管理者）だけが変える。受けた人は断る・相談する
  if exists (select 1 from goal_allocations a where a.child_goal_id = g.id and a.deleted_at is null)
     and not (app.is_admin(app.user_id()) or app.manages_scope(g.scope_id)) then
    return jsonb_build_object('error', 'allocated');
  end if;
  v_target := case when p ? 'target_value' then (p->>'target_value')::numeric else g.target_value end;
  v_unit := case when p ? 'unit' then app.goal_unit_peek(p->>'unit') else g.unit_id end;
  v_from := case when p ? 'period_start' then (p->>'period_start')::date else g.period_start end;
  v_to := case when p ? 'period_end' then (p->>'period_end')::date else g.period_end end;
  if (v_target is not null and (v_target < 0 or v_target > 1e15)) or (v_from is not null and v_to is not null and v_to < v_from) then
    return jsonb_build_object('error', 'input');
  end if;
  -- 足してつないだ目標の単位は変えられない（変えると合計が別の物になる）
  if v_unit is distinct from g.unit_id and (coalesce(g.rollup_kind_id, 'none') in ('sum', 'avg')
     or exists (select 1 from goals c where c.parent_id = g.id and c.deleted_at is null and c.ended_at is null and c.rollup_kind_id in ('sum', 'avg'))) then
    return jsonb_build_object('error', 'unit');
  end if;
  if v_target is not distinct from g.target_value and v_unit is not distinct from g.unit_id
     and v_from is not distinct from g.period_start and v_to is not distinct from g.period_end then
    return jsonb_build_object('error', 'same');
  end if;
  if p ? 'unit' then v_unit := app.goal_unit_id(g.scope_id, p->>'unit'); end if;
  update goals set target_value = v_target, unit_id = v_unit, period_start = v_from, period_end = v_to,
         version = version + 1, revised_at = now(), updated_by = app.user_id() where id = g.id;
  update goal_allocations set allocated_value = v_target, agreed_value = v_target, agreement_status_id = 'agreed', updated_by = app.user_id()
   where child_goal_id = g.id and deleted_at is null;
  perform app.goal_version_add(g.id, p->>'reason');
  perform app.record_audit('goal.revise', 'goals', g.id::text, 'C2', jsonb_build_object('version', g.version + 1));
  return jsonb_build_object('ok', true, 'id', g.id, 'version', g.version + 1);
end $$;
revoke all on function app.goal_revise(uuid, int, jsonb) from public;
grant execute on function app.goal_revise(uuid, int, jsonb) to kaname_app;

create or replace function app.goal_end(p_goal uuid, p_version int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_err text; v_n int;
begin
  v_err := app.goal_gate(p_goal);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into g from goals where id = p_goal for update;
  if g.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  if exists (select 1 from goal_allocations a where a.child_goal_id = g.id and a.deleted_at is null)
     and not (app.is_admin(app.user_id()) or app.manages_scope(g.scope_id)) then
    return jsonb_build_object('error', 'allocated');
  end if;
  v_n := app.goal_close(g.id);
  perform app.record_audit('goal.end', 'goals', g.id::text, 'C2', jsonb_build_object('goals', v_n));
  return jsonb_build_object('ok', true, 'id', g.id, 'ended', v_n);
end $$;
revoke all on function app.goal_end(uuid, int) from public;
grant execute on function app.goal_end(uuid, int) to kaname_app;

-- 結んだチケットの行き先を決める。p_items：[{ ticket_id, to: 'retarget'｜'self'｜'stop', goal_id }]。1 件でも通らなければ、どれも変えない
create or replace function app.goal_links_move(p_goal uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e record; v_ticket uuid; v jsonb; v_n int := 0; v_err text;
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.task_day_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('error', 'input'); end if;
  begin
    for e in select x.value as v from jsonb_array_elements(p_items) x loop
      v_ticket := (app.task_uuid_list(jsonb_build_array(e.v->'ticket_id')))[1];
      -- この目標（とその下の目標）に結ばれている・結ばれていたチケットだけ
      if v_ticket is null or not exists (select 1 from app.ticket_task_marks k
            where k.ticket_id = v_ticket and k.tenant_id = app.tenant_id()
              and ((k.goal_id is not null and app.goal_under(k.goal_id, p_goal))
                   or (k.goal_state = 'none' and k.from_goal_id is not null and app.goal_under(k.from_goal_id, p_goal)))) then
        raise exception 'goal_links:ticket' using errcode = 'P0001';
      end if;
      if e.v->>'to' = 'stop' then
        v := app.ticket_delete(v_ticket, 'detach', null, '目標を終えたため');
        if not coalesce((v->>'ok')::boolean, false) then
          raise exception 'goal_links:%', case when v->>'code' = 'NOT_FOUND' then 'ticket' else 'forbidden' end using errcode = 'P0001';
        end if;
      else
        v := app.ticket_task_mark_set(v_ticket, case when e.v->>'to' = 'self' then jsonb_build_object('goal_state', 'own')
                                                     else jsonb_build_object('goal_state', 'goal', 'goal_id', e.v->'goal_id') end);
        if v ? 'error' then
          raise exception 'goal_links:%', case v->>'error' when 'not_found' then 'ticket' else v->>'error' end using errcode = 'P0001';
        end if;
      end if;
      v_n := v_n + 1;
    end loop;
  exception when sqlstate 'P0001' then
    v_err := sqlerrm;
    if v_err like 'goal_links:%' then return jsonb_build_object('error', substr(v_err, 12)); end if;
    raise;
  end;
  perform app.record_audit('goal.links_move', 'goals', p_goal::text, 'C2', jsonb_build_object('count', v_n));
  return jsonb_build_object('ok', true, 'moved', v_n);
end $$;
revoke all on function app.goal_links_move(uuid, jsonb) from public;
grant execute on function app.goal_links_move(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ⑤ 画面の残り
create or replace function app.goal_board_read() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_t uuid := app.tenant_id(); v_me uuid := app.user_id(); v_role text := app.task_day_role(); v_admin boolean;
begin
  if not app.goal_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  v_admin := app.is_admin(v_me) or v_role = 'admin';
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'today', app.goal_today(), 'pc', app.account_pc_live(v_me), 'member_id', v_me, 'ai_name', app.member_name(v_me) || 'のAI', 'role', v_role,
    'layers', (select coalesce(jsonb_agg(l.label order by l.order_no, l.id), '[]'::jsonb) from layers l where l.tenant_id = v_t and l.deleted_at is null),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'parent_id', s.parent_id, 'name', s.name,
                                                            'can_edit', v_role <> 'viewer' and (v_admin or (s.parent_id is not null and app.manages_scope(s.id))))
                                         order by (s.parent_id is not null), s.name, s.id), '[]'::jsonb)
                 from scopes s where s.tenant_id = v_t and s.deleted_at is null and s.id = any(visible_scopes(v_me))),
    'units', (select coalesce(jsonb_agg(coalesce(nullif(u.symbol, ''), u.label) order by u.created_at, u.id), '[]'::jsonb)
                from units u where u.tenant_id = v_t and u.deleted_at is null),
    -- 目標 1 本ごとの見せる相手（決めた物・層の決まり）。rule より広くはできない
    'shows', (select coalesce(jsonb_agg(jsonb_build_object('goal_id', g.id, 'show_to', g.show_to,
                       'rule', case when g.owner_kind = 'scope' then app.goal_scope_rule(g.scope_id, 'show_to')
                                    else coalesce((select r.show_to from app.goal_layer_rules r where r.tenant_id = v_t and r.rule_key = g.owner_kind), 'owner') end)
                     order by g.id), '[]'::jsonb)
                from goals g where g.tenant_id = v_t and g.deleted_at is null and g.ended_at is null and app.goal_visible(g.id)),
    'tickets', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'number', q.number, 'title', q.title, 'goal_id', q.goal_id, 'owner_id', q.assignee_member_id, 'owner', app.member_name(q.assignee_member_id),
               'ai', q.delegated_to_clone, 'done', q.completed_at is not null, 'due_on', q.due_on, 'minutes', q.actual_minutes,
               'start_on', (q.created_at at time zone 'Asia/Tokyo')::date) order by q.completed_at is not null, q.due_on nulls last, q.number), '[]'::jsonb)
        from (select t.*, k.goal_id from app.ticket_task_marks k join tickets t on t.id = k.ticket_id
               where k.tenant_id = v_t and k.goal_state = 'goal' and t.deleted_at is null and app.goal_visible(k.goal_id) and app.ticket_visible(t.id)
               order by t.completed_at is not null, t.updated_at desc limit 500) q),
    -- どの目標にもつながっていない、終えていないチケット（自主にした物は数えない）
    'loose_count', (select count(*)::int from tickets t left join app.ticket_task_marks k on k.ticket_id = t.id
                     where t.tenant_id = v_t and t.deleted_at is null and t.completed_at is null and t.draft_import_id is null
                       and coalesce(k.goal_state, 'none') = 'none' and app.ticket_visible(t.id)),
    'loose', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'number', q.number, 'title', q.title, 'owner', app.member_name(q.assignee_member_id),
               'why', case when q.from_goal_id is not null then 'ended' when q.goal_state = 'none' then 'undecided' else 'unset' end,
               'can_move', v_role <> 'viewer' and app.ticket_writable(q.id)) order by q.due_on nulls last, q.number), '[]'::jsonb)
        from (select t.*, k.goal_state, k.from_goal_id from tickets t left join app.ticket_task_marks k on k.ticket_id = t.id
               where t.tenant_id = v_t and t.deleted_at is null and t.completed_at is null and t.draft_import_id is null
                 and coalesce(k.goal_state, 'none') = 'none' and app.ticket_visible(t.id)
               order by t.due_on nulls last, t.created_at desc limit 100) q)));
end $$;
revoke all on function app.goal_board_read() from public;
grant execute on function app.goal_board_read() to kaname_app;

-- 選んだ目標 1 本のグラフの元：期の頭から終わりまでの点（p_points に分ける）と、月ごとの実績・入れた記録
-- このままの着地：今までの速さが期の終わりまで続いた時の数。いまの値を入れ直す目標・平均で積み上がる目標は、いまの数のまま。
--   期が無い・まだ始まっていない・実績が無い時は null（作り物の数を出さない）
create or replace function app.goal_landing(p_goal uuid) returns numeric
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
           when n.actual is null or g.period_start is null or g.period_end is null or app.goal_today() < g.period_start then null
           when app.goal_today() >= g.period_end or g.entry_mode = 'latest'
             or exists (select 1 from goals c where c.parent_id = g.id and c.deleted_at is null and c.rollup_kind_id = 'avg') then n.actual
           else round(n.actual * (g.period_end - g.period_start + 1) / (app.goal_today() - g.period_start + 1),
                      coalesce((select u.decimals from units u where u.id = g.unit_id), 0)) end
    from goals g cross join lateral (select app.goal_actual_at(g.id, app.goal_today(), 0) as actual) n
   where g.id = p_goal and app.goal_visible(g.id)
$$;
revoke all on function app.goal_landing(uuid) from public;

create or replace function app.goal_trend(p_goal uuid, p_points int) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare g goals%rowtype; v_from date; v_to date; v_n int := greatest(least(coalesce(p_points, 13), 60), 2); v_span int; v_today date := app.goal_today();
begin
  if not app.goal_visible(p_goal) then return jsonb_build_object('error', 'not_found'); end if;
  select * into g from goals where id = p_goal;
  v_from := g.period_start;
  v_to := g.period_end;
  if v_from is null or v_to is null or v_to <= v_from or v_to - v_from > 3700 then
    return jsonb_build_object('ok', true, 'data', jsonb_build_object('goal_id', g.id, 'today', v_today, 'landing', null, 'points', '[]'::jsonb, 'months', '[]'::jsonb, 'entries', app.goal_entries_of(g.id)));
  end if;
  v_span := v_to - v_from;
  return jsonb_build_object('ok', true, 'data', jsonb_build_object(
    'goal_id', g.id, 'today', v_today, 'landing', app.goal_landing(g.id),
    'points', (select jsonb_agg(jsonb_build_object('on', q.d, 'total', case when q.d <= v_today then app.goal_actual_at(g.id, q.d, 0) end) order by q.d)
                 from (select distinct v_from + round(i * v_span::numeric / (v_n - 1))::int as d from generate_series(0, v_n - 1) i) q),
    'months', (select coalesce(jsonb_agg(jsonb_build_object(
                        'month', to_char(m, 'YYYY-MM'),
                        'before', app.goal_actual_at(g.id, greatest(m::date, v_from) - 1, 0),
                        'total', case when m::date <= v_today then app.goal_actual_at(g.id, least((m + interval '1 month')::date - 1, v_to, v_today), 0) end,
                        -- 月のゴール（同じ持ち主の下の目標）が在れば、その目標値
                        'target', (select sum(c.target_value) from goals c
                                    where c.parent_id = g.id and c.deleted_at is null and c.owner_kind = g.owner_kind and c.scope_id = g.scope_id
                                      and c.owner_member_id is not distinct from g.owner_member_id and c.unit_id is not distinct from g.unit_id
                                      and date_trunc('month', c.period_start) = m and date_trunc('month', c.period_end) = m)) order by m), '[]'::jsonb)
                 from generate_series(date_trunc('month', v_from::timestamp), v_to::timestamp, interval '1 month') m),
    'entries', app.goal_entries_of(g.id)));
end $$;

create or replace function app.goal_entries_of(p_goal uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'occurred_on', q.occurred_on, 'value', q.value, 'note', q.note, 'by', app.member_name(q.created_by),
                                               'can_remove', app.goal_can_edit(p_goal)) order by q.occurred_on desc, q.created_at desc), '[]'::jsonb)
    from (select * from app.goal_entries e where e.goal_id = p_goal and e.deleted_at is null and app.goal_visible(p_goal)
           order by e.occurred_on desc, e.created_at desc limit 50) q
$$;
revoke all on function app.goal_entries_of(uuid) from public;
revoke all on function app.goal_trend(uuid, int) from public;
grant execute on function app.goal_trend(uuid, int) to kaname_app;

-- 入れた実績を取り消す（消さずに印を付ける）
create or replace function app.goal_entry_remove(p_entry uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare e app.goal_entries%rowtype; v_err text;
begin
  select * into e from app.goal_entries where id = p_entry and tenant_id = app.tenant_id() and deleted_at is null for update;
  if e.id is null then return jsonb_build_object('error', 'not_found'); end if;
  v_err := app.goal_gate(e.goal_id);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  update app.goal_entries set deleted_at = now() where id = e.id;
  perform app.record_audit('goal.entry_remove', 'goals', e.goal_id::text, 'C2', jsonb_build_object('entry_id', e.id));
  return jsonb_build_object('ok', true, 'id', e.id);
end $$;
revoke all on function app.goal_entry_remove(uuid) from public;
grant execute on function app.goal_entry_remove(uuid) to kaname_app;

-- ---------------------------------------------------------------- ⑥ 前からの関数
-- 20261228100000 の本体の写しに、見えない目標は選べない確かめを 1 つ足す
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
           select 1 from goals g where g.id = v_goal and g.tenant_id = v_tenant and g.deleted_at is null and g.ended_at is null)
         or not app.goal_visible(v_goal) then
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

-- 20261228210300 の本体の写し：未配分は会社とグループの目標だけを数え（人の目標は配り先）、配り切れていない分も入れる。達成率は積み上げた実績から出す
create or replace function app.company_model_read() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_t uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_ws jsonb;
  v_layers jsonb;
  v_goal jsonb;
  v_ledger jsonb;
  v_org jsonb;
  v_rule jsonb;
  v_memory jsonb;
  v_version jsonb;
  v_changed jsonb;
  v_versions jsonb;
  v_templates jsonb;
begin
  if v_t is null or v_me is null or not app.is_admin(v_me) then
    return jsonb_build_object('error', 'forbidden');
  end if;

  select jsonb_build_object('name', t.name) into v_ws from tenants t where t.id = v_t;

  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'label', l.label, 'order_no', l.order_no)
                            order by l.order_no, l.id), '[]'::jsonb)
    into v_layers
    from layers l where l.tenant_id = v_t and l.deleted_at is null;

  -- 目標（終わっていない物）。段は親をたどった数（親が生きていない目標はいちばん上として数える・輪は 50 段で止める）
  with recursive g as (
    select x.id, x.parent_id, x.period_start, x.created_at, x.target_value, x.unit_id
      from goals x
     where x.tenant_id = v_t and x.deleted_at is null and (x.ended_at is null or x.ended_at > now())
  ),
  d(id, depth) as (
    select g.id, 1 from g where g.parent_id is null or not exists (select 1 from g p where p.id = g.parent_id)
    union all
    select c.id, d.depth + 1 from g c join d on c.parent_id = d.id where d.depth < 50
  )
  select jsonb_build_object(
    'count', (select count(*)::int from g),
    'depth', coalesce((select max(d.depth) from d), 0),
    'unallocated', (select count(*)::int from g
                      join goals x on x.id = g.id and x.owner_kind = 'scope'
                     where (not exists (select 1 from g c where c.parent_id = g.id)
                            and not exists (select 1 from goal_allocations a
                                             where a.goal_id = g.id and a.tenant_id = v_t and a.deleted_at is null))
                        or coalesce(x.target_value > app.goal_allocated(g.id), false)),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'name', (select gv.name from goal_versions gv
                         where gv.goal_id = q.id and gv.tenant_id = v_t and gv.deleted_at is null
                         order by gv.version desc limit 1),
               'target_value', q.target_value::text,
               'unit', (select coalesce(u.symbol, u.label) from units u where u.id = q.unit_id and u.tenant_id = v_t),
               'progress_pct', case when q.target_value > 0 and q.actual is not null then least(round(q.actual / q.target_value * 100), 100000)::int end) order by q.period_start nulls last, q.created_at, q.id)
        from (select g.*, app.goal_actual_at(g.id, app.goal_today(), 0) as actual from g where g.parent_id is null
               order by g.period_start nulls last, g.created_at, g.id limit 3) q), '[]'::jsonb))
    into v_goal;

  select jsonb_build_object(
    'count', (select count(*)::int from ledger_definitions x where x.tenant_id = v_t and x.deleted_at is null),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'name', q.name,
               'stages', (select count(*)::int from ledger_stages s
                           where s.definition_id = q.id and s.tenant_id = v_t and s.deleted_at is null),
               'records', (select count(*)::int from ledger_records r
                            where r.definition_id = q.id and r.tenant_id = v_t and r.deleted_at is null),
               'by_stage', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'label', s.label,
                          'count', (select count(*)::int from ledger_records r
                                     where r.stage_id = s.id and r.tenant_id = v_t and r.deleted_at is null))
                        order by s.order_no, s.id)
                   from ledger_stages s
                  where s.definition_id = q.id and s.tenant_id = v_t and s.deleted_at is null), '[]'::jsonb))
             order by q.created_at, q.id)
        from (select x.id, x.name, x.created_at from ledger_definitions x
               where x.tenant_id = v_t and x.deleted_at is null order by x.created_at, x.id limit 50) q), '[]'::jsonb))
    into v_ledger;

  -- 組織（社内の人だけ：ゲストでない・人・在籍か招待中）
  with p as (
    select m.id, m.display_name as name, tm.role, tm.status, tm.joined_at, m.created_at,
           (tm.role = 'admin' and tm.status = 'active') as is_admin,
           (tm.status = 'active' and exists (select 1 from clones c
                                              where c.owner_member_id = m.id and c.tenant_id = v_t and c.deleted_at is null)) as has_ai
      from tenant_memberships tm
      join members m on m.id = tm.member_id and m.tenant_id = v_t and m.deleted_at is null and m.kind_id = 'human'
     where tm.tenant_id = v_t and tm.deleted_at is null and tm.role <> 'requester' and tm.status in ('active', 'invited')
  )
  select jsonb_build_object(
    'members', (select count(*)::int from p where p.status = 'active'),
    'invited', (select count(*)::int from p where p.status = 'invited'),
    'admins', coalesce((select jsonb_agg(q.name order by q.joined_at nulls last, q.created_at, q.id)
                          from (select * from p where p.is_admin
                                 order by p.joined_at nulls last, p.created_at, p.id limit 5) q), '[]'::jsonb),
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', q.name, 'invited', q.status = 'invited')
                                         order by (q.status = 'active') desc, q.joined_at nulls last, q.created_at, q.id)
                          from (select * from p where not p.is_admin
                                 order by (p.status = 'active') desc, p.joined_at nulls last, p.created_at, p.id limit 5) q),
                       '[]'::jsonb),
    'others_more', greatest((select count(*)::int from p where not p.is_admin) - 5, 0),
    'ais', coalesce((select jsonb_agg(q.name order by q.joined_at nulls last, q.created_at, q.id)
                       from (select * from p where p.has_ai
                              order by p.joined_at nulls last, p.created_at, p.id limit 5) q), '[]'::jsonb),
    'ais_more', greatest((select count(*)::int from p where p.has_ai) - 5, 0))
    into v_org;

  -- 決まり（公開した決まりのページ。ほかの人の自分の置き場は数にも並びにも入れない）
  with r as (
    select k.id, k.title, k.is_must, k.updated_at,
           case when k.is_personal then 'personal'
                when (select s.parent_id from scopes s where s.id = k.scope_id) is null then 'company'
                else 'group' end as place
      from knowledge_pages k
     where k.tenant_id = v_t and k.deleted_at is null and k.form = 'rule' and k.state = 'published'
       and (k.is_personal = false or k.owner_member_id = v_me)
  )
  select jsonb_build_object(
    'count', (select count(*)::int from r),
    'company', (select count(*)::int from r where r.place = 'company'),
    'group', (select count(*)::int from r where r.place = 'group'),
    'personal', (select count(*)::int from r where r.place = 'personal'),
    'top', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'place', q.place)
                                      order by q.is_must desc, q.updated_at desc, q.id)
                       from (select * from r order by r.is_must desc, r.updated_at desc, r.id limit 3) q), '[]'::jsonb))
    into v_rule;

  -- 記憶（数は全部・題は持ち主の無い物か呼んだ人の物だけ）
  with m as (
    select x.id, x.title, x.owner_member_id, x.created_at,
           case when x.owner_member_id is null
                     and (select s.parent_id from scopes s where s.id = x.scope_id) is null then 'company'
                when x.owner_member_id is null then 'group'
                when x.source_type_id = 'conversation' then 'ai'
                else 'personal' end as place
      from memories x
     where x.tenant_id = v_t and x.deleted_at is null
  ),
  n as (
    select (select count(*)::int from m where m.place = 'company') as company,
           (select count(*)::int from m where m.place = 'group') as grp,
           (select count(*)::int from m where m.place = 'personal') as personal,
           (select count(*)::int from m where m.place = 'ai') as ai,
           (select count(*)::int from memory_proposals mp
             where mp.tenant_id = v_t and mp.deleted_at is null and mp.decided_at is null) as pending
  )
  select jsonb_build_object(
    'count', n.company + n.grp + n.personal + n.ai + n.pending,
    'company', n.company, 'group', n.grp, 'personal', n.personal, 'ai', n.ai, 'pending', n.pending,
    'recent', coalesce((select jsonb_agg(q.title order by q.created_at desc, q.id desc)
                          from (select m.id, m.title, m.created_at from m
                                 where (m.owner_member_id is null or m.owner_member_id = v_me)
                                   and m.title is not null and m.title <> ''
                                 order by m.created_at desc, m.id desc limit 2) q), '[]'::jsonb))
    into v_memory
    from n;

  -- 版（変更が在った日ごとに 1 つ・番号は古い日から 1）
  select jsonb_build_object('no', count(distinct c.changed_on)::int, 'changed_on', to_char(max(c.changed_on), 'YYYY-MM-DD'))
    into v_version
    from app.company_model_changes c where c.tenant_id = v_t;

  with days as (
    select x.changed_on, (dense_rank() over (order by x.changed_on))::int as no
      from (select distinct c.changed_on from app.company_model_changes c where c.tenant_id = v_t) x
  ),
  latest as (
    select c.part, max(c.changed_on) as changed_on
      from app.company_model_changes c where c.tenant_id = v_t group by c.part
  )
  select coalesce(jsonb_object_agg(q.part, jsonb_build_object('no', q.no, 'count', q.n)), '{}'::jsonb)
    into v_changed
    from (select l.part, d.no,
                 (select count(*)::int from app.company_model_changes c
                   where c.tenant_id = v_t and c.part = l.part and c.changed_on = l.changed_on) as n
            from latest l join days d on d.changed_on = l.changed_on) q;

  with days as (
    select x.changed_on, (dense_rank() over (order by x.changed_on))::int as no
      from (select distinct c.changed_on from app.company_model_changes c where c.tenant_id = v_t) x
  )
  select coalesce(jsonb_agg(q.v order by q.changed_on desc), '[]'::jsonb)
    into v_versions
    from (
      select d.changed_on,
             jsonb_build_object(
               'no', d.no,
               'date', to_char(d.changed_on, 'YYYY-MM-DD'),
               'changes', coalesce((
                 select jsonb_agg(jsonb_build_object('part', g.part, 'count', g.n, 'names', g.names)
                                  order by g.part collate "C")
                   from (select c.part, count(*)::int as n,
                                coalesce((select jsonb_agg(z.name order by z.changed_at, z.target_id)
                                            from (select c2.name, c2.changed_at, c2.target_id
                                                    from app.company_model_changes c2
                                                   where c2.tenant_id = v_t and c2.changed_on = d.changed_on
                                                     and c2.part = c.part and c2.name is not null
                                                   order by c2.changed_at, c2.target_id limit 2) z), '[]'::jsonb) as names
                           from app.company_model_changes c
                          where c.tenant_id = v_t and c.changed_on = d.changed_on
                          group by c.part) g), '[]'::jsonb),
               'by', coalesce((
                 select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name collate "C", b.id)
                   from (select distinct m.id, m.display_name as name
                           from app.company_model_changes c
                           join members m on m.id = c.changed_by and m.tenant_id = v_t
                          where c.tenant_id = v_t and c.changed_on = d.changed_on) b), '[]'::jsonb)) as v
        from days d
       order by d.changed_on desc
       limit 100) q;

  select coalesce(jsonb_agg(app.company_model_template_json(t) order by t.created_at desc, t.id desc), '[]'::jsonb)
    into v_templates
    from app.company_model_templates t
   where t.id in (select x.id from app.company_model_templates x
                   where x.tenant_id = v_t and x.deleted_at is null
                   order by x.created_at desc, x.id desc limit 100);

  return jsonb_build_object(
    'workspace', v_ws, 'version', v_version, 'layers', v_layers,
    'parts', jsonb_build_object('goal', v_goal, 'ledger', v_ledger, 'org', v_org, 'rule', v_rule, 'memory', v_memory),
    'changed', v_changed, 'versions', v_versions, 'templates', v_templates);
end $$;
revoke all on function app.company_model_read() from public;
grant execute on function app.company_model_read() to kaname_app;
