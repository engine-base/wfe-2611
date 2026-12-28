-- 20261228210300 会社モデル（K-2020・/company-model・行為 A45）
--
-- app.company_model_changes：会社の定義（目標・台帳の形・くり返すチケット・スキル・組織・決まり・記憶）に書いた時の記録。
--   定義の表の trigger が 1 行残す（同じ日・同じ物は 1 行）。変更が在った日本時間の日ごとに 1 つの版。記録は後から消さない・番号を振り直さない。
--   part は字のまま持ち、種類を表の制約で固定しない（後から札を足せる）。
-- app.company_model_templates：定義の写し（テンプレ）。会社で保存した行は 会社・版 で 1 行だけ。運営が配る行（source ops・is_base）も持てる形。
-- どちらもアプリの役は直に触れない（前例 app.ai_links）。読み書きは security definer の関数だけ。会社の境は関数の中の tenant_id = app.tenant_id()。
-- 関数：
--   app.company_model_mark(会社, 札, 物, 名前)   記録を 1 行足すか同じ日の行を書き直す（trigger だけが呼ぶ）
--   app.company_model_read() → jsonb             会社の全部を読む（管理者だけ。ほかは { error: 'forbidden' }）
--   app.company_model_template_save() → jsonb    いまの定義の写しと証跡を 1 つの取引で書く（同じ版の行が在ればその行を返す）
-- 名前の時刻は K-2018・K-2021・K-2022 の migration より後（trigger を K-2022 の表 app.ticket_repeat_rules に付けるため）。
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形

create table if not exists app.company_model_changes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  part text not null check (part ~ '^[a-z_]{1,40}$'),
  target_id uuid not null,
  name text,
  changed_on date not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references members(id),
  unique (tenant_id, part, target_id, changed_on)
);
create index if not exists company_model_changes_day_idx on app.company_model_changes (tenant_id, changed_on desc);
revoke all on app.company_model_changes from kaname_app;

create table if not exists app.company_model_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  name text not null check (length(name) between 1 and 200),
  source text not null default 'company',
  is_base boolean not null default false,
  version_no integer not null check (version_no >= 0),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references members(id),
  deleted_at timestamptz
);
create unique index if not exists company_model_templates_company_version_key
  on app.company_model_templates (tenant_id, version_no) where source = 'company' and deleted_at is null;
create index if not exists company_model_templates_list_idx on app.company_model_templates (tenant_id, created_at desc, id desc);
revoke all on app.company_model_templates from kaname_app;

-- 変更を記録する（trigger だけが呼ぶ）。同じ日・同じ物は 1 行（名前と時刻を書き直す）
create or replace function app.company_model_mark(p_tenant uuid, p_part text, p_target uuid, p_name text) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if p_tenant is null or p_target is null then
    return;
  end if;
  insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_by)
    values (p_tenant, p_part, p_target, left(p_name, 200), (now() at time zone 'Asia/Tokyo')::date,
            (select m.id from members m where m.id = app.user_id() and m.tenant_id = p_tenant))
    on conflict (tenant_id, part, target_id, changed_on)
    do update set name = excluded.name, changed_at = now(),
                  changed_by = coalesce(excluded.changed_by, app.company_model_changes.changed_by);
end $$;
revoke all on function app.company_model_mark(uuid, text, uuid, text) from public;

-- trigger の関数（security definer・例外を飲み込まない＝記録が書けなければ元の書き込みも戻る）
create or replace function app.company_model_goal_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.company_model_mark(new.tenant_id, 'goal', new.goal_id, new.name);
  return new;
end $$;

create or replace function app.company_model_ledger_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.version is distinct from old.version or new.name is distinct from old.name
     or new.deleted_at is distinct from old.deleted_at then
    perform app.company_model_mark(new.tenant_id, 'ledger', new.id, new.name);
  end if;
  return new;
end $$;

create or replace function app.company_model_layer_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.label is distinct from old.label or new.order_no is distinct from old.order_no then
    perform app.company_model_mark(new.tenant_id, 'org', new.id, new.label);
  end if;
  return new;
end $$;

create or replace function app.company_model_rule_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.form = 'rule' and new.state = 'published' and new.is_personal = false
     and (tg_op = 'INSERT' or new.state is distinct from old.state
          or new.current_version is distinct from old.current_version or new.title is distinct from old.title) then
    perform app.company_model_mark(new.tenant_id, 'rule', new.id, new.title);
  end if;
  return new;
end $$;

-- 記憶は名前を残さない（人の覚え書きの題を履歴に出さない）
create or replace function app.company_model_memory_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.company_model_mark(new.tenant_id, 'memory', new.id, null);
  return new;
end $$;

-- 配ったスキル（distributions.kind_id = 'skill'）だけ
create or replace function app.company_model_skill_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' or new.enabled is distinct from old.enabled
     or new.version_in_use is distinct from old.version_in_use then
    select d.name into v_name from distributions d where d.id = new.distribution_id and d.kind_id = 'skill';
    if found then
      perform app.company_model_mark(new.tenant_id, 'staff', new.distribution_id, v_name);
    end if;
  end if;
  return new;
end $$;

create or replace function app.company_model_repeat_mark() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.company_model_mark(new.tenant_id, 'duty', new.ticket_id,
                                 (select t.title from tickets t where t.id = new.ticket_id));
  return new;
end $$;

revoke all on function app.company_model_goal_mark(), app.company_model_ledger_mark(), app.company_model_layer_mark(),
  app.company_model_rule_mark(), app.company_model_memory_mark(), app.company_model_skill_mark(),
  app.company_model_repeat_mark() from public;

drop trigger if exists company_model_goal_mark on goal_versions;
create trigger company_model_goal_mark after insert on goal_versions
  for each row execute function app.company_model_goal_mark();

drop trigger if exists company_model_ledger_mark on ledger_definitions;
create trigger company_model_ledger_mark after insert or update on ledger_definitions
  for each row execute function app.company_model_ledger_mark();

drop trigger if exists company_model_layer_mark on layers;
create trigger company_model_layer_mark after insert or update on layers
  for each row execute function app.company_model_layer_mark();

drop trigger if exists company_model_rule_mark on knowledge_pages;
create trigger company_model_rule_mark after insert or update on knowledge_pages
  for each row execute function app.company_model_rule_mark();

drop trigger if exists company_model_memory_mark on memories;
create trigger company_model_memory_mark after insert on memories
  for each row execute function app.company_model_memory_mark();

drop trigger if exists company_model_skill_mark on tenant_distributions;
create trigger company_model_skill_mark after insert or update on tenant_distributions
  for each row execute function app.company_model_skill_mark();

-- K-2022 の表が在る時だけ付ける
do $$
begin
  if to_regclass('app.ticket_repeat_rules') is not null then
    drop trigger if exists company_model_repeat_mark on app.ticket_repeat_rules;
    create trigger company_model_repeat_mark after insert or update on app.ticket_repeat_rules
      for each row execute function app.company_model_repeat_mark();
  end if;
end $$;

-- テンプレの 1 行を口の答えの形にする（鍵はちょうど 6 つ。saved_at は ISO・UTC・ミリ秒まで）
create or replace function app.company_model_template_json(t app.company_model_templates) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'source', t.source, 'is_base', t.is_base, 'version_no', t.version_no,
    'saved_at', to_char(t.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
$$;
revoke all on function app.company_model_template_json(app.company_model_templates) from public;

-- 会社の定義の今・版の履歴・テンプレを読む（管理者だけ・会社の全部・消した行を読まない）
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
                     where not exists (select 1 from g c where c.parent_id = g.id)
                       and not exists (select 1 from goal_allocations a
                                        where a.goal_id = g.id and a.tenant_id = v_t and a.deleted_at is null)),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'name', (select gv.name from goal_versions gv
                         where gv.goal_id = q.id and gv.tenant_id = v_t and gv.deleted_at is null
                         order by gv.version desc limit 1),
               'target_value', q.target_value::text,
               'unit', (select coalesce(u.symbol, u.label) from units u where u.id = q.unit_id and u.tenant_id = v_t),
               'progress_pct', null) order by q.period_start nulls last, q.created_at, q.id)
        from (select g.* from g where g.parent_id is null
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

-- いまの定義の写しをテンプレとして残す（管理者だけ・同じ版は 1 行だけ・証跡も同じ取引）
create or replace function app.company_model_template_save() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_t uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_n integer;
  v_row app.company_model_templates;
  v_ws text;
begin
  if v_t is null or v_me is null or not app.is_admin(v_me) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  perform pg_advisory_xact_lock(hashtext('company_model_template:' || v_t::text));
  select count(distinct c.changed_on)::int into v_n from app.company_model_changes c where c.tenant_id = v_t;
  select t.* into v_row from app.company_model_templates t
   where t.tenant_id = v_t and t.source = 'company' and t.version_no = v_n and t.deleted_at is null;
  if found then
    return jsonb_build_object('data', app.company_model_template_json(v_row));
  end if;

  select t.name into v_ws from tenants t where t.id = v_t;
  insert into app.company_model_templates (tenant_id, name, source, is_base, version_no, snapshot, created_by)
    values (
      v_t,
      case when v_n = 0 then left(v_ws, 190) || ' の定義' else left(v_ws, 170) || ' の定義（第 ' || v_n || ' 版）' end,
      'company', false, v_n,
      jsonb_build_object(
        'version_no', v_n,
        'model', app.company_model_read(),
        'goals', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'id', g.id, 'parent_id', g.parent_id, 'scope_id', g.scope_id,
                   'name', (select gv.name from goal_versions gv
                             where gv.goal_id = g.id and gv.tenant_id = v_t and gv.deleted_at is null
                             order by gv.version desc limit 1),
                   'target_value', g.target_value, 'unit_id', g.unit_id,
                   'period_start', g.period_start, 'period_end', g.period_end) order by g.created_at, g.id)
            from goals g
           where g.tenant_id = v_t and g.deleted_at is null and (g.ended_at is null or g.ended_at > now())), '[]'::jsonb),
        'ledgers', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'id', d.id, 'scope_id', d.scope_id, 'name', d.name, 'version', d.version, 'json_schema', d.json_schema,
                   'stages', coalesce((select jsonb_agg(jsonb_build_object('label', s.label, 'order_no', s.order_no)
                                                        order by s.order_no, s.id)
                                         from ledger_stages s
                                        where s.definition_id = d.id and s.tenant_id = v_t and s.deleted_at is null),
                                      '[]'::jsonb)) order by d.created_at, d.id)
            from ledger_definitions d where d.tenant_id = v_t and d.deleted_at is null), '[]'::jsonb)),
      v_me)
    returning * into v_row;

  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (v_t, v_me, 'member', 'company_model.template_save', 'company_model_template', v_row.id::text, 'C2',
            jsonb_build_object('version_no', v_n), v_me);
  return jsonb_build_object('data', app.company_model_template_json(v_row));
end $$;
revoke all on function app.company_model_template_save() from public;
grant execute on function app.company_model_template_save() to kaname_app;

-- 前からの行（1 回だけ）：目標の版・台帳の形・層・公開した決まりのページから、変更の記録を入れる（日は日本時間・人は同じ会社の人だけ）
insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_at, changed_by)
select distinct on (gv.tenant_id, gv.goal_id, (coalesce(gv.changed_at, gv.created_at) at time zone 'Asia/Tokyo')::date)
       gv.tenant_id, 'goal', gv.goal_id, left(gv.name, 200),
       (coalesce(gv.changed_at, gv.created_at) at time zone 'Asia/Tokyo')::date, coalesce(gv.changed_at, gv.created_at),
       (select m.id from members m where m.id = gv.changed_by and m.tenant_id = gv.tenant_id)
  from goal_versions gv
 where gv.goal_id is not null
 order by gv.tenant_id, gv.goal_id, (coalesce(gv.changed_at, gv.created_at) at time zone 'Asia/Tokyo')::date,
          coalesce(gv.changed_at, gv.created_at) desc, gv.version desc
on conflict do nothing;

insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_at, changed_by)
select d.tenant_id, 'ledger', d.id, left(d.name, 200), (d.updated_at at time zone 'Asia/Tokyo')::date, d.updated_at,
       (select m.id from members m where m.id = d.updated_by and m.tenant_id = d.tenant_id)
  from ledger_definitions d
on conflict do nothing;

insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_at)
select l.tenant_id, 'org', l.id, left(l.label, 200), (l.created_at at time zone 'Asia/Tokyo')::date, l.created_at
  from layers l
on conflict do nothing;

insert into app.company_model_changes (tenant_id, part, target_id, name, changed_on, changed_at, changed_by)
select k.tenant_id, 'rule', k.id, left(k.title, 200), (k.updated_at at time zone 'Asia/Tokyo')::date, k.updated_at,
       (select m.id from members m where m.id = k.updated_by and m.tenant_id = k.tenant_id)
  from knowledge_pages k
 where k.form = 'rule' and k.state = 'published' and k.is_personal = false and k.deleted_at is null
on conflict do nothing;
