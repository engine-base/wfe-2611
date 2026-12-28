-- 20261228202200 チケットのくり返しと使うスキル（K-2022・契約の口 getTicketRepeat・setTicketRepeat・pauseTicketRepeat・listTicketRepeats・setTicketSkill）
--
-- 表（スキーマ app・アプリの役は直に触れない＝app.scope_favorites と同じ守り方。読み書きは security definer の関数だけ）：
--   app.ticket_repeat_rules：チケット 1 つに 1 行（決まり・動かす人・次に動く時刻）
--   app.ticket_repeat_runs ：回ごとに 1 行（(ticket_id, slot_at) は 1 つだけ）
--   app.ticket_skills      ：チケット 1 つに 1 行（このチケットで使うスキル）
--   app.rest_days          ：土日のほかの休みの日（tenant_id null＝全部の会社・種類は字のまま・最初は 0 行）
-- 数（1 回に作る回・一覧の件数・探す日数 など）は app.ticket_repeat_limits() の 1 か所に置く。
-- 時刻は日本時間（Asia/Tokyo）で決め、timestamptz で持つ。
-- 決めた時刻に回を作る app.ticket_repeat_fire() は、PC が仕事を取りに来た時と、くり返しの読む口の前に呼ばれる（時計で起きる仕組みは持たない）。

create table if not exists app.ticket_repeat_rules (
  ticket_id uuid primary key references tickets(id),
  tenant_id uuid not null references tenants(id),
  enabled boolean not null,
  paused boolean not null default false,
  unit text not null check (unit in ('daily', 'weekly', 'monthly', 'interval')),
  weekdays smallint[] not null default '{}',
  month_day text not null default '1',
  interval_n integer not null default 1 check (interval_n between 1 and 365),
  interval_unit text not null default 'day' check (interval_unit in ('day', 'week')),
  run_time time not null,
  from_on date not null,
  until_on date check (until_on is null or until_on >= from_on),
  holiday text not null check (holiday in ('run', 'prev', 'next', 'skip')),
  runner_member_id uuid not null references members(id),
  next_run_at timestamptz,
  last_tried_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);
create index if not exists ticket_repeat_rules_due_idx
  on app.ticket_repeat_rules (tenant_id, runner_member_id, next_run_at) where enabled and not paused;
revoke all on app.ticket_repeat_rules from kaname_app;

create table if not exists app.ticket_repeat_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  ticket_id uuid not null references tickets(id),
  slot_at timestamptz not null,
  run_ticket_id uuid references tickets(id),
  state text not null check (state in ('started', 'not_started')),
  reason text,
  runner_member_id uuid not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, slot_at)
);
create index if not exists ticket_repeat_runs_run_ticket_idx on app.ticket_repeat_runs (run_ticket_id);
revoke all on app.ticket_repeat_runs from kaname_app;

create table if not exists app.ticket_skills (
  ticket_id uuid primary key references tickets(id),
  tenant_id uuid not null references tenants(id),
  distribution_id uuid not null references distributions(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
revoke all on app.ticket_skills from kaname_app;

create table if not exists app.rest_days (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),
  day date not null,
  kind text not null default 'holiday',
  name text,
  created_at timestamptz not null default now()
);
create unique index if not exists rest_days_one_idx
  on app.rest_days (coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), day, kind);
revoke all on app.rest_days from kaname_app;

-- 数の置き場（下の関数は数を直に書かず、ここから読む）
create or replace function app.ticket_repeat_limits() returns jsonb
language sql immutable set search_path = public, app, pg_temp as $$
  select jsonb_build_object('fire', 20, 'runs', 50, 'list', 500, 'search_days', 800, 'shift_days', 14,
                            'result_chars', 120, 'report_chars', 4000)
$$;
revoke all on function app.ticket_repeat_limits() from public;

-- 休みの日（土日のほか）：今の会社の行と、会社を持たない行。探す範囲の日だけ・早い順・重なりなし
create or replace function app.ticket_repeat_rest_days() returns date[]
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(array_agg(x.day order by x.day), '{}'::date[])
    from (select distinct r.day
            from app.rest_days r, app.ticket_repeat_limits() l
           where (r.tenant_id is null or r.tenant_id = app.tenant_id())
             and r.day >= (now() at time zone 'Asia/Tokyo')::date - (l->>'shift_days')::int
             and r.day <= (now() at time zone 'Asia/Tokyo')::date + (l->>'search_days')::int + (l->>'shift_days')::int) x
$$;
revoke all on function app.ticket_repeat_rest_days() from public;

-- 次に動く時刻：p_after より後の最初の回（無ければ null）。計算は画面の rule.ts の nextRun と同じ（K2022-API-013 と K2022-UT-003 が同じ組を見る）
create or replace function app.ticket_repeat_next(p_rule jsonb, p_after timestamptz, p_rest date[] default '{}') returns timestamptz
language plpgsql immutable security definer set search_path = public, app, pg_temp as $$
declare
  l jsonb := app.ticket_repeat_limits();
  v_shift int := (l->>'shift_days')::int;
  v_unit text := p_rule->>'unit';
  v_holiday text := coalesce(p_rule->>'holiday', 'run');
  v_time time := (p_rule->>'time')::time;
  v_from date := (p_rule->>'from_on')::date;
  v_until date := nullif(p_rule->>'until_on', '')::date;
  v_days int[] := array(select x::int from jsonb_array_elements_text(
                          case when jsonb_typeof(p_rule->'weekdays') = 'array' then p_rule->'weekdays' else '[]'::jsonb end) x);
  v_span int := nullif(p_rule->>'interval_n', '')::int * case when p_rule->>'interval_unit' = 'week' then 7 else 1 end;
  v_today date := (p_after at time zone 'Asia/Tokyo')::date;
  v_start date;
  v_base date;
  v_day date;
  v_last int;
  v_want int;
  v_hit boolean;
  v_step int;
  v_at timestamptz;
  i int;
  j int;
begin
  if v_unit is null or v_time is null or v_from is null then return null; end if;
  -- 「次の営業日に動く」で今日に来る回が在るので、少し前の日から探す
  v_start := greatest(v_from, v_today - v_shift);
  for i in 0..(l->>'search_days')::int loop
    v_base := v_start + i;
    exit when v_until is not null and v_base > v_until;
    -- 元の日（休みの日の扱いをかける前）に当たるか
    if v_unit = 'daily' then
      v_hit := true;
    elsif v_unit = 'weekly' then
      v_hit := extract(dow from v_base)::int = any(v_days);
    elsif v_unit = 'monthly' then
      v_last := extract(day from (date_trunc('month', v_base::timestamp) + interval '1 month' - interval '1 day'))::int;
      v_want := case when p_rule->>'month_day' = 'last' then v_last else least((p_rule->>'month_day')::int, v_last) end;
      v_hit := extract(day from v_base)::int = v_want;
    elsif v_unit = 'interval' then
      v_hit := v_span is not null and v_span > 0 and v_base >= v_from and (v_base - v_from) % v_span = 0;
    else
      v_hit := false;
    end if;
    continue when not coalesce(v_hit, false);
    -- 休みの日（土日と p_rest の日）の扱い：そのまま／飛ばす／前後の休みでない日へ（ずらすのは shift_days まで）
    v_day := v_base;
    if v_holiday <> 'run' and (extract(dow from v_day)::int in (0, 6) or v_day = any(p_rest)) then
      continue when v_holiday = 'skip';
      v_step := case when v_holiday = 'prev' then -1 else 1 end;
      j := 0;
      while j < v_shift and (extract(dow from v_day)::int in (0, 6) or v_day = any(p_rest)) loop
        v_day := v_day + v_step;
        j := j + 1;
      end loop;
      continue when extract(dow from v_day)::int in (0, 6) or v_day = any(p_rest);
    end if;
    -- 前の営業日にずらして「いつから」より前になる回は動かない
    continue when v_day < v_from;
    v_at := (v_day + v_time) at time zone 'Asia/Tokyo';
    if v_at > p_after then return v_at; end if;
  end loop;
  return null;
end $$;
revoke all on function app.ticket_repeat_next(jsonb, timestamptz, date[]) from public;
grant execute on function app.ticket_repeat_next(jsonb, timestamptz, date[]) to kaname_app;

-- 決まりを持てる人か（チケットを作る口と同じ境：書ける、かつグループの edit）
create or replace function app.ticket_repeat_can(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.ticket_writable(p_ticket)
     and coalesce((select has_permission(app.user_id(), 'tickets', t.scope_id, 'edit') from tickets t where t.id = p_ticket), false)
$$;
revoke all on function app.ticket_repeat_can(uuid) from public;

-- 回のチケットの結果：最後の done の仕事の結果（空白だけの結果は数えない）。無ければ null
create or replace function app.ticket_repeat_result(p_run_ticket uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select j.result
    from action_runs a join bridge_jobs j on j.id = a.bridge_job_id
   where a.ticket_id = p_run_ticket and j.state_id = 'done' and btrim(coalesce(j.result, ''), E' \t\r\n　') <> ''
   order by coalesce(j.finished_at, j.created_at) desc, j.id desc
   limit 1
$$;
revoke all on function app.ticket_repeat_result(uuid) from public;

-- 結果の 1 行：空でない最初の行を result_chars 字まで
create or replace function app.ticket_repeat_result_head(p_result text) returns text
language sql immutable security definer set search_path = public, app, pg_temp as $$
  select left(btrim(x.line, E' \t\r\n　'), (app.ticket_repeat_limits()->>'result_chars')::int)
    from regexp_split_to_table(p_result, E'\r?\n') with ordinality as x(line, n)
   where btrim(x.line, E' \t\r\n　') <> ''
   order by x.n
   limit 1
$$;
revoke all on function app.ticket_repeat_result_head(text) from public;

-- 決まりの行 → 口の体と同じ鍵の jsonb（app.ticket_repeat_next に渡す形）
create or replace function app.ticket_repeat_rule_json(r app.ticket_repeat_rules) returns jsonb
language sql immutable set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'unit', r.unit,
    'weekdays', coalesce((select jsonb_agg(d order by d) from unnest(r.weekdays) d), '[]'::jsonb),
    'month_day', r.month_day,
    'interval_n', r.interval_n,
    'interval_unit', r.interval_unit,
    'time', to_char(r.run_time, 'HH24:MI'),
    'from_on', to_char(r.from_on, 'YYYY-MM-DD'),
    'until_on', to_char(r.until_on, 'YYYY-MM-DD'),
    'holiday', r.holiday)
$$;
revoke all on function app.ticket_repeat_rule_json(app.ticket_repeat_rules) from public;

-- 読む関数（view・get・list）は volatile：読む口が「回を作る → 読む」を 1 本の文で流すので、同じ文の中で出来た回が見えるようにする
-- 読む：TicketRepeat の形（鍵はちょうど 25）。見えるかは呼び手（app.ticket_repeat_get ほか）が先に確かめる
create or replace function app.ticket_repeat_view(p_ticket uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  l jsonb := app.ticket_repeat_limits();
  t tickets%rowtype;
  r app.ticket_repeat_rules%rowtype;
  v_has boolean;
  v_rule jsonb;
  v_rest date[] := app.ticket_repeat_rest_days();
  v_next timestamptz;
  v_kind text;
  v_origin jsonb;
  v_runs jsonb;
  v_skill jsonb;
  v_result text;
  o record;
  v_now timestamp := now() at time zone 'Asia/Tokyo';
begin
  select * into t from tickets where id = p_ticket;
  select * into r from app.ticket_repeat_rules where ticket_id = p_ticket;
  v_has := found;
  if v_has then
    v_rule := app.ticket_repeat_rule_json(r);
  else
    -- 決めた事が無いチケット：入れた時の最初の決め（表に行は作らない）
    v_rule := jsonb_build_object('unit', 'daily', 'weekdays', jsonb_build_array(1), 'month_day', '1', 'interval_n', 3,
                                 'interval_unit', 'day', 'time', '09:00',
                                 'from_on', to_char(v_now::date + 1, 'YYYY-MM-DD'), 'until_on', null, 'holiday', 'run');
  end if;
  if not v_has or not r.enabled then
    v_kind := 'off';
  elsif r.paused then
    v_kind := 'paused';
  elsif not app.ticket_member_ok(r.tenant_id, r.runner_member_id) then
    v_kind := 'no_runner';
  else
    v_next := app.ticket_repeat_next(v_rule, now(), v_rest);
    v_kind := case when v_next is null then 'ended' else 'at' end;
  end if;

  -- このチケットが動いた回のチケットなら、元と回の日時と結果
  select u.slot_at, s.id, s.number, s.title into o
    from app.ticket_repeat_runs u join tickets s on s.id = u.ticket_id
   where u.run_ticket_id = p_ticket
   order by u.slot_at desc limit 1;
  if found then
    v_result := app.ticket_repeat_result(p_ticket);
    v_origin := jsonb_build_object('ticket_id', o.id, 'number', o.number, 'title', o.title, 'slot_at', o.slot_at,
                                   'result', app.ticket_repeat_result_head(v_result),
                                   'report', left(v_result, (l->>'report_chars')::int));
  end if;

  select coalesce(jsonb_agg(x.j order by x.slot_at desc), '[]'::jsonb) into v_runs
    from (select u.slot_at,
                 jsonb_build_object(
                   'id', u.id, 'slot_at', u.slot_at, 'state', u.state, 'reason', u.reason,
                   'run_ticket', case when k.id is null then null else
                     jsonb_build_object('id', k.id, 'number', k.number, 'stage_key', g.key, 'stage_name', g.name) end,
                   'result', case when k.id is null then null
                                  else app.ticket_repeat_result_head(app.ticket_repeat_result(k.id)) end,
                   'created_at', u.created_at) as j
            from app.ticket_repeat_runs u
            left join tickets k on k.id = u.run_ticket_id
            left join ticket_stages g on g.id = k.stage_id
           where u.ticket_id = p_ticket
           order by u.slot_at desc
           limit (l->>'runs')::int) x;

  select jsonb_build_object('id', d.id, 'name', coalesce(nullif(btrim(d.name), ''), d.key)) into v_skill
    from app.ticket_skills k join distributions d on d.id = k.distribution_id
   where k.ticket_id = p_ticket;

  return jsonb_build_object(
    'ticket_id', t.id, 'number', t.number, 'title', t.title,
    'on', coalesce(v_has and r.enabled, false),
    'paused', coalesce(v_has and r.enabled and r.paused, false),
    'unit', v_rule->'unit', 'weekdays', v_rule->'weekdays', 'month_day', v_rule->'month_day',
    'interval_n', v_rule->'interval_n', 'interval_unit', v_rule->'interval_unit', 'time', v_rule->'time',
    'from_on', v_rule->'from_on', 'until_on', v_rule->'until_on', 'holiday', v_rule->'holiday',
    'next_kind', v_kind,
    'next_run_at', case when v_kind = 'at' then v_next end,
    'runner_name', case when v_has then app.member_name(r.runner_member_id) end,
    'version', case when v_has then r.version else 0 end,
    'can_edit', app.ticket_repeat_can(p_ticket))
    || jsonb_build_object(
    'origin', v_origin,
    'runs', v_runs,
    'rest_days', coalesce((select jsonb_agg(to_char(d, 'YYYY-MM-DD') order by d) from unnest(v_rest) d), '[]'::jsonb),
    'now_ymd', to_char(v_now, 'YYYY-MM-DD'),
    'now_time', to_char(v_now, 'HH24:MI'),
    'skill', v_skill);
end $$;
revoke all on function app.ticket_repeat_view(uuid) from public;

-- 見えるチケットか（無い・消された・別の会社・見えない は偽）
create or replace function app.ticket_repeat_seen(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.tenant_id() is not null and app.user_id() is not null and app.member_ok()
     and exists (select 1 from tickets t where t.id = p_ticket and t.tenant_id = app.tenant_id() and t.deleted_at is null)
     and app.ticket_visible(p_ticket)
$$;
revoke all on function app.ticket_repeat_seen(uuid) from public;

create or replace function app.ticket_repeat_get(p_ticket uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
begin
  if not app.ticket_repeat_seen(p_ticket) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
end $$;
revoke all on function app.ticket_repeat_get(uuid) from public;
grant execute on function app.ticket_repeat_get(uuid) to kaname_app;

-- 一覧：見えるチケットの enabled の決まり（次に動く時刻の早い順・止めている物と時刻の無い物は後・同じなら番号の順）
create or replace function app.ticket_repeat_list() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare l jsonb := app.ticket_repeat_limits(); v_rows jsonb; v_limit int := (l->>'list')::int;
begin
  if app.tenant_id() is null or app.user_id() is null or not app.member_ok() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select coalesce(jsonb_agg(x.j order by x.at nulls last, x.number, x.id), '[]'::jsonb) into v_rows
    from (select t.id, t.number, case when r.paused then null else r.next_run_at end as at,
                 jsonb_build_object(
                   'ticket_id', t.id, 'number', t.number, 'title', t.title, 'unit', r.unit,
                   'weekdays', coalesce((select jsonb_agg(d order by d) from unnest(r.weekdays) d), '[]'::jsonb),
                   'month_day', r.month_day, 'interval_n', r.interval_n, 'interval_unit', r.interval_unit,
                   'time', to_char(r.run_time, 'HH24:MI'), 'paused', r.paused,
                   'next_kind', case when r.paused then 'paused'
                                     when not app.ticket_member_ok(r.tenant_id, r.runner_member_id) then 'no_runner'
                                     when r.next_run_at is null then 'ended' else 'at' end,
                   'next_run_at', case when r.paused or not app.ticket_member_ok(r.tenant_id, r.runner_member_id)
                                       then null else r.next_run_at end) as j
            from app.ticket_repeat_rules r join tickets t on t.id = r.ticket_id
           where r.tenant_id = app.tenant_id() and r.enabled and t.deleted_at is null and app.ticket_visible(t.id)
           order by case when r.paused then null else r.next_run_at end nulls last, t.number, t.id
           limit v_limit) x;
  return jsonb_build_object('ok', true, 'data', v_rows,
                            'meta', jsonb_build_object('count', jsonb_array_length(v_rows), 'limit', v_limit));
end $$;
revoke all on function app.ticket_repeat_list() from public;
grant execute on function app.ticket_repeat_list() to kaname_app;

-- 一覧の絞り込み：今の会社の enabled の決まりが在るか（止めている物も真）
create or replace function app.ticket_repeat_on(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from app.ticket_repeat_rules r
                  where r.ticket_id = p_ticket and r.tenant_id = app.tenant_id() and r.enabled)
$$;
revoke all on function app.ticket_repeat_on(uuid) from public;
grant execute on function app.ticket_repeat_on(uuid) to kaname_app;

-- 決める：入れる（on true）・切る（on false。決めは残す）。断りは { error }：not_found・forbidden・version・done・run_ticket
create or replace function app.ticket_repeat_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  t tickets%rowtype; r app.ticket_repeat_rules%rowtype; v_has boolean; v_on boolean := (p->>'on')::boolean;
  v_rule jsonb; v_days smallint[];
begin
  if v_tenant is null or v_me is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(p_ticket) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.ticket_repeat_can(p_ticket) then return jsonb_build_object('error', 'forbidden'); end if;
  select * into r from app.ticket_repeat_rules where ticket_id = p_ticket for update;
  v_has := found;
  if (p->>'version')::int <> (case when v_has then r.version else 0 end) then return jsonb_build_object('error', 'version'); end if;
  if v_on then
    if t.completed_at is not null
       or exists (select 1 from ticket_stages s where s.id = t.stage_id and s.key = 'done') then
      return jsonb_build_object('error', 'done');
    end if;
    if exists (select 1 from app.ticket_repeat_runs u where u.run_ticket_id = p_ticket) then
      return jsonb_build_object('error', 'run_ticket');
    end if;
    -- 送られなかった欄は、前の決め（無ければ最初の決め）のまま
    v_days := case when jsonb_typeof(p->'weekdays') = 'array'
                   then array(select x::smallint from jsonb_array_elements_text(p->'weekdays') x order by 1)
                   when v_has then r.weekdays else array[1]::smallint[] end;
    v_rule := jsonb_build_object(
      'unit', p->>'unit',
      'weekdays', to_jsonb(v_days),
      'month_day', coalesce(p->>'month_day', case when v_has then r.month_day end, '1'),
      'interval_n', coalesce((p->>'interval_n')::int, case when v_has then r.interval_n end, 3),
      'interval_unit', coalesce(p->>'interval_unit', case when v_has then r.interval_unit end, 'day'),
      'time', p->>'time', 'from_on', p->>'from_on', 'until_on', p->>'until_on', 'holiday', p->>'holiday');
    insert into app.ticket_repeat_rules as x
        (ticket_id, tenant_id, enabled, paused, unit, weekdays, month_day, interval_n, interval_unit, run_time, from_on,
         until_on, holiday, runner_member_id, next_run_at, last_tried_at, version, created_by, updated_by)
      values (p_ticket, v_tenant, true, false, v_rule->>'unit', v_days, v_rule->>'month_day', (v_rule->>'interval_n')::int,
              v_rule->>'interval_unit', (v_rule->>'time')::time, (v_rule->>'from_on')::date,
              nullif(v_rule->>'until_on', '')::date, v_rule->>'holiday', v_me,
              app.ticket_repeat_next(v_rule, now(), app.ticket_repeat_rest_days()), null, 1, v_me, v_me)
      on conflict (ticket_id) do update
        set enabled = true, paused = false, unit = excluded.unit, weekdays = excluded.weekdays, month_day = excluded.month_day,
            interval_n = excluded.interval_n, interval_unit = excluded.interval_unit, run_time = excluded.run_time,
            from_on = excluded.from_on, until_on = excluded.until_on, holiday = excluded.holiday,
            runner_member_id = excluded.runner_member_id, next_run_at = excluded.next_run_at, last_tried_at = null,
            version = x.version + 1, updated_at = now(), updated_by = v_me;
  elsif v_has then
    update app.ticket_repeat_rules
       set enabled = false, paused = false, next_run_at = null, version = version + 1, updated_at = now(), updated_by = v_me
     where ticket_id = p_ticket;
  else
    -- 決めた事が無いチケットを切る：何も書かない（version 0 のまま）
    return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
  end if;
  -- 証跡（題名・本文は書かない）
  perform app.record_audit('ticket_repeat.set', 'tickets', p_ticket::text, 'C2',
    jsonb_build_object('on', v_on, 'unit', case when v_on then p->>'unit' else r.unit end));
  return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
end $$;
revoke all on function app.ticket_repeat_set(uuid, jsonb) from public;
grant execute on function app.ticket_repeat_set(uuid, jsonb) to kaname_app;

-- 止める・再開する。断りは { error }：not_found・forbidden・off・version。今と同じ値なら何も書かずに今の形を返す
create or replace function app.ticket_repeat_pause(p_ticket uuid, p_paused boolean, p_version integer) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  t tickets%rowtype; r app.ticket_repeat_rules%rowtype;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(p_ticket) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.ticket_repeat_can(p_ticket) then return jsonb_build_object('error', 'forbidden'); end if;
  select * into r from app.ticket_repeat_rules where ticket_id = p_ticket for update;
  if not found or not r.enabled then return jsonb_build_object('error', 'off'); end if;
  if p_version <> r.version then return jsonb_build_object('error', 'version'); end if;
  if r.paused is distinct from p_paused then
    update app.ticket_repeat_rules
       set paused = p_paused,
           next_run_at = case when p_paused then null
                              else app.ticket_repeat_next(app.ticket_repeat_rule_json(r), now(), app.ticket_repeat_rest_days()) end,
           last_tried_at = null, version = version + 1, updated_at = now(), updated_by = v_me
     where ticket_id = p_ticket;
    perform app.record_audit('ticket_repeat.pause', 'tickets', p_ticket::text, 'C2', jsonb_build_object('paused', p_paused));
  end if;
  return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
end $$;
revoke all on function app.ticket_repeat_pause(uuid, boolean, integer) from public;
grant execute on function app.ticket_repeat_pause(uuid, boolean, integer) to kaname_app;

-- 使うスキルを選ぶ・外す（p_skill null）。断りは { error }：not_found・forbidden・done・skill_off。決まりの version は変えない
create or replace function app.ticket_skill_set(p_ticket uuid, p_skill uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(p_ticket) then return jsonb_build_object('error', 'not_found'); end if;
  if not app.ticket_repeat_can(p_ticket) then return jsonb_build_object('error', 'forbidden'); end if;
  if t.completed_at is not null
     or exists (select 1 from ticket_stages s where s.id = t.stage_id and s.key = 'done') then
    return jsonb_build_object('error', 'done');
  end if;
  if p_skill is null then
    delete from app.ticket_skills where ticket_id = p_ticket;
  else
    -- 今の会社で使えるスキルか（運営が配るスキルで、今の会社に配られていて、管理者が切っていない）
    if not exists (
         select 1 from distributions d
           join tenant_distributions td on td.distribution_id = d.id and td.tenant_id = v_tenant
                                       and td.deleted_at is null and td.enabled is not false
          where d.id = p_skill and d.kind_id = 'skill' and d.deleted_at is null and d.tenant_id = app.ops_tenant_id()) then
      return jsonb_build_object('error', 'skill_off');
    end if;
    insert into app.ticket_skills (ticket_id, tenant_id, distribution_id, updated_by)
      values (p_ticket, v_tenant, p_skill, v_me)
      on conflict (ticket_id) do update set distribution_id = excluded.distribution_id, updated_at = now(), updated_by = v_me;
  end if;
  perform app.record_audit('ticket_skill.set', 'tickets', p_ticket::text, 'C2', jsonb_build_object('skill_id', p_skill));
  return jsonb_build_object('ok', true, 'data', app.ticket_repeat_view(p_ticket));
end $$;
revoke all on function app.ticket_skill_set(uuid, uuid) from public;
grant execute on function app.ticket_skill_set(uuid, uuid) to kaname_app;

-- 決めた時刻に回を作る。呼んだ人が動かす人の、時刻を過ぎた決まりだけを見る（1 回に fire 件まで）。
--   決まりごとの例外は、その決まりの書き込みだけ戻して last_tried_at を入れ、次へ進む。全体の例外は { ok: false }（読む口と PC の口を落とさない）。
--   kaname.actor は入れない（段の変更の行は呼んだ人＝動かす人の名前になる）
create or replace function app.ticket_repeat_fire() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  l jsonb := app.ticket_repeat_limits();
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  v_rest date[];
  r app.ticket_repeat_rules%rowtype; t tickets%rowtype;
  v_rule jsonb; v_slot timestamptz; v_n timestamptz; v_next timestamptz; v_day date;
  v_run uuid; v_new uuid; v_stage uuid; v_body jsonb; v_sid uuid; v_res jsonb; v_code text;
  v_req boolean; v_prio text; v_reason text;
  v_started int := 0; v_not int := 0; v_stopped int := 0; v_what text; i int;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', true, 'started', 0, 'not_started', 0, 'stopped', 0);
  end if;
  v_rest := app.ticket_repeat_rest_days();
  for r in
    select * from app.ticket_repeat_rules x
     where x.tenant_id = v_tenant and x.runner_member_id = v_me and x.enabled and not x.paused and x.next_run_at <= now()
     order by x.last_tried_at asc nulls first, x.next_run_at, x.ticket_id
     limit (l->>'fire')::int
     for update skip locked
  loop
    v_what := null;
    begin
      v_rule := app.ticket_repeat_rule_json(r);
      -- ① 回＝今以下の一番新しい回（動かしそびれた回は一番新しい 1 回だけ）
      v_slot := r.next_run_at;
      for i in 1..(l->>'search_days')::int loop
        v_n := app.ticket_repeat_next(v_rule, v_slot, v_rest);
        exit when v_n is null or v_n > now();
        v_slot := v_n;
      end loop;
      v_next := app.ticket_repeat_next(v_rule, now(), v_rest);
      v_day := (v_slot at time zone 'Asia/Tokyo')::date;
      select * into t from tickets where id = r.ticket_id for update;
      if t.id is null or t.deleted_at is not null
         or t.completed_at is not null or exists (select 1 from ticket_stages s where s.id = t.stage_id and s.key = 'done') then
        -- ② 元のチケットが消された・完了した：決まりを切る（回は作らない）
        update app.ticket_repeat_rules set enabled = false, next_run_at = null, last_tried_at = null, updated_at = now()
         where ticket_id = r.ticket_id;
        perform app.record_audit('ticket_repeat.stop', 'tickets', r.ticket_id::text, 'C2',
          jsonb_build_object('reason', case when t.id is null or t.deleted_at is not null then 'ticket_deleted' else 'ticket_done' end));
        v_what := 'stopped';
      else
        -- ③ 回の行（同じ回は 1 つだけ）。もう在る回なら次の時刻だけ進める
        insert into app.ticket_repeat_runs (tenant_id, ticket_id, slot_at, state, runner_member_id)
          values (v_tenant, r.ticket_id, v_slot, 'not_started', v_me)
          on conflict (ticket_id, slot_at) do nothing
          returning id into v_run;
        if v_run is null then
          null;
        elsif not app.ticket_repeat_can(r.ticket_id) then
          -- ④ 動かす人が決まりを持てなくなった：回のチケットは作らない
          update app.ticket_repeat_runs set reason = 'FORBIDDEN' where id = v_run;
          v_what := 'not_started';
        else
          -- ⑤ 回のチケット（優先度と理由は複製の子と同じ決まり）
          select pr.reason_required into v_req from ticket_priorities pr
           where pr.tenant_id = v_tenant and pr.key = t.priority and pr.deleted_at is null;
          if not found then
            v_prio := 'mid'; v_reason := null;
          elsif v_req then
            if coalesce(btrim(t.priority_reason, E' \t\r\n　'), '') = '' then
              v_prio := 'mid'; v_reason := null;
            else
              v_prio := t.priority; v_reason := t.priority_reason;
            end if;
          else
            v_prio := t.priority; v_reason := null;
          end if;
          select id into v_stage from ticket_stages where tenant_id = v_tenant and key = 'todo' and deleted_at is null;
          insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id,
                               start_on, due_on, priority, priority_reason, estimate_minutes, created_by, updated_by)
            values (v_tenant, t.scope_id, 'pending', t.kind_id, v_stage,
                    t.title || '（' || to_char(v_day, 'FMMM/FMDD') || ' の回）', v_me,
                    v_day, v_day, v_prio, v_reason, t.estimate_minutes, v_me, v_me)
            returning id into v_new;
          select s.body into v_body from ticket_sections s
           where s.ticket_id = t.id and s.tenant_id = v_tenant and s.section_key = 'body' and s.deleted_at is null
           order by s.position, s.created_at limit 1;
          if v_body is not null then
            insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
              values (v_tenant, v_new, 'body', 0, v_body, 1, v_me, v_me) returning id into v_sid;
            insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, created_by)
              values (v_tenant, v_new, v_sid, 1, v_body, v_me, v_me);
          end if;
          -- 確認項目：app.ticket_duplicate_apply と同じ写し方（消していない行を並びの順に・チェックなし・版 1）
          insert into test_specs (tenant_id, ticket_id, check_kind, title, judge_type, params, source, source_ref_id, version,
                                  created_by, updated_by, created_at)
            select v_tenant, v_new, s.check_kind, s.title, s.judge_type, s.params, s.source, s.source_ref_id, 1, v_me, v_me,
                   now() + (row_number() over (order by s.sort_no nulls last, s.created_at, s.id) * interval '1 microsecond')
              from test_specs s
             where s.ticket_id = t.id and s.tenant_id = v_tenant and s.deleted_at is null;
          insert into app.ticket_skills (ticket_id, tenant_id, distribution_id, updated_by)
            select v_new, v_tenant, k.distribution_id, v_me from app.ticket_skills k where k.ticket_id = t.id;
          v_res := app.ticket_link_derive(v_new, t.id);
          if v_res ? 'error' then
            raise exception 'app.ticket_repeat_fire: 派生元を張れない（%）', v_res->>'error';
          end if;
          -- ⑥ 証跡（相手は元のチケット）
          perform app.record_audit('ticket_repeat.fire', 'tickets', t.id::text, 'C2',
            jsonb_build_object('run_ticket_id', v_new, 'slot_at', v_slot));
          -- ⑦ 自分の AI に任せる（今ある口のまま）
          v_res := app.ticket_delegate(v_new, 'くり返しの回です（元のチケットに確認項目がありません）');
          if coalesce((v_res->>'ok')::boolean, false) then
            update app.ticket_repeat_runs set state = 'started', run_ticket_id = v_new where id = v_run;
            v_what := 'started';
          else
            v_code := coalesce(v_res->>'code', 'UNKNOWN');
            update app.ticket_repeat_runs set reason = v_code, run_ticket_id = v_new where id = v_run;
            perform app.ticket_system_line(v_new, v_me,
              'くり返しの回を作りましたが、AI に任せられませんでした（'
              || case when v_code = 'NO_PC' then 'PC がつながっていません' else v_code end || '）');
            v_what := 'not_started';
          end if;
        end if;
        -- ⑧ 次の回へ進める
        update app.ticket_repeat_rules set next_run_at = v_next, last_tried_at = null, updated_at = now()
         where ticket_id = r.ticket_id;
      end if;
    exception when others then
      -- その決まりの書き込みは全部戻った。後ろに回して次の呼び出しでもう一度試す
      -- 訳は DB の記録に残す（エラーの種類の番号だけ。中身の字は出さない）
      raise warning 'app.ticket_repeat_fire: 回を作れなかった（ticket %・%）', r.ticket_id, sqlstate;
      v_what := null;
      update app.ticket_repeat_rules set last_tried_at = now() where ticket_id = r.ticket_id;
    end;
    if v_what = 'started' then v_started := v_started + 1;
    elsif v_what = 'not_started' then v_not := v_not + 1;
    elsif v_what = 'stopped' then v_stopped := v_stopped + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'started', v_started, 'not_started', v_not, 'stopped', v_stopped);
exception when others then
  raise warning 'app.ticket_repeat_fire: 決まりを読む所で止まった（%）', sqlstate;
  return jsonb_build_object('ok', false, 'started', 0, 'not_started', 0, 'stopped', 0);
end $$;
revoke all on function app.ticket_repeat_fire() from public;
grant execute on function app.ticket_repeat_fire() to kaname_app;

-- AI への頼みの文の「項目」：今の定義（20261202100300_ticket_priority_restore.sql）のまま作り直し、優先度の行の後に
--   使うスキルの 1 行を足す（行が無いチケットの答えは前と 1 字も変わらない）
create or replace function app.ticket_brief_items(p_ticket uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare t tickets%rowtype; v_kind text; v_prio text; v_lines text[]; f record; v_val text; v_skill text;
begin
  select * into t from tickets where id = p_ticket;
  if t.id is null then return ''; end if;
  select k.name into v_kind from ticket_kinds k where k.id = t.kind_id;
  -- 段の名前は自分の会社の優先度のマスタから（消した段も行は残るので引ける・引けなければ key の字）
  select p.name into v_prio from ticket_priorities p where p.tenant_id = t.tenant_id and p.key = t.priority;
  v_lines := array[
    '- 題名: ' || t.title,
    '- 種別: ' || coalesce(v_kind, ''),
    '- 期限: ' || coalesce(to_char(t.due_on, 'YYYY-MM-DD'), 'なし'),
    '- 優先度: ' || coalesce(v_prio, t.priority, '')
      || case when nullif(btrim(coalesce(t.priority_reason, '')), '') is not null then '（理由：' || t.priority_reason || '）' else '' end];
  -- ★ K-2022：使うスキル（名前と、今使っている版の「何をするか」）
  select coalesce(nullif(btrim(d.name), ''), d.key)
         || case when nullif(btrim(coalesce(dv.snapshot->>'does', '')), '') is not null
                 then '（' || (dv.snapshot->>'does') || '）' else '' end
    into v_skill
    from app.ticket_skills k
    join distributions d on d.id = k.distribution_id
    left join tenant_distributions td on td.distribution_id = d.id and td.tenant_id = t.tenant_id and td.deleted_at is null
    left join distribution_versions dv on dv.distribution_id = d.id and dv.version = coalesce(td.version_in_use, d.current_version)
   where k.ticket_id = t.id;
  if v_skill is not null then v_lines := v_lines || ('- 使うスキル: ' || v_skill); end if;
  for f in
    select cf.id, cf.name, cf.field_type, cf.options, v.value
      from custom_fields cf join ticket_field_values v on v.field_id = cf.id and v.ticket_id = t.id and v.deleted_at is null
     where cf.tenant_id = t.tenant_id and cf.deleted_at is null
       and (not exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.deleted_at is null)
            or exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.kind_id = t.kind_id and ck.deleted_at is null))
     order by cf.position, cf.created_at, cf.id
  loop
    v_val := case f.field_type
      when 'check' then case when f.value = 'true'::jsonb then 'はい' when f.value = 'false'::jsonb then 'いいえ' end
      when 'money' then case when jsonb_typeof(f.value) = 'number' then to_char((f.value #>> '{}')::numeric, 'FM999,999,999,999,999,990') || ' 円' end
      when 'select' then (select o->>'name' from jsonb_array_elements(f.options) o where o->>'id' = f.value #>> '{}' limit 1)
      when 'multi_select' then (select string_agg(o->>'name', '、' order by (o->>'position')::numeric, o->>'id')
                                  from jsonb_array_elements(f.options) o
                                 where jsonb_typeof(f.value) = 'array' and f.value @> to_jsonb(o->>'id'))
      else case when jsonb_typeof(f.value) in ('string', 'number') then f.value #>> '{}' end
    end;
    if coalesce(btrim(v_val), '') = '' then continue; end if;
    v_lines := v_lines || ('- ' || f.name || ': ' || v_val);
  end loop;
  return array_to_string(v_lines, E'\n');
end $$;
revoke all on function app.ticket_brief_items(uuid) from public;

insert into app.schema_migrations (name) values ('20261228202200_ticket_repeat_rules.sql') on conflict do nothing;
