-- 20261228100000 台帳の形（K-2018・画面 /settings/ledgers・行為 A44・D-038・D-039・D-200.8）
--   ① 数と種類を表の行で決める：項目の種類 ledger_field_types・役の印 ledger_field_roles・上限 ledger_limits（全体の既定と会社の行）
--   ② 足した項目を過去の分まで埋める頼み ledger_field_fills
--   ③ 段階に色と「終わりの段階」・項目に選び肢と役の印・台帳に要約・見え方の行に並び を足す
--   ④ 同じ scope の同じ名前の台帳を 1 つにする（重なっていた 2 つ目から「（2）」を付けてから一意の索引）
--   ⑤ 口の関数：app.ledger_def_board・ledger_def_create・ledger_def_save・ledger_def_ask・ledger_fill_mine・ledger_fill_report と値の形 app.ledger_value_ok
--   ⑥ 自分のAI の道具 app.agent_ledger_set を、表の行に書く形に替える（引数と答えの形は 0049 のまま）。前から在る台帳は app.ledger_def_adopt_json で 1 回写す
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。やり直しても同じ結果になる書き方（if not exists・on conflict・create or replace）
--   行の守り（RLS）の決まりは packages/db/policies/20261228100000_ledger_def_shape.sql（生成物）

-- ---------------------------------------------------------------- ① 種類・役・上限
create table if not exists ledger_field_types (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null,
  has_options boolean not null default false,
  position int not null
);
insert into ledger_field_types (key, label, has_options, position) values
  ('text', '文字', false, 10), ('money', '金額（円）', false, 20), ('percent', '割合（%）', false, 30),
  ('select', '選択', true, 40), ('member', 'メンバー', false, 50), ('date', '日付', false, 60), ('link', 'リンク', false, 70)
on conflict do nothing;

create table if not exists ledger_field_roles (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null,
  type_key text not null references ledger_field_types(key),
  position int not null
);
insert into ledger_field_roles (key, label, type_key, position) values
  ('title', '名前', 'text', 10), ('sub', '名前の下の字', 'text', 20), ('amount', '金額', 'money', 30), ('owner', '担当', 'member', 40)
on conflict do nothing;

create table if not exists ledger_limits (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id),
  key text not null,
  value int not null check (value > 0)
);
create unique index if not exists ledger_limits_default_uq on ledger_limits (key) where tenant_id is null;
create unique index if not exists ledger_limits_tenant_uq on ledger_limits (tenant_id, key) where tenant_id is not null;
insert into ledger_limits (tenant_id, key, value)
  select null, v.key, v.value
    from (values ('ledgers', 50), ('stages', 20), ('fields', 50), ('options', 30), ('name_chars', 40), ('option_chars', 40), ('summary_parts', 4)) as v(key, value)
   where not exists (select 1 from ledger_limits l where l.tenant_id is null and l.key = v.key);

-- ---------------------------------------------------------------- ② 埋める頼み
create table if not exists ledger_field_fills (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  definition_id uuid not null references ledger_definitions(id),
  field_id uuid not null references ledger_fields(id),
  member_id uuid not null references members(id),
  status_id text not null default 'waiting' check (status_id in ('waiting', 'done')),
  total int not null,
  filled int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  deleted_at timestamptz
);
create index if not exists ledger_field_fills_member_idx on ledger_field_fills (tenant_id, member_id, status_id);
create index if not exists ledger_field_fills_definition_idx on ledger_field_fills (definition_id);
drop trigger if exists ledger_field_fills_updated_at on ledger_field_fills;
create trigger ledger_field_fills_updated_at before update on ledger_field_fills for each row execute function app.set_updated_at();

-- 種類と役の表は関数だけが読む。上限と頼みは同じ会社の行を読むだけ（書くのは関数だけ）
alter table ledger_field_types enable row level security;
alter table ledger_field_types force row level security;
alter table ledger_field_roles enable row level security;
alter table ledger_field_roles force row level security;
alter table ledger_limits enable row level security;
alter table ledger_limits force row level security;
alter table ledger_field_fills enable row level security;
alter table ledger_field_fills force row level security;
revoke all on ledger_field_types, ledger_field_roles from public, kaname_app;
revoke all on ledger_limits, ledger_field_fills from public, kaname_app;
grant select on ledger_limits, ledger_field_fills to kaname_app;

-- ---------------------------------------------------------------- ③ 今ある表に足す列
alter table ledger_stages add column if not exists color_key text not null default 'gray' references app.color_keys(key);
alter table ledger_stages add column if not exists is_done boolean not null default false;
alter table ledger_fields add column if not exists options jsonb;
alter table ledger_fields add column if not exists role_id text references ledger_field_roles(key);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ledger_fields_data_type_fk') then
    alter table ledger_fields add constraint ledger_fields_data_type_fk
      foreign key (data_type_id) references ledger_field_types(key) not valid;
  end if;
end $$;
alter table ledger_definitions add column if not exists summary jsonb not null default '[]'::jsonb;
alter table ledger_views add column if not exists order_no int;

-- ---------------------------------------------------------------- ④ 同じ scope の同じ名前を 1 つに
update ledger_definitions set name = '名前のない台帳'
 where deleted_at is null and (name is null or btrim(name, E' \t\r\n　') = '');
do $$
declare r record; v_n int; v_name text;
begin
  for r in
    select d.id, d.tenant_id, d.scope_id, d.name
      from (select x.id, x.tenant_id, x.scope_id, x.name,
                   row_number() over (partition by x.tenant_id, x.scope_id, x.name order by x.created_at, x.id) as rn
              from ledger_definitions x where x.deleted_at is null) d
     where d.rn > 1
     order by d.tenant_id, d.scope_id, d.name, d.rn
  loop
    v_n := 2;
    loop
      v_name := r.name || '（' || v_n || '）';
      exit when not exists (select 1 from ledger_definitions o
                             where o.tenant_id = r.tenant_id and o.scope_id = r.scope_id and o.name = v_name and o.deleted_at is null);
      v_n := v_n + 1;
    end loop;
    update ledger_definitions set name = v_name where id = r.id;
    raise notice '台帳の名前の重なりを直した（%）', r.id;
  end loop;
end $$;
create unique index if not exists ledger_definitions_scope_name_uq
  on ledger_definitions (tenant_id, scope_id, name) where deleted_at is null;

-- ---------------------------------------------------------------- ⑤ 助けの関数
-- 上限：会社の行 → 全体の既定の順
create or replace function app.ledger_limit(p_key text) returns int
language sql stable security definer set search_path = public, app as $$
  select coalesce(
    (select l.value from ledger_limits l where l.key = p_key and l.tenant_id = app.tenant_id()),
    (select l.value from ledger_limits l where l.key = p_key and l.tenant_id is null))
$$;
revoke all on function app.ledger_limit(text) from public;

-- 名前の形：前後の空白（全角・タブも）を落として NFC にそろえる
create or replace function app.ledger_clean(p text) returns text
language sql immutable set search_path = public, app as $$
  select normalize(btrim(coalesce(p, ''), E' \t\r\n　'), NFC)
$$;
revoke all on function app.ledger_clean(text) from public;

-- json の字 → uuid（形が違えば null）
create or replace function app.ledger_uuid(p jsonb) returns uuid
language sql immutable set search_path = public, app as $$
  select case when jsonb_typeof(p) = 'string'
               and (p #>> '{}') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then (p #>> '{}')::uuid end
$$;
revoke all on function app.ledger_uuid(jsonb) from public;

-- 値の形（K-2019 の 1 件の口も同じ関数を使う）。表に後から足した種類は 2000 字までの字
create or replace function app.ledger_value_ok(p_type text, p_options jsonb, p_value jsonb) returns boolean
language plpgsql stable security definer set search_path = public, app as $$
declare v_kind text := jsonb_typeof(p_value); v_text text := p_value #>> '{}'; v_num numeric;
begin
  if p_value is null or v_kind is null or v_kind = 'null' then return false; end if;
  if p_type = 'money' or p_type = 'percent' then
    if v_kind <> 'number' then return false; end if;
    v_num := v_text::numeric;
    if p_type = 'money' then return v_num = trunc(v_num) and abs(v_num) < 1e15; end if;
    return v_num >= 0 and v_num <= 100;
  end if;
  if v_kind <> 'string' then return false; end if;
  if p_type = 'select' then
    return jsonb_typeof(p_options) = 'array' and p_options ? v_text;
  elsif p_type = 'member' then
    return app.ledger_uuid(p_value) is not null
       and exists (select 1 from members m
                    where m.id = app.ledger_uuid(p_value) and m.tenant_id = app.tenant_id() and m.deleted_at is null);
  elsif p_type = 'date' then
    if v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
    begin
      return to_char(v_text::date, 'YYYY-MM-DD') = v_text;
    exception when datetime_field_overflow or invalid_datetime_format then
      return false;
    end;
  elsif p_type = 'link' then
    return v_text ~ '^https?://' and char_length(v_text) <= 2000;
  end if;
  return char_length(v_text) between 1 and 2000;
end $$;
revoke all on function app.ledger_value_ok(text, jsonb, jsonb) from public;
grant execute on function app.ledger_value_ok(text, jsonb, jsonb) to kaname_app;

-- 頼みの 1 行の形（鍵ちょうど 6）
create or replace function app.ledger_fill_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object('id', f.id, 'ledger_id', f.definition_id, 'field_id', f.field_id,
                            'status', f.status_id, 'total', f.total, 'filled', f.filled)
    from ledger_field_fills f where f.id = p_id
$$;
revoke all on function app.ledger_fill_json(uuid) from public;

-- 台帳の 1 つの形（鍵ちょうど 12）。会社の境と「見える」は呼ぶ側が確かめる
create or replace function app.ledger_def_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'version', d.version,
    'group', case when s.parent_id is null then null
                  else jsonb_build_object('id', s.id, 'name', s.name, 'color', coalesce(s.color, 'gray')) end,
    'count', (select count(*) from ledger_records r
               where r.definition_id = d.id and r.tenant_id = d.tenant_id and r.deleted_at is null)::int,
    'can_edit', coalesce(has_permission(app.user_id(), 'ledger_definitions', d.scope_id, 'edit'), false),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.label, 'color_key', x.color_key, 'done', x.is_done, 'position', x.n) order by x.n)
        from (select st.id, st.label, st.color_key, st.is_done,
                     (row_number() over (order by st.order_no nulls last, st.created_at, st.id))::int as n
                from ledger_stages st
               where st.definition_id = d.id and st.tenant_id = d.tenant_id and st.deleted_at is null) x), '[]'::jsonb),
    'fields', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'key', x.key, 'name', x.label, 'type', x.type, 'required', x.required,
                                          'options', x.options, 'role', x.role_id, 'position', x.n) order by x.n)
        from (select f.id, f.key, f.label, coalesce(f.data_type_id, 'text') as type, coalesce(f.required, false) as required,
                     case when jsonb_typeof(f.options) = 'array' then f.options end as options, f.role_id,
                     (row_number() over (order by f.order_no nulls last, f.created_at, f.id))::int as n
                from ledger_fields f
               where f.definition_id = d.id and f.tenant_id = d.tenant_id and f.deleted_at is null) x), '[]'::jsonb),
    'layouts', coalesce((
      select jsonb_agg(v.kind_id order by v.order_no nulls last, v.created_at, v.id)
        from ledger_views v
       where v.definition_id = d.id and v.tenant_id = d.tenant_id and v.deleted_at is null and v.kind_id in ('board', 'list')),
      '["board", "list"]'::jsonb),
    'list_columns', coalesce((
      select v.columns from ledger_views v
       where v.definition_id = d.id and v.tenant_id = d.tenant_id and v.deleted_at is null and v.kind_id = 'list'
         and jsonb_typeof(v.columns) = 'array'
       order by v.order_no nulls last, v.created_at, v.id limit 1), '[]'::jsonb),
    'summary', case when jsonb_typeof(d.summary) = 'array' then d.summary else '[]'::jsonb end,
    'fills', coalesce((
      select jsonb_agg(app.ledger_fill_json(f.id) order by f.created_at, f.id)
        from ledger_field_fills f
       where f.definition_id = d.id and f.tenant_id = d.tenant_id and f.status_id = 'waiting' and f.deleted_at is null), '[]'::jsonb))
    from ledger_definitions d join scopes s on s.id = d.scope_id
   where d.id = p_id
$$;
revoke all on function app.ledger_def_json(uuid) from public;

-- 渡された形（stages・fields・layouts・list_columns・summary）を確かめる。通れば null・外れは { error, field } か { error: limit, limit, max }
--   p_def が null＝足す（今の行は無い）。順は 行の id と形 → 上限
create or replace function app.ledger_def_check(p_def uuid, p_patch jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  v_tenant uuid := app.tenant_id();
  v_stages jsonb := coalesce(p_patch->'stages', '[]'::jsonb);
  v_fields jsonb := coalesce(p_patch->'fields', '[]'::jsonb);
  v_name_max int := app.ledger_limit('name_chars');
  v_opt_chars int := app.ledger_limit('option_chars');
  v_max int;
  e jsonb; o jsonb; v_name text; v_id uuid; v_type text; v_has boolean; v_role text;
  v_names text[] := '{}'; v_stage_ids uuid[] := '{}'; v_field_ids uuid[] := '{}'; v_roles text[] := '{}'; v_opts text[];
  v_money uuid[] := '{}'; v_date uuid[] := '{}';
  v_opt_n int := 0; v_layouts jsonb; v_cols jsonb; v_sum jsonb; v_seen uuid[];
  cur ledger_fields%rowtype;
begin
  -- 段階
  if jsonb_typeof(v_stages) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'stages'); end if;
  for e in select x from jsonb_array_elements(v_stages) x loop
    if jsonb_typeof(e) <> 'object' then return jsonb_build_object('error', 'invalid', 'field', 'stages'); end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'name', 'color_key', 'done'))
       or jsonb_typeof(e->'name') is distinct from 'string'
       or jsonb_typeof(e->'color_key') is distinct from 'string'
       or (e ? 'done' and jsonb_typeof(e->'done') <> 'boolean') then
      return jsonb_build_object('error', 'invalid', 'field', 'stages');
    end if;
    v_name := app.ledger_clean(e->>'name');
    if char_length(v_name) not between 1 and v_name_max or v_name = any (v_names)
       or not exists (select 1 from app.color_keys c where c.key = e->>'color_key') then
      return jsonb_build_object('error', 'invalid', 'field', 'stages');
    end if;
    v_names := v_names || v_name;
    if e ? 'id' then
      v_id := app.ledger_uuid(e->'id');
      if v_id is null or v_id = any (v_stage_ids) or p_def is null
         or not exists (select 1 from ledger_stages st
                         where st.id = v_id and st.definition_id = p_def and st.tenant_id = v_tenant and st.deleted_at is null) then
        return jsonb_build_object('error', 'invalid', 'field', 'stages');
      end if;
      v_stage_ids := v_stage_ids || v_id;
    end if;
  end loop;

  -- 項目
  if jsonb_typeof(v_fields) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'fields'); end if;
  v_names := '{}';
  for e in select x from jsonb_array_elements(v_fields) x loop
    if jsonb_typeof(e) <> 'object' then return jsonb_build_object('error', 'invalid', 'field', 'fields'); end if;
    if exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'name', 'type', 'required', 'options', 'role'))
       or jsonb_typeof(e->'name') is distinct from 'string'
       or jsonb_typeof(e->'type') is distinct from 'string'
       or (e ? 'required' and jsonb_typeof(e->'required') <> 'boolean') then
      return jsonb_build_object('error', 'invalid', 'field', 'fields');
    end if;
    v_name := app.ledger_clean(e->>'name');
    if char_length(v_name) not between 1 and v_name_max or v_name = any (v_names) then
      return jsonb_build_object('error', 'invalid', 'field', 'fields');
    end if;
    v_names := v_names || v_name;
    v_type := e->>'type';
    select t.has_options into v_has from ledger_field_types t where t.key = v_type;
    if e ? 'id' then
      v_id := app.ledger_uuid(e->'id');
      if v_id is null or v_id = any (v_field_ids) or p_def is null then
        return jsonb_build_object('error', 'invalid', 'field', 'fields');
      end if;
      select * into cur from ledger_fields f
       where f.id = v_id and f.definition_id = p_def and f.tenant_id = v_tenant and f.deleted_at is null;
      -- 今ある項目の種類は変えられない
      if cur.id is null or coalesce(cur.data_type_id, 'text') <> v_type then
        return jsonb_build_object('error', 'invalid', 'field', 'fields');
      end if;
      v_field_ids := v_field_ids || v_id;
      if v_type = 'money' then v_money := v_money || v_id; end if;
      if v_type = 'date' then v_date := v_date || v_id; end if;
    elsif v_has is null then
      -- 新しい項目は、種類の表に在る種類だけ
      return jsonb_build_object('error', 'invalid', 'field', 'fields');
    end if;
    v_has := coalesce(v_has, false);
    if e ? 'options' and jsonb_typeof(e->'options') <> 'null' then
      if not v_has or jsonb_typeof(e->'options') <> 'array' then
        return jsonb_build_object('error', 'invalid', 'field', 'fields');
      end if;
      if jsonb_array_length(e->'options') = 0 then return jsonb_build_object('error', 'invalid', 'field', 'fields'); end if;
      v_opts := '{}';
      for o in select x from jsonb_array_elements(e->'options') x loop
        if jsonb_typeof(o) <> 'string' then return jsonb_build_object('error', 'invalid', 'field', 'fields'); end if;
        v_name := app.ledger_clean(o #>> '{}');
        if char_length(v_name) not between 1 and v_opt_chars or v_name = any (v_opts) then
          return jsonb_build_object('error', 'invalid', 'field', 'fields');
        end if;
        v_opts := v_opts || v_name;
      end loop;
      v_opt_n := greatest(v_opt_n, jsonb_array_length(e->'options'));
    elsif v_has then
      return jsonb_build_object('error', 'invalid', 'field', 'fields');
    end if;
    if e ? 'role' and jsonb_typeof(e->'role') <> 'null' then
      v_role := e->>'role';
      if jsonb_typeof(e->'role') <> 'string' or v_role = any (v_roles)
         or not exists (select 1 from ledger_field_roles r where r.key = v_role and r.type_key = v_type) then
        return jsonb_build_object('error', 'invalid', 'field', 'fields');
      end if;
      v_roles := v_roles || v_role;
    end if;
  end loop;

  -- 見え方（渡さなければ今のまま）
  if p_patch ? 'layouts' then
    v_layouts := p_patch->'layouts';
    if jsonb_typeof(v_layouts) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'layouts'); end if;
    if jsonb_array_length(v_layouts) not between 1 and 2
       or exists (select 1 from jsonb_array_elements(v_layouts) x where jsonb_typeof(x) <> 'string' or (x #>> '{}') not in ('board', 'list'))
       or (select count(distinct x #>> '{}') from jsonb_array_elements(v_layouts) x) <> jsonb_array_length(v_layouts) then
      return jsonb_build_object('error', 'invalid', 'field', 'layouts');
    end if;
  elsif p_def is not null then
    v_layouts := app.ledger_def_json(p_def)->'layouts';
  else
    v_layouts := '["board", "list"]'::jsonb;
  end if;

  -- リストの列（この台帳に残る項目の id だけ・同じ id は 1 つ・list が無ければ空だけ）
  if p_patch ? 'list_columns' then
    v_cols := p_patch->'list_columns';
    if jsonb_typeof(v_cols) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'list_columns'); end if;
    v_seen := '{}';
    for e in select x from jsonb_array_elements(v_cols) x loop
      v_id := app.ledger_uuid(e);
      if v_id is null or v_id = any (v_seen) or not (v_id = any (v_field_ids)) then
        return jsonb_build_object('error', 'invalid', 'field', 'list_columns');
      end if;
      v_seen := v_seen || v_id;
    end loop;
    if jsonb_array_length(v_cols) > 0 and not (v_layouts ? 'list') then
      return jsonb_build_object('error', 'invalid', 'field', 'list_columns');
    end if;
  end if;

  -- 要約
  if p_patch ? 'summary' then
    v_sum := p_patch->'summary';
    if jsonb_typeof(v_sum) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'summary'); end if;
    for e in select x from jsonb_array_elements(v_sum) x loop
      if jsonb_typeof(e) <> 'object' then return jsonb_build_object('error', 'invalid', 'field', 'summary'); end if;
      if exists (select 1 from jsonb_object_keys(e) k where k not in ('label', 'calc', 'field_id', 'stage_ids', 'month_field_id'))
         or jsonb_typeof(e->'label') is distinct from 'string'
         or char_length(app.ledger_clean(e->>'label')) not between 1 and v_name_max
         or jsonb_typeof(e->'calc') is distinct from 'string' or (e->>'calc') not in ('count', 'sum')
         or (e ? 'stage_ids' and jsonb_typeof(e->'stage_ids') <> 'array') then
        return jsonb_build_object('error', 'invalid', 'field', 'summary');
      end if;
      v_id := app.ledger_uuid(e->'field_id');
      if (e->>'calc' = 'sum' and (v_id is null or not (v_id = any (v_money))))
         or (e->>'calc' = 'count' and coalesce(jsonb_typeof(e->'field_id'), 'null') <> 'null') then
        return jsonb_build_object('error', 'invalid', 'field', 'summary');
      end if;
      if coalesce(jsonb_typeof(e->'month_field_id'), 'null') <> 'null' then
        v_id := app.ledger_uuid(e->'month_field_id');
        if v_id is null or not (v_id = any (v_date)) then
          return jsonb_build_object('error', 'invalid', 'field', 'summary');
        end if;
      end if;
      v_seen := '{}';
      for o in select x from jsonb_array_elements(coalesce(e->'stage_ids', '[]'::jsonb)) x loop
        v_id := app.ledger_uuid(o);
        if v_id is null or v_id = any (v_seen) or not (v_id = any (v_stage_ids)) then
          return jsonb_build_object('error', 'invalid', 'field', 'summary');
        end if;
        v_seen := v_seen || v_id;
      end loop;
    end loop;
  end if;

  -- 上限（会社の行 → 全体の既定）
  v_max := app.ledger_limit('stages');
  if jsonb_array_length(v_stages) > v_max then return jsonb_build_object('error', 'limit', 'limit', 'stages', 'max', v_max); end if;
  v_max := app.ledger_limit('fields');
  if jsonb_array_length(v_fields) > v_max then return jsonb_build_object('error', 'limit', 'limit', 'fields', 'max', v_max); end if;
  v_max := app.ledger_limit('options');
  if v_opt_n > v_max then return jsonb_build_object('error', 'limit', 'limit', 'options', 'max', v_max); end if;
  v_max := app.ledger_limit('summary_parts');
  if v_sum is not null and jsonb_array_length(v_sum) > v_max then
    return jsonb_build_object('error', 'limit', 'limit', 'summary_parts', 'max', v_max);
  end if;
  return null;
end $$;
revoke all on function app.ledger_def_check(uuid, jsonb) from public;

-- 確かめた形を表に書く（段階・項目・見え方・要約・1 件の stage_id と data・頼み）。台帳の行そのもの（名前・版）は呼ぶ側が書く。
--   p_fill が true で、書いた後の 1 件が 1 つ以上なら、足した項目ごとに頼みを 1 行。答えは足した・直した・消した数
create or replace function app.ledger_def_apply(p_def uuid, p_tenant uuid, p_me uuid, p_patch jsonb, p_fill boolean) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_stages jsonb := coalesce(p_patch->'stages', '[]'::jsonb);
  v_fields jsonb := coalesce(p_patch->'fields', '[]'::jsonb);
  v_scope uuid;
  v_keep_s uuid[]; v_keep_f uuid[]; v_gone_s uuid[]; v_gone_f uuid[]; v_gone_keys text[]; v_new_f uuid[];
  v_now jsonb; v_layouts jsonb; v_cols jsonb; v_sum jsonb; v_count int;
  v_s_add int := 0; v_s_upd int := 0; v_f_add int := 0; v_f_upd int := 0;
begin
  select d.scope_id into v_scope from ledger_definitions d where d.id = p_def and d.tenant_id = p_tenant;
  if v_scope is null then raise exception '台帳が無い' using errcode = 'no_data_found'; end if;
  v_now := app.ledger_def_json(p_def);

  -- 段階：渡さなかった行は消す（在った 1 件は未設定に）→ 残す行を直す → 足す
  select coalesce(array_agg((x->>'id')::uuid), '{}'::uuid[]) into v_keep_s from jsonb_array_elements(v_stages) x where x ? 'id';
  select coalesce(array_agg(st.id), '{}'::uuid[]) into v_gone_s from ledger_stages st
   where st.definition_id = p_def and st.tenant_id = p_tenant and st.deleted_at is null and not (st.id = any (v_keep_s));
  if cardinality(v_gone_s) > 0 then
    update ledger_records r set stage_id = null, updated_by = p_me
     where r.definition_id = p_def and r.tenant_id = p_tenant and r.stage_id = any (v_gone_s);
    update ledger_stages st set deleted_at = now(), updated_by = p_me
     where st.id = any (v_gone_s) and st.tenant_id = p_tenant;
  end if;
  update ledger_stages st
     set label = app.ledger_clean(o.e->>'name'), color_key = o.e->>'color_key',
         is_done = coalesce((o.e->>'done')::boolean, false), order_no = o.n::int, updated_by = p_me
    from jsonb_array_elements(v_stages) with ordinality as o(e, n)
   where o.e ? 'id' and st.id = (o.e->>'id')::uuid and st.definition_id = p_def and st.tenant_id = p_tenant;
  get diagnostics v_s_upd = row_count;
  insert into ledger_stages (tenant_id, definition_id, key, label, color_key, is_done, order_no, created_by, updated_by)
    select p_tenant, p_def, 's_' || substr(md5(gen_random_uuid()::text), 1, 8), app.ledger_clean(o.e->>'name'), o.e->>'color_key',
           coalesce((o.e->>'done')::boolean, false), o.n::int, p_me, p_me
      from jsonb_array_elements(v_stages) with ordinality as o(e, n)
     where not (o.e ? 'id');
  get diagnostics v_s_add = row_count;

  -- 項目：渡さなかった行は消す（値は 1 件の data から外す・その項目の頼みは消える）→ 残す行を直す → 足す
  select coalesce(array_agg((x->>'id')::uuid), '{}'::uuid[]) into v_keep_f from jsonb_array_elements(v_fields) x where x ? 'id';
  select coalesce(array_agg(f.id), '{}'::uuid[]), coalesce(array_agg(f.key), '{}'::text[]) into v_gone_f, v_gone_keys
    from ledger_fields f
   where f.definition_id = p_def and f.tenant_id = p_tenant and f.deleted_at is null and not (f.id = any (v_keep_f));
  if cardinality(v_gone_f) > 0 then
    update ledger_records r set data = r.data - v_gone_keys, updated_by = p_me
     where r.definition_id = p_def and r.tenant_id = p_tenant and r.data ?| v_gone_keys;
    update ledger_fields f set deleted_at = now(), updated_by = p_me where f.id = any (v_gone_f) and f.tenant_id = p_tenant;
    update ledger_field_fills ff set deleted_at = now()
     where ff.definition_id = p_def and ff.tenant_id = p_tenant and ff.field_id = any (v_gone_f) and ff.deleted_at is null;
  end if;
  update ledger_fields f
     set label = app.ledger_clean(o.e->>'name'), required = coalesce((o.e->>'required')::boolean, false),
         options = case when jsonb_typeof(o.e->'options') = 'array'
                        then (select jsonb_agg(app.ledger_clean(x.v #>> '{}') order by x.i)
                                from jsonb_array_elements(o.e->'options') with ordinality as x(v, i)) end,
         role_id = case when jsonb_typeof(o.e->'role') = 'string' then o.e->>'role' end,
         order_no = o.n::int, updated_by = p_me
    from jsonb_array_elements(v_fields) with ordinality as o(e, n)
   where o.e ? 'id' and f.id = (o.e->>'id')::uuid and f.definition_id = p_def and f.tenant_id = p_tenant;
  get diagnostics v_f_upd = row_count;
  with added as (
    insert into ledger_fields (tenant_id, definition_id, key, label, data_type_id, required, options, role_id, order_no, created_by, updated_by)
      select p_tenant, p_def, 'f_' || substr(md5(gen_random_uuid()::text), 1, 8), app.ledger_clean(o.e->>'name'), o.e->>'type',
             coalesce((o.e->>'required')::boolean, false),
             case when jsonb_typeof(o.e->'options') = 'array'
                  then (select jsonb_agg(app.ledger_clean(x.v #>> '{}') order by x.i)
                          from jsonb_array_elements(o.e->'options') with ordinality as x(v, i)) end,
             case when jsonb_typeof(o.e->'role') = 'string' then o.e->>'role' end,
             o.n::int, p_me, p_me
        from jsonb_array_elements(v_fields) with ordinality as o(e, n)
       where not (o.e ? 'id')
    returning id)
  select coalesce(array_agg(a.id), '{}'::uuid[]) into v_new_f from added a;
  v_f_add := cardinality(v_new_f);

  -- 見え方とリストの列：渡した形か今の形から、消した項目を外して決める。変わった時だけ行を置き直す
  v_layouts := coalesce(p_patch->'layouts', v_now->'layouts');
  select coalesce(jsonb_agg(x.v order by x.i), '[]'::jsonb) into v_cols
    from jsonb_array_elements(coalesce(p_patch->'list_columns', v_now->'list_columns')) with ordinality as x(v, i)
   where v_layouts ? 'list' and not coalesce(app.ledger_uuid(x.v) = any (v_gone_f), false);
  if v_layouts <> v_now->'layouts' or v_cols <> v_now->'list_columns'
     or (p_patch ? 'layouts' and not exists (select 1 from ledger_views v
                                               where v.definition_id = p_def and v.tenant_id = p_tenant and v.deleted_at is null
                                                 and v.kind_id in ('board', 'list'))) then
    update ledger_views v set deleted_at = now(), updated_by = p_me
     where v.definition_id = p_def and v.tenant_id = p_tenant and v.deleted_at is null and v.kind_id in ('board', 'list');
    insert into ledger_views (tenant_id, scope_id, definition_id, kind_id, columns, order_no, created_by, updated_by)
      select p_tenant, v_scope, p_def, x.v #>> '{}', case when x.v #>> '{}' = 'list' then v_cols end, x.i::int, p_me, p_me
        from jsonb_array_elements(v_layouts) with ordinality as x(v, i);
  end if;

  -- 要約：渡した形（鍵 5 つにそろえる）か今の形から、消した項目を使う物を外し、消した段階を stage_ids から外す（空になった物は外す）
  select coalesce(jsonb_agg(q.part order by q.i), '[]'::jsonb) into v_sum
    from (
      select x.i,
             jsonb_build_object(
               'label', app.ledger_clean(x.v->>'label'), 'calc', x.v->>'calc',
               'field_id', case when jsonb_typeof(x.v->'field_id') = 'string' then x.v->'field_id' else 'null'::jsonb end,
               'stage_ids', coalesce((select jsonb_agg(sid.v order by sid.i)
                                        from jsonb_array_elements(coalesce(x.v->'stage_ids', '[]'::jsonb)) with ordinality as sid(v, i)
                                       where not coalesce(app.ledger_uuid(sid.v) = any (v_gone_s), false)), '[]'::jsonb),
               'month_field_id', case when jsonb_typeof(x.v->'month_field_id') = 'string' then x.v->'month_field_id' else 'null'::jsonb end) as part,
             jsonb_array_length(coalesce(x.v->'stage_ids', '[]'::jsonb)) as had
        from jsonb_array_elements(coalesce(p_patch->'summary', v_now->'summary')) with ordinality as x(v, i)
       where not coalesce(app.ledger_uuid(x.v->'field_id') = any (v_gone_f), false)
         and not coalesce(app.ledger_uuid(x.v->'month_field_id') = any (v_gone_f), false)) q
   where not (q.had > 0 and jsonb_array_length(q.part->'stage_ids') = 0);
  update ledger_definitions d set summary = v_sum where d.id = p_def and d.tenant_id = p_tenant and d.summary is distinct from v_sum;

  -- 足した項目を過去の分まで埋める頼み（1 件が在る時だけ）
  if p_fill and v_f_add > 0 and p_me is not null then
    select count(*) into v_count from ledger_records r
     where r.definition_id = p_def and r.tenant_id = p_tenant and r.deleted_at is null;
    if v_count > 0 then
      insert into ledger_field_fills (tenant_id, definition_id, field_id, member_id, total)
        select p_tenant, p_def, f.id, p_me, v_count
          from ledger_fields f where f.id = any (v_new_f)
         order by f.order_no, f.id;
    end if;
  end if;

  return jsonb_build_object(
    'stages_added', v_s_add, 'stages_updated', v_s_upd, 'stages_removed', cardinality(v_gone_s),
    'fields_added', v_f_add, 'fields_updated', v_f_upd, 'fields_removed', cardinality(v_gone_f));
end $$;
revoke all on function app.ledger_def_apply(uuid, uuid, uuid, jsonb, boolean) from public;

-- 表の行の名前を json_schema に写す（自分のAI が読む写し。表が正）
create or replace function app.ledger_def_mirror(p_def uuid) returns void
language sql security definer set search_path = public, app as $$
  update ledger_definitions d
     set json_schema = coalesce(d.json_schema, '{}'::jsonb) || jsonb_build_object(
           'stages', coalesce((select jsonb_agg(st.label order by st.order_no nulls last, st.created_at, st.id)
                                 from ledger_stages st where st.definition_id = d.id and st.deleted_at is null), '[]'::jsonb),
           'fields', coalesce((select jsonb_agg(f.label order by f.order_no nulls last, f.created_at, f.id)
                                 from ledger_fields f where f.definition_id = d.id and f.deleted_at is null), '[]'::jsonb))
   where d.id = p_def
$$;
revoke all on function app.ledger_def_mirror(uuid) from public;

-- ---------------------------------------------------------------- ⑤ 口の関数
-- 読む：見える台帳の全部と、画面と道具が使う値（書けるか・自分のAI・種類・上限）
create or replace function app.ledger_def_board() returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_vis uuid[];
  v_clone jsonb;
  v_ai jsonb;
  v_stopped boolean := false;
  v_ledgers jsonb;
begin
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  v_vis := visible_scopes(v_me);
  v_clone := app.clone_me();
  if v_clone is not null and nullif(v_clone->>'name', '') is not null then
    begin
      select coalesce(bool_or(c->>'state' <> 'normal'), false) into v_stopped
        from jsonb_array_elements(app.member_service_status()->'components') c where c->>'key' = 'runs';
    exception when insufficient_privilege then
      -- 稼働状況を読めない人（先方の人など）には「止まっている」を出さない
      v_stopped := false;
    end;
    v_ai := jsonb_build_object('name', v_clone->>'name', 'stopped', coalesce(v_stopped, false));
  end if;
  select coalesce(jsonb_agg(app.ledger_def_json(d.id) order by (s.parent_id is null), s.position, s.name, d.created_at, d.id), '[]'::jsonb)
    into v_ledgers
    from ledger_definitions d join scopes s on s.id = d.scope_id
   where d.tenant_id = v_tenant and d.deleted_at is null and (d.scope_id = any (v_vis) or s.parent_id is null);
  return jsonb_build_object('data', jsonb_build_object(
    'can_manage', exists (select 1 from permissions p
                           where p.grantee_member_id = v_me and p.tenant_id = v_tenant and p.target_kind_id = 'ledger_definitions'
                             and p.ability_id = 'edit' and p.revoked_at is null and p.deleted_at is null),
    'ai', v_ai,
    'field_types', coalesce((select jsonb_agg(jsonb_build_object('key', t.key, 'label', t.label, 'has_options', t.has_options)
                                              order by t.position, t.key) from ledger_field_types t), '[]'::jsonb),
    'limits', jsonb_build_object(
      'ledgers', app.ledger_limit('ledgers'), 'stages', app.ledger_limit('stages'), 'fields', app.ledger_limit('fields'),
      'options', app.ledger_limit('options'), 'name_chars', app.ledger_limit('name_chars'),
      'option_chars', app.ledger_limit('option_chars'), 'summary_parts', app.ledger_limit('summary_parts')),
    'ledgers', v_ledgers));
end $$;
revoke all on function app.ledger_def_board() from public;
grant execute on function app.ledger_def_board() to kaname_app;

-- 足す。p_scope が null＝会社の根（会社の全部で使う台帳）
create or replace function app.ledger_def_create(p_scope uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_scope uuid;
  v_root boolean;
  v_name text;
  v_bad jsonb;
  v_max int;
  v_id uuid;
begin
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  if p_scope is null then
    select s.id into v_scope from scopes s
     where s.tenant_id = v_tenant and s.parent_id is null and s.deleted_at is null order by s.created_at, s.id limit 1;
    v_root := true;
  else
    select s.id, s.parent_id is null into v_scope, v_root from scopes s
     where s.id = p_scope and s.tenant_id = v_tenant and s.deleted_at is null;
  end if;
  if v_scope is null or not (coalesce(v_root, false) or v_scope = any (visible_scopes(v_me))) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if not coalesce(has_permission(v_me, 'ledger_definitions', v_scope, 'edit'), false) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  v_name := app.ledger_clean(p_patch->>'name');
  if jsonb_typeof(p_patch->'name') is distinct from 'string' or char_length(v_name) not between 1 and app.ledger_limit('name_chars') then
    return jsonb_build_object('error', 'invalid', 'field', 'name');
  end if;
  v_bad := app.ledger_def_check(null, p_patch);
  if v_bad is not null then return v_bad; end if;
  v_max := app.ledger_limit('ledgers');
  if (select count(*) from ledger_definitions d where d.tenant_id = v_tenant and d.deleted_at is null) >= v_max then
    return jsonb_build_object('error', 'limit', 'limit', 'ledgers', 'max', v_max);
  end if;
  if exists (select 1 from ledger_definitions d
              where d.tenant_id = v_tenant and d.scope_id = v_scope and d.name = v_name and d.deleted_at is null) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  begin
    insert into ledger_definitions (tenant_id, scope_id, name, version, created_by, updated_by)
      values (v_tenant, v_scope, v_name, 1, v_me, v_me) returning id into v_id;
  exception when unique_violation then
    -- 同時に同じ名前を足した（一意の索引が止めた）
    return jsonb_build_object('error', 'name_taken');
  end;
  perform app.ledger_def_apply(v_id, v_tenant, v_me, p_patch, false);
  perform app.ledger_def_mirror(v_id);
  perform app.record_audit('ledger_def.create', 'ledger_definitions', v_id::text, 'C2', jsonb_build_object('name', v_name));
  return jsonb_build_object('data', app.ledger_def_json(v_id));
end $$;
revoke all on function app.ledger_def_create(uuid, jsonb) from public;
grant execute on function app.ledger_def_create(uuid, jsonb) to kaname_app;

-- 形を保存する（今の形の全部を渡す）。確かめる順：見える → 書ける → 版 → 行の id と形 → 上限 → 名前
create or replace function app.ledger_def_save(p_id uuid, p_version int, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  d ledger_definitions%rowtype;
  v_root boolean;
  v_name text;
  v_bad jsonb;
  v_done jsonb;
begin
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into d from ledger_definitions x where x.id = p_id and x.tenant_id = v_tenant for update;
  if d.id is null or d.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  select s.parent_id is null into v_root from scopes s where s.id = d.scope_id;
  if not (coalesce(v_root, false) or d.scope_id = any (visible_scopes(v_me))) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if not coalesce(has_permission(v_me, 'ledger_definitions', d.scope_id, 'edit'), false) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if p_version is null or d.version <> p_version then return jsonb_build_object('error', 'stale'); end if;
  v_name := d.name;
  if p_patch ? 'name' then
    v_name := app.ledger_clean(p_patch->>'name');
    if jsonb_typeof(p_patch->'name') <> 'string' or char_length(v_name) not between 1 and app.ledger_limit('name_chars') then
      return jsonb_build_object('error', 'invalid', 'field', 'name');
    end if;
  end if;
  if jsonb_typeof(p_patch->'stages') is distinct from 'array' then return jsonb_build_object('error', 'invalid', 'field', 'stages'); end if;
  if jsonb_typeof(p_patch->'fields') is distinct from 'array' then return jsonb_build_object('error', 'invalid', 'field', 'fields'); end if;
  v_bad := app.ledger_def_check(d.id, p_patch);
  if v_bad is not null then return v_bad; end if;
  if v_name is distinct from d.name
     and exists (select 1 from ledger_definitions o
                  where o.tenant_id = v_tenant and o.scope_id = d.scope_id and o.name = v_name and o.deleted_at is null and o.id <> d.id) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  v_done := app.ledger_def_apply(d.id, v_tenant, v_me, p_patch, true);
  update ledger_definitions x set name = v_name, version = x.version + 1, updated_by = v_me where x.id = d.id;
  perform app.ledger_def_mirror(d.id);
  perform app.record_audit('ledger_def.update', 'ledger_definitions', d.id::text, 'C2', v_done);
  return jsonb_build_object('data', app.ledger_def_json(d.id));
end $$;
revoke all on function app.ledger_def_save(uuid, int, jsonb) from public;
grant execute on function app.ledger_def_save(uuid, int, jsonb) to kaname_app;

-- マネージャーに頼む：台帳の形を変えられる今のメンバー（本人を除く）の鈴に 1 行ずつ。同じ日の押し直しは書かない
create or replace function app.ledger_def_ask() returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_name text;
  v_to uuid[];
  v_day text := to_char(now() at time zone 'Asia/Tokyo', 'YYYY-MM-DD');
  v_asked int;
begin
  -- 相手の id を持たない口なので、会社のメンバーでない人には 403（404 は契約の並びに無い）
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  select m.display_name into v_name from members m where m.id = v_me and m.tenant_id = v_tenant;
  select coalesce(array_agg(distinct m.id), '{}'::uuid[]) into v_to
    from members m join permissions p on p.grantee_member_id = m.id
   where m.tenant_id = v_tenant and m.deleted_at is null and m.suspended_at is null and m.id <> v_me
     and p.tenant_id = v_tenant and p.target_kind_id = 'ledger_definitions' and p.ability_id = 'edit'
     and p.revoked_at is null and p.deleted_at is null;
  if cardinality(v_to) = 0 then return jsonb_build_object('error', 'no_manager'); end if;
  insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
    select v_tenant, t.id, 'inapp', 'ledger_def.ask', jsonb_build_object('from_member_id', v_me, 'from_name', v_name),
           'ledger_def.ask:' || v_me || ':' || t.id || ':' || v_day, v_me
      from unnest(v_to) as t(id)
     where not exists (select 1 from notifications o
                        where o.tenant_id = v_tenant and o.member_id = t.id
                          and o.dedupe_key = 'ledger_def.ask:' || v_me || ':' || t.id || ':' || v_day);
  get diagnostics v_asked = row_count;
  if v_asked > 0 then
    perform app.record_audit('ledger_def.ask', 'members', v_me::text, 'C2', jsonb_build_object('asked', v_asked));
  end if;
  return jsonb_build_object('data', jsonb_build_object('asked', v_asked));
end $$;
revoke all on function app.ledger_def_ask() from public;
grant execute on function app.ledger_def_ask() to kaname_app;

-- 本人が頼んだ、まだ済んでいない頼み（作った順）
create or replace function app.ledger_fill_mine() returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare v_me uuid := app.user_id(); v_tenant uuid := app.tenant_id(); v_rows jsonb;
begin
  -- 相手の id を持たない口なので、会社のメンバーでない人には 403（404 は契約の並びに無い）
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'forbidden'); end if;
  select coalesce(jsonb_agg(
           app.ledger_fill_json(ff.id) || jsonb_build_object(
             'ledger_name', d.name,
             'field', jsonb_build_object('id', f.id, 'key', f.key, 'name', f.label, 'type', coalesce(f.data_type_id, 'text'),
                                         'options', case when jsonb_typeof(f.options) = 'array' then f.options end))
           order by ff.created_at, ff.id), '[]'::jsonb) into v_rows
    from ledger_field_fills ff
    join ledger_definitions d on d.id = ff.definition_id and d.deleted_at is null
    join ledger_fields f on f.id = ff.field_id and f.deleted_at is null
   where ff.tenant_id = v_tenant and ff.member_id = v_me and ff.status_id = 'waiting' and ff.deleted_at is null;
  return jsonb_build_object('data', v_rows);
end $$;
revoke all on function app.ledger_fill_mine() from public;
grant execute on function app.ledger_fill_mine() to kaname_app;

-- 埋めた値を届ける。p_values は [{ record_id, value }]。空の 1 件にだけ書く（人が入れた値は上書きしない）
create or replace function app.ledger_fill_report(p_id uuid, p_values jsonb, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  ff ledger_field_fills%rowtype;
  f ledger_fields%rowtype;
  v_values jsonb := coalesce(p_values, '[]'::jsonb);
  v_written int := 0;
begin
  if v_me is null or v_tenant is null or not app.member_ok() then return jsonb_build_object('error', 'not_found'); end if;
  select * into ff from ledger_field_fills x
   where x.id = p_id and x.tenant_id = v_tenant and x.member_id = v_me and x.deleted_at is null for update;
  if ff.id is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into f from ledger_fields x where x.id = ff.field_id and x.tenant_id = v_tenant and x.deleted_at is null;
  if f.id is null
     or not exists (select 1 from ledger_definitions d where d.id = ff.definition_id and d.tenant_id = v_tenant and d.deleted_at is null) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if ff.status_id = 'done' then return jsonb_build_object('error', 'done'); end if;
  if jsonb_typeof(v_values) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'values'); end if;
  if jsonb_array_length(v_values) > 200
     or exists (select 1 from jsonb_array_elements(v_values) x
                 where case when jsonb_typeof(x) = 'object'
                            then app.ledger_uuid(x->'record_id') is null or not (x ? 'value')
                                 or exists (select 1 from jsonb_object_keys(x) k where k not in ('record_id', 'value'))
                            else true end)
     or (select count(distinct x->>'record_id') from jsonb_array_elements(v_values) x) <> jsonb_array_length(v_values) then
    return jsonb_build_object('error', 'invalid', 'field', 'values');
  end if;
  if exists (select 1 from jsonb_array_elements(v_values) x
              where not coalesce(app.ledger_value_ok(coalesce(f.data_type_id, 'text'), f.options, x->'value'), false)
                 or not exists (select 1 from ledger_records r
                                 where r.id = (x->>'record_id')::uuid and r.definition_id = ff.definition_id
                                   and r.tenant_id = v_tenant and r.deleted_at is null)) then
    return jsonb_build_object('error', 'invalid', 'field', 'values');
  end if;
  update ledger_records r
     set data = coalesce(r.data, '{}'::jsonb) || jsonb_build_object(f.key, x.v->'value'), updated_by = v_me
    from jsonb_array_elements(v_values) as x(v)
   where r.id = (x.v->>'record_id')::uuid and r.definition_id = ff.definition_id and r.tenant_id = v_tenant and r.deleted_at is null
     and (r.data is null or not (r.data ? f.key) or jsonb_typeof(r.data->f.key) = 'null');
  get diagnostics v_written = row_count;
  update ledger_field_fills x
     set filled = x.filled + v_written,
         status_id = case when coalesce(p_done, false) then 'done' else x.status_id end,
         finished_at = case when coalesce(p_done, false) then now() else x.finished_at end
   where x.id = ff.id;
  perform app.record_audit('ledger_def.fill', 'ledger_definitions', ff.definition_id::text, 'C2',
                           jsonb_build_object('field_id', ff.field_id, 'written', v_written, 'done', coalesce(p_done, false)));
  return jsonb_build_object('data', app.ledger_fill_json(ff.id));
end $$;
revoke all on function app.ledger_fill_report(uuid, jsonb, boolean) from public;
grant execute on function app.ledger_fill_report(uuid, jsonb, boolean) to kaname_app;

-- ---------------------------------------------------------------- ⑥ 字の並び → 表の行（自分のAI の道具と、前から在る台帳の写し）
-- 字の並び（段階・項目の名前）を、保存の形に直す。今ある同じ名前の行は id つきで残す（色・終わり・種類・選び肢・役はそのまま）。
--   名前は前後の空白を落として 80 字まで・空は飛ばす・同じ名前は 2 つ目から飛ばす。null＝今のまま
create or replace function app.ledger_names_patch(p_def uuid, p_stages jsonb, p_fields jsonb) returns jsonb
language sql stable security definer set search_path = public, app as $$
  select jsonb_build_object(
    'stages', case when jsonb_typeof(p_stages) = 'array' then coalesce((
        select jsonb_agg(case when st.id is null then jsonb_build_object('name', n.name, 'color_key', 'gray')
                              else jsonb_build_object('id', st.id, 'name', n.name, 'color_key', st.color_key, 'done', st.is_done) end
                         order by n.i)
          from (select q.name, min(q.i) as i
                  from (select left(app.ledger_clean(x.v #>> '{}'), 80) as name, x.i
                          from jsonb_array_elements(p_stages) with ordinality as x(v, i) where jsonb_typeof(x.v) = 'string') q
                 where q.name <> '' group by q.name) n
          left join lateral (select s.id, s.color_key, s.is_done from ledger_stages s
                              where s.definition_id = p_def and s.deleted_at is null and s.label = n.name
                              order by s.order_no nulls last, s.created_at, s.id limit 1) st on true), '[]'::jsonb)
      else coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.label, 'color_key', s.color_key, 'done', s.is_done)
                         order by s.order_no nulls last, s.created_at, s.id)
          from ledger_stages s where s.definition_id = p_def and s.deleted_at is null), '[]'::jsonb) end,
    'fields', case when jsonb_typeof(p_fields) = 'array' then coalesce((
        select jsonb_agg(case when f.id is null then jsonb_build_object('name', n.name, 'type', 'text')
                              else jsonb_strip_nulls(jsonb_build_object('id', f.id, 'name', n.name, 'type', coalesce(f.data_type_id, 'text'),
                                                                        'required', coalesce(f.required, false), 'options', f.options, 'role', f.role_id)) end
                         order by n.i)
          from (select q.name, min(q.i) as i
                  from (select left(app.ledger_clean(x.v #>> '{}'), 80) as name, x.i
                          from jsonb_array_elements(p_fields) with ordinality as x(v, i) where jsonb_typeof(x.v) = 'string') q
                 where q.name <> '' group by q.name) n
          left join lateral (select x.id, x.data_type_id, x.required, x.options, x.role_id from ledger_fields x
                              where x.definition_id = p_def and x.deleted_at is null and x.label = n.name
                              order by x.order_no nulls last, x.created_at, x.id limit 1) f on true), '[]'::jsonb)
      else coalesce((
        select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'name', x.label, 'type', coalesce(x.data_type_id, 'text'),
                                                              'required', coalesce(x.required, false), 'options', x.options, 'role', x.role_id))
                         order by x.order_no nulls last, x.created_at, x.id)
          from ledger_fields x where x.definition_id = p_def and x.deleted_at is null), '[]'::jsonb) end)
$$;
revoke all on function app.ledger_names_patch(uuid, jsonb, jsonb) from public;

-- 前から在る台帳の写し：表に段階も項目も 1 行も無く、json_schema に字の並びが在る消していない台帳を、表の行に写す。写した台帳の数を返す
create or replace function app.ledger_def_adopt_json() returns int
language plpgsql security definer set search_path = public, app as $$
declare r record; v_n int := 0;
begin
  for r in
    select d.id, d.tenant_id, d.json_schema from ledger_definitions d
     where d.deleted_at is null
       and (exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.json_schema->'stages') = 'array' then d.json_schema->'stages' else '[]'::jsonb end) x
                     where jsonb_typeof(x) = 'string')
            or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.json_schema->'fields') = 'array' then d.json_schema->'fields' else '[]'::jsonb end) x
                        where jsonb_typeof(x) = 'string'))
       and not exists (select 1 from ledger_stages st where st.definition_id = d.id)
       and not exists (select 1 from ledger_fields f where f.definition_id = d.id)
     order by d.created_at, d.id
  loop
    perform app.ledger_def_apply(r.id, r.tenant_id, null,
              app.ledger_names_patch(r.id,
                case when jsonb_typeof(r.json_schema->'stages') = 'array' then r.json_schema->'stages' else '[]'::jsonb end,
                case when jsonb_typeof(r.json_schema->'fields') = 'array' then r.json_schema->'fields' else '[]'::jsonb end),
              false);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function app.ledger_def_adopt_json() from public;

-- 自分のAI の道具：台帳を置く・直す（引数と答えの形は 0049_agent_tools.sql のまま）。段階と項目を表の行に書き、json_schema には字の並びを写す。
--   足す時に、同じ scope に同じ名前の消していない台帳が在れば、足さずにその台帳を直す（done は updated）
create or replace function app.agent_ledger_set(p_member uuid, p_id uuid, p_name text, p_stages jsonb, p_fields jsonb) returns jsonb
language plpgsql security definer set search_path = public, app as $$
declare m members%rowtype; l ledger_definitions%rowtype; v_name text := left(app.ledger_clean(p_name), 80);
  v_stages jsonb := case when jsonb_typeof(p_stages) = 'array' then p_stages end;
  v_fields jsonb := case when jsonb_typeof(p_fields) = 'array' then p_fields end;
  v_made boolean := false;
begin
  select * into m from members where id = p_member and deleted_at is null;
  if m.id is null then return jsonb_build_object('error', '持ち主が見つかりません'); end if;
  if p_id is null then
    if v_name = '' then return jsonb_build_object('error', '台帳の名前が要ります'); end if;
    select * into l from ledger_definitions
     where tenant_id = m.tenant_id and scope_id = m.scope_id and name = v_name and deleted_at is null for update;
    if l.id is null then
      insert into ledger_definitions (tenant_id, scope_id, name, created_by, updated_by)
        values (m.tenant_id, m.scope_id, v_name, p_member, p_member) returning * into l;
      v_made := true;
    end if;
  else
    select * into l from ledger_definitions where id = p_id and tenant_id = m.tenant_id and deleted_at is null for update;
    if l.id is null then return jsonb_build_object('error', 'その台帳はこの会社にありません'); end if;
    if v_name <> '' and v_name <> l.name
       and exists (select 1 from ledger_definitions o
                    where o.tenant_id = l.tenant_id and o.scope_id = l.scope_id and o.name = v_name and o.deleted_at is null and o.id <> l.id) then
      return jsonb_build_object('error', '同じ名前の台帳が、このグループにすでにあります');
    end if;
  end if;
  perform app.ledger_def_apply(l.id, m.tenant_id, p_member, app.ledger_names_patch(l.id, v_stages, v_fields), false);
  if not v_made then
    update ledger_definitions set name = coalesce(nullif(v_name, ''), name), version = version + 1, updated_by = p_member
     where id = l.id returning * into l;
  end if;
  perform app.ledger_def_mirror(l.id);
  perform app.agent_tool_audit(p_member, m.tenant_id, case when v_made then 'agent.ledger_created' else 'agent.ledger_updated' end,
                               'ledger_definition', l.id, jsonb_build_object('name', l.name));
  return jsonb_build_object('id', l.id, 'done', case when v_made then 'created' else 'updated' end, 'name', l.name);
end $$;

-- 前から在る台帳を 1 回写す
select app.ledger_def_adopt_json();
