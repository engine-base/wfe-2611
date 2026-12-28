-- 20261228201900 台帳の 1 件（K-2019・契約の口 listLedgerRecords ほか 15 本・D-200.11・D-038・D-076・関門 C2）
--   3 本に分ける（1 本 800 行まで）：この 1 本＝表と列・助けの関数・読む・足す・直す・動かす・消す／
--   20261228201901＝自分のAI の仕事（下書き・案）／20261228201902＝付ける・渡す・配るもの。
--   台帳の形（ledger_definitions・ledger_stages・ledger_fields）と表 ledger_limits・関数 app.ledger_limit ほかは K-2018（20261228100000）の物。
--   この葉が ledger_stages に書くのは rules の中の dispatch の鍵だけ。
--
--   見え方（どの関数も毎回その時の所属と権限を見る）：
--     台帳が見える＝同じ会社・消していない・（グループが visible_scopes に入る か 会社の根 か 見ている人が依頼する人〔requester〕）
--     扱える人（wide）＝閲覧のみ・依頼する人でなく、app.manages_scope(台帳のグループ) か has_permission(本人, 'ledger_records', グループ, 'edit')
--     件が見える＝扱える人は全部／依頼する人は自分の取引先のグループに渡された件／閲覧のみは 0 件／ほかは担当が自分の件
--   証跡の target_type は全部 'ledger_records'（取り込み・下書き・案の頼み・AI の結果は台帳の id、配るものは段階の id が target_id）。

-- ---------------------------------------------------------------- ① 列
alter table ledger_records add column if not exists title text not null default '';
alter table ledger_records add column if not exists seq_no integer;
alter table ledger_records add column if not exists body text not null default '';
alter table ledger_records add column if not exists stage_entered_at timestamptz not null default now();
alter table ledger_records add column if not exists version integer not null default 1;

-- 今ある行の番号を、台帳ごとに作った順で 1 から振る（もう番号の在る行は変えない）
update ledger_records r set seq_no = x.n
  from (select id, (row_number() over (partition by definition_id order by created_at, id))::int as n
          from ledger_records where seq_no is null) x
 where r.id = x.id and r.seq_no is null
   and not exists (select 1 from ledger_records o where o.definition_id is not distinct from r.definition_id and o.seq_no is not null);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ledger_records_seq_no_ck') then
    alter table ledger_records add constraint ledger_records_seq_no_ck check (seq_no is not null);
  end if;
end $$;
-- 消した行も入れる（番号を使い回さない）
create unique index if not exists ledger_records_def_seq_uq on ledger_records (definition_id, seq_no);
create index if not exists ledger_records_def_live_idx on ledger_records (definition_id, created_at desc, seq_no) where deleted_at is null;

-- ---------------------------------------------------------------- ② 表
create table if not exists ledger_record_tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  record_id uuid not null references ledger_records(id),
  ticket_id uuid not null references tickets(id),
  kind text not null check (kind in ('child', 'related')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index if not exists ledger_record_tickets_live_uq on ledger_record_tickets (record_id, ticket_id) where deleted_at is null;
create index if not exists ledger_record_tickets_ticket_idx on ledger_record_tickets (ticket_id);
create index if not exists ledger_record_tickets_tenant_idx on ledger_record_tickets (tenant_id);
drop trigger if exists ledger_record_tickets_updated_at on ledger_record_tickets;
create trigger ledger_record_tickets_updated_at before update on ledger_record_tickets for each row execute function app.set_updated_at();

create table if not exists ledger_record_guest_shares (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  record_id uuid not null references ledger_records(id),
  guest_group_id uuid not null references guest_groups(id),
  field_ids uuid[] not null default '{}',
  shared_by uuid references members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index if not exists ledger_record_guest_shares_live_uq on ledger_record_guest_shares (record_id, guest_group_id) where deleted_at is null;
create index if not exists ledger_record_guest_shares_group_idx on ledger_record_guest_shares (guest_group_id, record_id) where deleted_at is null;
create index if not exists ledger_record_guest_shares_tenant_idx on ledger_record_guest_shares (tenant_id);
drop trigger if exists ledger_record_guest_shares_updated_at on ledger_record_guest_shares;
create trigger ledger_record_guest_shares_updated_at before update on ledger_record_guest_shares for each row execute function app.set_updated_at();

create table if not exists ledger_ai_tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  definition_id uuid not null references ledger_definitions(id),
  record_id uuid references ledger_records(id),
  kind text not null check (kind in ('import_draft', 'advice')),
  state text not null default 'pending' check (state in ('pending', 'ready', 'failed', 'used', 'dealt', 'taken', 'stale')),
  member_id uuid not null references members(id),
  job_id uuid references bridge_jobs(id),
  input jsonb not null default '{}'::jsonb,
  result jsonb,
  ticket_id uuid references tickets(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create index if not exists ledger_ai_tasks_def_idx on ledger_ai_tasks (definition_id, kind, state);
create index if not exists ledger_ai_tasks_record_idx on ledger_ai_tasks (record_id) where record_id is not null;
create index if not exists ledger_ai_tasks_job_idx on ledger_ai_tasks (job_id) where job_id is not null;
create index if not exists ledger_ai_tasks_tenant_idx on ledger_ai_tasks (tenant_id);
drop trigger if exists ledger_ai_tasks_updated_at on ledger_ai_tasks;
create trigger ledger_ai_tasks_updated_at before update on ledger_ai_tasks for each row execute function app.set_updated_at();

-- 3 つの表は関数だけが読み書きする（行の守りの方針は policies/20261228201900_ledger_records_ops.sql・gen_rls.py が作る）
alter table ledger_record_tickets enable row level security;
alter table ledger_record_guest_shares enable row level security;
alter table ledger_ai_tasks enable row level security;

-- 仕事の種類 ledger_ai と、仕事 → 自分のAI の仕事の行
alter table bridge_jobs add column if not exists ledger_ai_task_id uuid references ledger_ai_tasks(id);
create index if not exists bridge_jobs_ledger_ai_task_idx on bridge_jobs (ledger_ai_task_id) where ledger_ai_task_id is not null;
-- 消す訳：K-2019（仕事の種類の候補に ledger_ai を足すため、同じ名前の check を次の行で広げて作り直す・前の 4 つは残す）
-- squawk-ignore ban-drop-constraint
alter table bridge_jobs drop constraint if exists bridge_jobs_kind_check;
alter table bridge_jobs add constraint bridge_jobs_kind_check
  check (kind in ('chat', 'login_check', 'ticket', 'client_request_draft', 'task_letter', 'task_candidates', 'task_evening', 'task_digest', 'ledger_ai'));   -- task_ の 4 つは 20261228100000（K-2017）が先に足した物。ここで落とさない

-- 設定の値（全体の既定。会社の行を置けば会社ごとに変わる・コードに数を書かない）
insert into ledger_limits (tenant_id, key, value)
  select null, v.key, v.value
    from (values ('record_stuck_days', 7), ('record_list_max', 500), ('record_import_max', 500)) as v(key, value)
   where not exists (select 1 from ledger_limits l where l.tenant_id is null and l.key = v.key);

-- ---------------------------------------------------------------- ③ 助けの関数（見え方）
-- 見ている人の会社の役（tenant_memberships.role）
create or replace function app.ledger_rec_role() returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select tm.role from tenant_memberships tm
   where tm.tenant_id = app.tenant_id() and tm.member_id = app.user_id() and tm.deleted_at is null
   limit 1
$$;
revoke all on function app.ledger_rec_role() from public;

-- 扱える人か（グループごと）
create or replace function app.ledger_rec_wide(p_scope uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(app.ledger_rec_role(), '') not in ('viewer', 'requester')
     and (app.manages_scope(p_scope) or coalesce(has_permission(app.user_id(), 'ledger_records', p_scope, 'edit'), false))
$$;
revoke all on function app.ledger_rec_wide(uuid) from public;

-- 台帳の見え方：null＝見えない／wide＝全部／own＝自分の担当だけ／shared＝渡された件だけ／none＝0 件
create or replace function app.ledger_rec_mode(p_def uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_scope uuid;
  v_root boolean;
  v_role text;
begin
  if v_me is null or v_tenant is null then return null; end if;
  select d.scope_id, s.parent_id is null into v_scope, v_root
    from ledger_definitions d join scopes s on s.id = d.scope_id
   where d.id = p_def and d.tenant_id = v_tenant and d.deleted_at is null;
  if not found then return null; end if;
  v_role := app.ledger_rec_role();
  if v_role is null then return null; end if;
  if v_role = 'requester' then return 'shared'; end if;
  if not (v_root or v_scope = any (visible_scopes(v_me))) then return null; end if;
  if v_role = 'viewer' then return 'none'; end if;
  if app.ledger_rec_wide(v_scope) then return 'wide'; end if;
  return 'own';
end $$;
revoke all on function app.ledger_rec_mode(uuid) from public;

-- 1 件の見え方：null＝見えない／wide・own・shared
create or replace function app.ledger_rec_level(p_id uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  r ledger_records%rowtype;
  v_mode text;
begin
  select * into r from ledger_records where id = p_id and tenant_id = app.tenant_id() and deleted_at is null;
  if not found then return null; end if;
  v_mode := app.ledger_rec_mode(r.definition_id);
  if v_mode = 'wide' then return 'wide'; end if;
  if v_mode = 'own' and r.assignee_id = app.user_id() then return 'own'; end if;
  if v_mode = 'shared' and exists (
       select 1 from ledger_record_guest_shares gs
        where gs.record_id = r.id and gs.tenant_id = r.tenant_id and gs.deleted_at is null
          and gs.guest_group_id = app.my_guest_group()) then
    return 'shared';
  end if;
  return null;
end $$;
revoke all on function app.ledger_rec_level(uuid) from public;

-- 止まっている日数（日本時間の日の差）。段階なし・終わりの段階・設定の日数より短い間は null
create or replace function app.ledger_rec_stuck(p_stage uuid, p_entered timestamptz, p_after int) returns int
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
    when p_stage is null then null
    when exists (select 1 from ledger_stages s where s.id = p_stage and s.is_done) then null
    when ((now() at time zone 'Asia/Tokyo')::date - (p_entered at time zone 'Asia/Tokyo')::date) >= p_after
      then ((now() at time zone 'Asia/Tokyo')::date - (p_entered at time zone 'Asia/Tokyo')::date)
  end
$$;
revoke all on function app.ledger_rec_stuck(uuid, timestamptz, int) from public;

-- 配るものの並び（Dispatch）：{ id, title, note, assignee: { id, name, kind } }
create or replace function app.ledger_dispatch_json(p_rules jsonb) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.e->>'id', 'title', x.e->>'title', 'note', coalesce(x.e->>'note', ''),
           'assignee', jsonb_build_object('id', x.e->>'assignee_id', 'name', coalesce(m.display_name, ''),
                                          'kind', case when m.kind_id = 'human' then 'human' else 'ai' end)) order by x.n), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_rules->'dispatch') = 'array' then p_rules->'dispatch' else '[]'::jsonb end)
         with ordinality as x(e, n)
    left join members m on m.id = app.ledger_uuid(x.e->'assignee_id')
$$;
revoke all on function app.ledger_dispatch_json(jsonb) from public;

-- 一覧の 1 件（Row・鍵ちょうど 16）。p_mode は wide・own・shared
create or replace function app.ledger_rec_row(r ledger_records, p_mode text, p_name text, p_after int) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', r.id,
    'ledger_id', r.definition_id,
    'number', p_name || '-' || case when r.seq_no < 1000 then lpad(r.seq_no::text, 3, '0') else r.seq_no::text end,
    'title', r.title,
    'stage_id', r.stage_id,
    'stage_entered_at', r.stage_entered_at,
    'stuck_days', app.ledger_rec_stuck(r.stage_id, r.stage_entered_at, p_after),
    'owner', case when p_mode = 'shared' or r.assignee_id is null then null
                  else (select jsonb_build_object('id', m.id, 'name', m.display_name) from members m where m.id = r.assignee_id) end,
    'amount', case when p_mode = 'shared' or r.amount is null then null else to_jsonb(trunc(r.amount)::bigint) end,
    'occurred_on', case when r.occurred_on is null then null else to_char(r.occurred_on, 'YYYY-MM-DD') end,
    'data', coalesce((
      select jsonb_object_agg(f.id::text, r.data->f.key)
        from ledger_fields f
       where f.definition_id = r.definition_id and f.tenant_id = r.tenant_id and f.deleted_at is null
         and coalesce(f.role_id, '') not in ('title', 'amount', 'owner')
         and jsonb_typeof(r.data) = 'object' and r.data ? f.key and jsonb_typeof(r.data->f.key) <> 'null'
         and (p_mode <> 'shared' or exists (
               select 1 from ledger_record_guest_shares gs
                where gs.record_id = r.id and gs.tenant_id = r.tenant_id and gs.deleted_at is null
                  and gs.guest_group_id = app.my_guest_group() and f.id = any (gs.field_ids)))), '{}'::jsonb),
    'mine', p_mode <> 'shared' and r.assignee_id is not distinct from app.user_id() and r.assignee_id is not null,
    'can_edit', p_mode in ('wide', 'own'),
    'version', r.version,
    'created_at', r.created_at,
    'updated_at', r.updated_at)
$$;
revoke all on function app.ledger_rec_row(ledger_records, text, text, int) from public;

-- この件の動き（古い順）。最初は 1 件の created_at・created_by、続きは証跡と案の行
create or replace function app.ledger_rec_log(r ledger_records) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'at', x.at, 'actor_name', x.actor_name, 'kind', x.kind,
           'from_stage_id', x.from_stage, 'to_stage_id', x.to_stage, 'note', x.note) order by x.at, x.ord, x.n), '[]'::jsonb)
    from (
      select r.created_at as at, 0 as ord, 0::bigint as n, 'create'::text as kind,
             (select m.display_name from members m where m.id = r.created_by) as actor_name,
             null::text as from_stage, null::text as to_stage, null::text as note
      union all
      select a.created_at, 1, 0,
             case a.action when 'ledger_records.update' then 'update' when 'ledger_records.stage' then 'stage'
                           when 'ledger_records.link' then 'link' else 'dispatch' end,
             (select m.display_name from members m where m.id = a.actor_member_id),
             case when a.action = 'ledger_records.stage' then a.payload->>'from' end,
             case when a.action = 'ledger_records.stage' then a.payload->>'to' end,
             case when a.action in ('ledger_records.link', 'ledger_records.advice')
                  then (select t.title from tickets t where t.id = app.ledger_uuid(a.payload->'ticket_id')) end
        from audit_events a
       where a.tenant_id = r.tenant_id and a.target_type = 'ledger_records' and a.target_id = r.id::text
         and a.action in ('ledger_records.update', 'ledger_records.stage', 'ledger_records.link', 'ledger_records.advice')
      union all
      select a.created_at, 2, e.n, 'dispatch',
             (select m.display_name from members m where m.id = a.actor_member_id), null, null,
             (select t.title from tickets t where t.id = app.ledger_uuid(e.v))
        from audit_events a
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(a.payload->'dispatched') = 'array' then a.payload->'dispatched' else '[]'::jsonb end)
          with ordinality as e(v, n)
       where a.tenant_id = r.tenant_id and a.target_type = 'ledger_records' and a.target_id = r.id::text
         and a.action = 'ledger_records.stage'
      union all
      select coalesce(j.finished_at, t.updated_at), 3, 0, 'advice', null, null, null, t.result->>'title'
        from ledger_ai_tasks t left join bridge_jobs j on j.id = t.job_id
       where t.tenant_id = r.tenant_id and t.record_id = r.id and t.kind = 'advice'
         and t.state in ('ready', 'dealt', 'taken') and t.deleted_at is null
    ) x
$$;
revoke all on function app.ledger_rec_log(ledger_records) from public;

-- 1 件の中身（Detail・鍵ちょうど 24）
create or replace function app.ledger_rec_detail(p_id uuid, p_mode text) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  r ledger_records%rowtype;
  d ledger_definitions%rowtype;
  v_row jsonb;
  v_wide boolean := p_mode = 'wide';
  v_inner boolean := p_mode in ('wide', 'own');
  v_next jsonb;
  v_cur record;
  v_nx record;
begin
  select * into r from ledger_records where id = p_id;
  select * into d from ledger_definitions where id = r.definition_id;
  v_row := app.ledger_rec_row(r, p_mode, d.name, app.ledger_limit('record_stuck_days'));
  if v_inner and r.stage_id is not null then
    select x.n, x.is_done into v_cur
      from (select st.id, st.is_done, row_number() over (order by st.order_no nulls last, st.created_at, st.id) as n
              from ledger_stages st
             where st.definition_id = d.id and st.tenant_id = d.tenant_id and st.deleted_at is null) x
     where x.id = r.stage_id;
    if found and not v_cur.is_done then
      select x.id, x.label, x.rules into v_nx
        from (select st.id, st.label, st.rules, row_number() over (order by st.order_no nulls last, st.created_at, st.id) as n
                from ledger_stages st
               where st.definition_id = d.id and st.tenant_id = d.tenant_id and st.deleted_at is null) x
       where x.n = v_cur.n + 1;
      if found then
        v_next := jsonb_build_object('stage_id', v_nx.id, 'name', v_nx.label, 'dispatch', app.ledger_dispatch_json(v_nx.rules));
      end if;
    end if;
  end if;
  return v_row || jsonb_build_object(
    'body', case when v_inner then r.body else '' end,
    'can_delete', v_wide,
    'log', case when v_inner then app.ledger_rec_log(r) else '[]'::jsonb end,
    'advice', case when v_wide then (
      select jsonb_build_object('id', t.id, 'text', t.result->>'text', 'ask', t.result->>'ask')
        from ledger_ai_tasks t
       where t.tenant_id = r.tenant_id and t.record_id = r.id and t.kind = 'advice' and t.state = 'ready' and t.deleted_at is null
       order by t.created_at desc, t.id desc limit 1) end,
    'tickets', case when v_inner then coalesce((
      select jsonb_agg(jsonb_build_object(
               'ticket_id', t.id, 'kind', lt.kind, 'number', t.number, 'title', t.title, 'stage', s.name,
               'color_key', s.color_key, 'done', coalesce(s.key = 'done', false),
               'waiting', coalesce(s.key = 'awaiting_approval', false),
               'assignee_name', (select m.display_name from members m where m.id = t.assignee_member_id))
             order by lt.created_at, lt.id)
        from ledger_record_tickets lt
        join tickets t on t.id = lt.ticket_id and t.tenant_id = lt.tenant_id and t.deleted_at is null
        left join ticket_stages s on s.id = t.stage_id
       where lt.record_id = r.id and lt.tenant_id = r.tenant_id and lt.deleted_at is null
         and app.ticket_visible(t.id)), '[]'::jsonb) else '[]'::jsonb end,
    'shares', case when v_wide then coalesce((
      select jsonb_agg(jsonb_build_object('guest_group_id', gs.guest_group_id, 'name', g.name, 'field_ids', to_jsonb(gs.field_ids))
                       order by gs.created_at, gs.id)
        from ledger_record_guest_shares gs join guest_groups g on g.id = gs.guest_group_id
       where gs.record_id = r.id and gs.tenant_id = r.tenant_id and gs.deleted_at is null), '[]'::jsonb) end,
    'next', v_next,
    'read_only', not v_inner);
end $$;
revoke all on function app.ledger_rec_detail(uuid, text) from public;

-- ---------------------------------------------------------------- ④ 助けの関数（入力の確かめ・書き込み）
-- 担当にできる人：同じ会社の消えていない「人」。p_ai が true なら AI社員も（分身は不可）
create or replace function app.ledger_rec_member_ok(p_member uuid, p_ai boolean) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select exists (select 1 from members m
                  where m.id = p_member and m.tenant_id = app.tenant_id() and m.deleted_at is null
                    and (m.kind_id = 'human' or (p_ai and m.kind_id = 'ai_employee')))
$$;
revoke all on function app.ledger_rec_member_ok(uuid, boolean) from public;

-- 追加項目の値（data）を確かめ、表の鍵（ledger_fields.key）に写す。鍵は項目の id。値 null はその鍵を消す
--   → { set: { 表の鍵: 値 }, drop: [表の鍵] } か { error: bad_key | bad_value, field: 'data.<渡した鍵>' }
create or replace function app.ledger_rec_data(p_def uuid, p_data jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  e record;
  f ledger_fields%rowtype;
  v_set jsonb := '{}'::jsonb;
  v_drop jsonb := '[]'::jsonb;
  v_ok boolean;
begin
  if p_data is null or jsonb_typeof(p_data) = 'null' then return jsonb_build_object('set', v_set, 'drop', v_drop); end if;
  if jsonb_typeof(p_data) <> 'object' then return jsonb_build_object('error', 'bad_key', 'field', 'data'); end if;
  -- 先に鍵を全部見る（無い項目・列に結ぶ項目）
  for e in select key from jsonb_each(p_data) order by key loop
    if not exists (select 1 from ledger_fields x
                    where x.id = app.ledger_uuid(to_jsonb(e.key)) and x.definition_id = p_def and x.tenant_id = v_tenant
                      and x.deleted_at is null and coalesce(x.role_id, '') not in ('title', 'amount', 'owner')) then
      return jsonb_build_object('error', 'bad_key', 'field', 'data.' || e.key);
    end if;
  end loop;
  for e in select key, value from jsonb_each(p_data) order by key loop
    select * into f from ledger_fields x where x.id = e.key::uuid;
    if jsonb_typeof(e.value) = 'null' then
      v_drop := v_drop || to_jsonb(f.key);
      continue;
    end if;
    if coalesce(f.data_type_id, 'text') = 'select' then
      -- 選び肢の決まっていない項目は 200 字までの字。決まっていればその中
      v_ok := jsonb_typeof(e.value) = 'string' and char_length(e.value #>> '{}') between 1 and 200
              and (jsonb_typeof(f.options) is distinct from 'array' or jsonb_array_length(f.options) = 0
                   or f.options ? (e.value #>> '{}'));
    else
      v_ok := app.ledger_value_ok(coalesce(f.data_type_id, 'text'), f.options, e.value);
    end if;
    if not coalesce(v_ok, false) then
      return jsonb_build_object('error', 'bad_value', 'field', 'data.' || e.key);
    end if;
    v_set := v_set || jsonb_build_object(f.key, e.value);
  end loop;
  return jsonb_build_object('set', v_set, 'drop', v_drop);
end $$;
revoke all on function app.ledger_rec_data(uuid, jsonb) from public;

-- 名前の最後の砦（口が先に確かめる）：前後の空白を落として 1〜200 字・制御文字なし
create or replace function app.ledger_rec_title(p text) returns text
language plpgsql immutable security definer set search_path = public, app, pg_temp as $$
declare v text := app.ledger_clean(p);
begin
  if char_length(v) not between 1 and 200 or v ~ '[[:cntrl:]]' then
    raise exception '名前が決まりの外' using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app.ledger_rec_title(text) from public;

-- その件の未決の案を古くする（段階が動く・担当が変わる・消える）
create or replace function app.ledger_rec_advice_stale(p_record uuid) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update ledger_ai_tasks set state = 'stale', updated_by = app.user_id()
   where record_id = p_record and tenant_id = app.tenant_id() and kind = 'advice' and state = 'ready'
$$;
revoke all on function app.ledger_rec_advice_stale(uuid) from public;

-- 台帳の 1 件からチケットを 1 つ作る（配るもの・案の片付け）。→ { id, number, title }
--   動かす人が tickets の edit を持たなくても配れるよう、app.ticket_create は通さず直に入れる（種別と段は会社の最初の物・本文は補足の 1 段落）。
--   失敗は例外（取引ごと戻る）
create or replace function app.ledger_ticket_make(p_scope uuid, p_title text, p_note text, p_assignee uuid) returns jsonb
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
  insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, priority, created_by, updated_by)
    values (v_tenant, p_scope, 'pending', v_kind, v_stage, p_title, p_assignee, 'mid', v_me, v_me)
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
revoke all on function app.ledger_ticket_make(uuid, text, text, uuid) from public;

-- ---------------------------------------------------------------- ⑤ 読む
-- 一覧：{ ok, rows, meta }（meta は鍵ちょうど 13）か { error: not_found }
create or replace function app.ledger_record_list(p_ledger uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_mode text := app.ledger_rec_mode(p_ledger);
  v_group uuid := app.my_guest_group();
  d ledger_definitions%rowtype;
  v_after int := app.ledger_limit('record_stuck_days');
  v_max int := app.ledger_limit('record_list_max');
  v_rows jsonb; v_total int; v_count int; v_amount numeric;
  v_summary jsonb := '[]'::jsonb;
  v_advice jsonb; v_state text := 'none';
  v_counts jsonb;
  p jsonb; v_key text; v_role text; v_mkey text; v_val numeric;
  v_month text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM');
begin
  if v_mode is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into d from ledger_definitions where id = p_ledger;

  select count(*) into v_total
    from ledger_records r
   where r.definition_id = d.id and r.tenant_id = v_tenant and r.deleted_at is null
     and (v_mode = 'wide' or (v_mode = 'own' and r.assignee_id = v_me)
          or (v_mode = 'shared' and exists (select 1 from ledger_record_guest_shares gs
                                             where gs.record_id = r.id and gs.tenant_id = v_tenant and gs.deleted_at is null
                                               and gs.guest_group_id = v_group)));
  select coalesce(jsonb_agg(app.ledger_rec_row(x.r, v_mode, d.name, v_after) order by (x.r).created_at desc, (x.r).seq_no), '[]'::jsonb),
         count(*)::int, coalesce(sum(case when v_mode = 'shared' then 0 else trunc((x.r).amount) end), 0)
    into v_rows, v_count, v_amount
    from (select r from ledger_records r
           where r.definition_id = d.id and r.tenant_id = v_tenant and r.deleted_at is null
             and (v_mode = 'wide' or (v_mode = 'own' and r.assignee_id = v_me)
                  or (v_mode = 'shared' and exists (select 1 from ledger_record_guest_shares gs
                                                     where gs.record_id = r.id and gs.tenant_id = v_tenant and gs.deleted_at is null
                                                       and gs.guest_group_id = v_group)))
           order by r.created_at desc, r.seq_no limit v_max) x;

  -- 要約（台帳の形の summary の並びのとおり。取引先の人・閲覧のみには出さない）
  if v_mode in ('wide', 'own') and jsonb_typeof(d.summary) = 'array' then
    for p in select value from jsonb_array_elements(d.summary) loop
      v_key := null; v_role := null; v_mkey := null;
      select f.key, f.role_id into v_key, v_role from ledger_fields f
       where f.id = app.ledger_uuid(p->'field_id') and f.definition_id = d.id and f.tenant_id = v_tenant and f.deleted_at is null;
      select f.key into v_mkey from ledger_fields f
       where f.id = app.ledger_uuid(p->'month_field_id') and f.definition_id = d.id and f.tenant_id = v_tenant and f.deleted_at is null;
      select case when p->>'calc' = 'sum'
                  then coalesce(sum(case when v_role = 'amount' then trunc(r.amount)
                                         when v_key is not null and jsonb_typeof(r.data->v_key) = 'number' then (r.data->>v_key)::numeric
                                         else 0 end), 0)
                  else count(*) end
        into v_val
        from ledger_records r
       where r.definition_id = d.id and r.tenant_id = v_tenant and r.deleted_at is null
         and (v_mode = 'wide' or r.assignee_id = v_me)
         and (jsonb_typeof(p->'stage_ids') is distinct from 'array' or jsonb_array_length(p->'stage_ids') = 0
              or (p->'stage_ids') ? r.stage_id::text)
         and (app.ledger_uuid(p->'month_field_id') is null
              or (v_mkey is not null and left(coalesce(r.data->>v_mkey, ''), 7) = v_month));
      v_summary := v_summary || jsonb_build_object(
        'label', coalesce(p->>'label', ''), 'value', trunc(v_val)::bigint,
        'unit', case when p->>'calc' = 'sum' then '円' else '件' end);
    end loop;
  end if;

  -- 自分のAI の案（扱える人にだけ）
  if v_mode = 'wide' then
    select jsonb_build_object('id', t.id, 'record_id', t.record_id, 'text', t.result->>'text') into v_advice
      from ledger_ai_tasks t
     where t.definition_id = d.id and t.tenant_id = v_tenant and t.kind = 'advice' and t.state = 'ready' and t.deleted_at is null
     order by t.created_at desc, t.id desc limit 1;
    if v_advice is not null then
      v_state := 'ready';
    elsif exists (select 1 from ledger_ai_tasks t
                   where t.definition_id = d.id and t.tenant_id = v_tenant and t.kind = 'advice' and t.state = 'pending'
                     and t.deleted_at is null and t.created_at > now() - interval '10 minutes') then
      v_state := 'pending';
    end if;
  end if;

  -- 見える台帳ごとの、見える件の数
  select coalesce(jsonb_object_agg(x.id::text, x.c), '{}'::jsonb) into v_counts
    from (select o.id,
                 (select count(*) from ledger_records r
                   where r.definition_id = o.id and r.tenant_id = v_tenant and r.deleted_at is null
                     and (m.mode = 'wide' or (m.mode = 'own' and r.assignee_id = v_me)
                          or (m.mode = 'shared' and exists (select 1 from ledger_record_guest_shares gs
                                                             where gs.record_id = r.id and gs.tenant_id = v_tenant
                                                               and gs.deleted_at is null and gs.guest_group_id = v_group))))::int as c
            from ledger_definitions o
            cross join lateral (select app.ledger_rec_mode(o.id) as mode) m
           where o.tenant_id = v_tenant and o.deleted_at is null and m.mode is not null) x;

  return jsonb_build_object('ok', true, 'rows', v_rows, 'meta', jsonb_build_object(
    'count', v_count, 'limit', v_max, 'truncated', v_total > v_count, 'amount_total', trunc(v_amount)::bigint,
    'can_add', v_mode = 'wide', 'wide', v_mode = 'wide', 'shared', v_mode = 'shared',
    'stuck_after_days', v_after, 'import_max', app.ledger_limit('record_import_max'),
    'summary', v_summary, 'advice', v_advice, 'advice_state', v_state, 'ledger_counts', v_counts));
end $$;
revoke all on function app.ledger_record_list(uuid) from public;
grant execute on function app.ledger_record_list(uuid) to kaname_app;

-- 1 件：{ ok, record } か { error: not_found }
create or replace function app.ledger_record_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_level text := app.ledger_rec_level(p_id);
begin
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(p_id, v_level));
end $$;
revoke all on function app.ledger_record_get(uuid) from public;
grant execute on function app.ledger_record_get(uuid) to kaname_app;

-- ---------------------------------------------------------------- ⑥ 書く
-- 足す：{ ok, record } か { error: not_found | forbidden | no_stages | bad_stage | bad_owner | bad_key | bad_value, field? }
--   台帳の行を for update で取ってから番号を振る（同時の 2 本でも重ならない・消した行の番号も使い回さない）
create or replace function app.ledger_record_create(p_ledger uuid, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  d ledger_definitions%rowtype;
  v_mode text;
  v_stage uuid; v_owner uuid; v_data jsonb; v_seq int; v_id uuid;
begin
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into d from ledger_definitions where id = p_ledger and tenant_id = v_tenant and deleted_at is null for update;
  v_mode := case when found then app.ledger_rec_mode(p_ledger) end;
  if v_mode is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_mode <> 'wide' then return jsonb_build_object('error', 'forbidden'); end if;
  select st.id into v_stage from ledger_stages st
   where st.definition_id = d.id and st.tenant_id = v_tenant and st.deleted_at is null
   order by st.order_no nulls last, st.created_at, st.id limit 1;
  if v_stage is null then return jsonb_build_object('error', 'no_stages'); end if;
  if p_input ? 'stage_id' and jsonb_typeof(p_input->'stage_id') <> 'null' then
    select st.id into v_stage from ledger_stages st
     where st.id = app.ledger_uuid(p_input->'stage_id') and st.definition_id = d.id and st.tenant_id = v_tenant and st.deleted_at is null;
    if not found then return jsonb_build_object('error', 'bad_stage', 'field', 'stage_id'); end if;
  end if;
  if p_input ? 'owner_id' and jsonb_typeof(p_input->'owner_id') <> 'null' then
    v_owner := app.ledger_uuid(p_input->'owner_id');
    if v_owner is null or not app.ledger_rec_member_ok(v_owner, false) then
      return jsonb_build_object('error', 'bad_owner', 'field', 'owner_id');
    end if;
  end if;
  v_data := app.ledger_rec_data(d.id, p_input->'data');
  if v_data ? 'error' then return v_data; end if;
  select coalesce(max(seq_no), 0) + 1 into v_seq from ledger_records where definition_id = d.id;
  insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, title, seq_no, assignee_id, amount, occurred_on, body, data,
                              created_by, updated_by)
    values (v_tenant, d.scope_id, d.id, v_stage, app.ledger_rec_title(p_input->>'title'), v_seq, v_owner,
            (p_input->>'amount')::numeric, (p_input->>'occurred_on')::date, coalesce(p_input->>'body', ''), v_data->'set', v_me, v_me)
    returning id into v_id;
  perform app.record_audit('ledger_records.create', 'ledger_records', v_id::text, 'C2', jsonb_build_object('ledger_id', d.id));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(v_id, 'wide'));
end $$;
revoke all on function app.ledger_record_create(uuid, jsonb) from public;
grant execute on function app.ledger_record_create(uuid, jsonb) to kaname_app;

-- 直す：上に stale を足した物。見える → 版 → 入力の順に確かめる。証跡は変えた欄の名前だけ（値は残さない）
create or replace function app.ledger_record_update(p_id uuid, p_version int, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  r ledger_records%rowtype;
  v_level text;
  v_owner uuid; v_data jsonb := jsonb_build_object('set', '{}'::jsonb, 'drop', '[]'::jsonb);
  v_new jsonb; v_fields jsonb; k text;
begin
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into r from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level = 'shared' then return jsonb_build_object('error', 'forbidden'); end if;
  if r.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  v_owner := r.assignee_id;
  if p_input ? 'owner_id' then
    if jsonb_typeof(p_input->'owner_id') = 'null' then
      v_owner := null;
    else
      v_owner := app.ledger_uuid(p_input->'owner_id');
      if v_owner is null or not app.ledger_rec_member_ok(v_owner, false) then
        return jsonb_build_object('error', 'bad_owner', 'field', 'owner_id');
      end if;
    end if;
  end if;
  if p_input ? 'data' then
    v_data := app.ledger_rec_data(r.definition_id, p_input->'data');
    if v_data ? 'error' then return v_data; end if;
  end if;
  v_new := coalesce(case when jsonb_typeof(r.data) = 'object' then r.data end, '{}'::jsonb);
  for k in select jsonb_array_elements_text(v_data->'drop') loop v_new := v_new - k; end loop;
  v_new := v_new || (v_data->'set');
  select coalesce(jsonb_agg(x.k order by x.k), '[]'::jsonb) into v_fields
    from unnest(array['title', 'owner_id', 'amount', 'occurred_on', 'body', 'data']) as x(k) where p_input ? x.k;
  update ledger_records
     set title = case when p_input ? 'title' then app.ledger_rec_title(p_input->>'title') else title end,
         assignee_id = v_owner,
         amount = case when p_input ? 'amount' then (p_input->>'amount')::numeric else amount end,
         occurred_on = case when p_input ? 'occurred_on' then (p_input->>'occurred_on')::date else occurred_on end,
         body = case when p_input ? 'body' then coalesce(p_input->>'body', '') else body end,
         data = v_new, version = version + 1, updated_by = v_me, updated_at = now()
   where id = r.id;
  if v_owner is distinct from r.assignee_id then perform app.ledger_rec_advice_stale(r.id); end if;
  perform app.record_audit('ledger_records.update', 'ledger_records', r.id::text, 'C2', jsonb_build_object('fields', v_fields));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(r.id, v_level));
end $$;
revoke all on function app.ledger_record_update(uuid, int, jsonb) from public;
grant execute on function app.ledger_record_update(uuid, int, jsonb) to kaname_app;

-- 動かす：{ ok, record, dispatched } か { error: not_found | forbidden | stale | same_stage | bad_stage | bad_dispatch, field? }
--   段階・段階に入った時刻・版と、渡した日付・金額を書き、dispatch_ids の配るものごとにチケットを作って子チケットに付ける。全部 1 つの取引
create or replace function app.ledger_record_move(p_id uuid, p_version int, p_stage uuid, p_input jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  r ledger_records%rowtype;
  st ledger_stages%rowtype;
  v_level text;
  v_ids jsonb := case when jsonb_typeof(p_input->'dispatch_ids') = 'array' then p_input->'dispatch_ids' else '[]'::jsonb end;
  v_items jsonb; e record; v_item jsonb; v_ticket jsonb;
  v_made jsonb := '[]'::jsonb; v_made_ids jsonb := '[]'::jsonb; v_n int := 0;
begin
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into r from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level = 'shared' then return jsonb_build_object('error', 'forbidden'); end if;
  if r.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  select * into st from ledger_stages
   where id = p_stage and definition_id = r.definition_id and tenant_id = v_tenant and deleted_at is null;
  if not found then return jsonb_build_object('error', 'bad_stage', 'field', 'stage_id'); end if;
  if r.stage_id is not distinct from st.id then return jsonb_build_object('error', 'same_stage'); end if;
  v_items := case when jsonb_typeof(st.rules->'dispatch') = 'array' then st.rules->'dispatch' else '[]'::jsonb end;
  for e in select value from jsonb_array_elements(v_ids) loop
    -- 動かす先の段階に無い id・担当がもう居ない配るものは配れない
    if not exists (select 1 from jsonb_array_elements(v_items) i
                    where i->>'id' = (e.value #>> '{}') and app.ticket_member_ok(v_tenant, app.ledger_uuid(i->'assignee_id'))) then
      return jsonb_build_object('error', 'bad_dispatch', 'field', 'dispatch_ids');
    end if;
  end loop;
  update ledger_records
     set stage_id = st.id, stage_entered_at = now(), version = version + 1,
         occurred_on = case when p_input ? 'occurred_on' then (p_input->>'occurred_on')::date else occurred_on end,
         amount = case when p_input ? 'amount' then (p_input->>'amount')::numeric else amount end,
         updated_by = v_me, updated_at = now()
   where id = r.id;
  -- 渡した順に配る（同じ id を 2 回渡しても 1 回だけ）
  for e in select x.value, x.n from jsonb_array_elements(v_ids) with ordinality as x(value, n)
            where not exists (select 1 from jsonb_array_elements(v_ids) with ordinality as y(value, n)
                               where y.value = x.value and y.n < x.n)
            order by x.n loop
    select i into v_item from jsonb_array_elements(v_items) i where i->>'id' = (e.value #>> '{}') limit 1;
    v_ticket := app.ledger_ticket_make(r.scope_id, v_item->>'title', v_item->>'note', app.ledger_uuid(v_item->'assignee_id'));
    v_n := v_n + 1;
    insert into ledger_record_tickets (tenant_id, record_id, ticket_id, kind, created_at, created_by, updated_by)
      values (v_tenant, r.id, (v_ticket->>'id')::uuid, 'child', now() + (v_n * interval '1 microsecond'), v_me, v_me);
    v_made := v_made || v_ticket;
    v_made_ids := v_made_ids || to_jsonb(v_ticket->>'id');
  end loop;
  perform app.ledger_rec_advice_stale(r.id);
  perform app.record_audit('ledger_records.stage', 'ledger_records', r.id::text, 'C2',
    jsonb_build_object('from', r.stage_id, 'to', st.id, 'dispatched', v_made_ids));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(r.id, v_level), 'dispatched', v_made);
end $$;
revoke all on function app.ledger_record_move(uuid, int, uuid, jsonb) from public;
grant execute on function app.ledger_record_move(uuid, int, uuid, jsonb) to kaname_app;

-- 消す（論理削除）：{ ok, id } か { error: not_found | forbidden }
create or replace function app.ledger_record_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_level text;
begin
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  perform 1 from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level <> 'wide' then return jsonb_build_object('error', 'forbidden'); end if;
  update ledger_records set deleted_at = now(), updated_by = v_me, updated_at = now() where id = p_id;
  perform app.ledger_rec_advice_stale(p_id);
  perform app.record_audit('ledger_records.delete', 'ledger_records', p_id::text, 'C2', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'id', p_id);
end $$;
revoke all on function app.ledger_record_delete(uuid) from public;
grant execute on function app.ledger_record_delete(uuid) to kaname_app;

insert into app.schema_migrations (name) values ('20261228201900_ledger_records_ops') on conflict do nothing;
