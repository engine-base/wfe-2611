-- 20261228201902 台帳の 1 件：チケットを付ける・外す／取引先のグループに渡す／段階ごとの配るもの／取り込む
--   （K-2019・契約の口 linkLedgerRecordTicket・unlinkLedgerRecordTicket・setLedgerRecordShares・setLedgerStageDispatch・importLedgerRecords・D-200.11・関門 C2）
--   表は 20261228201900 が作る。見え方の関数（app.ledger_rec_level・app.ledger_rec_mode）も同じ。
--   どの関数も 1 つの取引で、表と証跡を書く。答えは { ok, … } か { error, field? }

-- 付ける：{ ok, record } か { error: not_found | forbidden | bad_ticket | linked, field? }
create or replace function app.ledger_record_link(p_id uuid, p_ticket uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_level text;
begin
  if p_kind not in ('child', 'related') then raise exception '知らないつながりの種類' using errcode = '22023'; end if;
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  perform 1 from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level = 'shared' then return jsonb_build_object('error', 'forbidden'); end if;
  if not exists (select 1 from tickets t
                  where t.id = p_ticket and t.tenant_id = v_tenant and t.deleted_at is null and app.ticket_visible(t.id)) then
    return jsonb_build_object('error', 'bad_ticket', 'field', 'ticket_id');
  end if;
  if exists (select 1 from ledger_record_tickets lt
              where lt.record_id = p_id and lt.ticket_id = p_ticket and lt.tenant_id = v_tenant and lt.deleted_at is null) then
    return jsonb_build_object('error', 'linked');
  end if;
  insert into ledger_record_tickets (tenant_id, record_id, ticket_id, kind, created_by, updated_by)
    values (v_tenant, p_id, p_ticket, p_kind, v_me, v_me);
  perform app.record_audit('ledger_records.link', 'ledger_records', p_id::text, 'C2',
    jsonb_build_object('ticket_id', p_ticket, 'kind', p_kind));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(p_id, v_level));
end $$;
revoke all on function app.ledger_record_link(uuid, uuid, text) from public;
grant execute on function app.ledger_record_link(uuid, uuid, text) to kaname_app;

-- 外す：{ ok, record } か { error: not_found | forbidden }（付いていないチケットは not_found）
create or replace function app.ledger_record_unlink(p_id uuid, p_ticket uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_level text;
  v_link uuid; v_kind text;
begin
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  perform 1 from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level = 'shared' then return jsonb_build_object('error', 'forbidden'); end if;
  select lt.id, lt.kind into v_link, v_kind from ledger_record_tickets lt
   where lt.record_id = p_id and lt.ticket_id = p_ticket and lt.tenant_id = v_tenant and lt.deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  update ledger_record_tickets set deleted_at = now(), updated_by = v_me where id = v_link;
  perform app.record_audit('ledger_records.unlink', 'ledger_records', p_id::text, 'C2',
    jsonb_build_object('ticket_id', p_ticket, 'kind', v_kind));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(p_id, v_level));
end $$;
revoke all on function app.ledger_record_unlink(uuid, uuid) from public;
grant execute on function app.ledger_record_unlink(uuid, uuid) to kaname_app;

-- 渡す：渡した並びが今の全部になる（空の並びで全部外す・外した行は deleted_at を入れて残す）
--   → { ok, record } か { error: not_found | forbidden | bad_group | bad_key, field }
create or replace function app.ledger_record_shares_set(p_id uuid, p_shares jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  r ledger_records%rowtype;
  v_level text;
  e record; v_group uuid; v_fields uuid[]; v_groups uuid[] := '{}';
begin
  if jsonb_typeof(p_shares) is distinct from 'array' then raise exception '渡す先は並びで渡す' using errcode = '22023'; end if;
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into r from ledger_records where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  v_level := case when found then app.ledger_rec_level(p_id) end;
  if v_level is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_level <> 'wide' then return jsonb_build_object('error', 'forbidden'); end if;
  -- 先に全部を確かめる
  for e in select value, n from jsonb_array_elements(p_shares) with ordinality as x(value, n) order by n loop
    v_group := app.ledger_uuid(e.value->'guest_group_id');
    if v_group is null or v_group = any (v_groups) or not exists (
         select 1 from guest_groups g where g.id = v_group and g.tenant_id = v_tenant and g.deleted_at is null) then
      return jsonb_build_object('error', 'bad_group', 'field', 'shares.' || (e.n - 1) || '.guest_group_id');
    end if;
    v_groups := v_groups || v_group;
    if jsonb_typeof(e.value->'field_ids') is distinct from 'array' or exists (
         select 1 from jsonb_array_elements(e.value->'field_ids') x
          where not exists (select 1 from ledger_fields f
                             where f.id = app.ledger_uuid(x) and f.definition_id = r.definition_id and f.tenant_id = v_tenant
                               and f.deleted_at is null and coalesce(f.role_id, '') not in ('title', 'amount', 'owner'))) then
      return jsonb_build_object('error', 'bad_key', 'field', 'shares.' || (e.n - 1) || '.field_ids');
    end if;
  end loop;
  update ledger_record_guest_shares set deleted_at = now(), updated_by = v_me
   where record_id = r.id and tenant_id = v_tenant and deleted_at is null and guest_group_id <> all (v_groups);
  for e in select value, n from jsonb_array_elements(p_shares) with ordinality as x(value, n) order by n loop
    v_group := (e.value->>'guest_group_id')::uuid;
    select coalesce(array_agg((x #>> '{}')::uuid order by i), '{}') into v_fields
      from jsonb_array_elements(e.value->'field_ids') with ordinality as y(x, i);
    update ledger_record_guest_shares set field_ids = v_fields, updated_by = v_me
     where record_id = r.id and tenant_id = v_tenant and deleted_at is null and guest_group_id = v_group;
    if not found then
      insert into ledger_record_guest_shares (tenant_id, record_id, guest_group_id, field_ids, shared_by, created_at, created_by, updated_by)
        values (v_tenant, r.id, v_group, v_fields, v_me, now() + (e.n * interval '1 microsecond'), v_me, v_me);
    end if;
  end loop;
  perform app.record_audit('ledger_records.share', 'ledger_records', r.id::text, 'C2', jsonb_build_object('groups', to_jsonb(v_groups)));
  return jsonb_build_object('ok', true, 'record', app.ledger_rec_detail(r.id, v_level));
end $$;
revoke all on function app.ledger_record_shares_set(uuid, jsonb) from public;
grant execute on function app.ledger_record_shares_set(uuid, jsonb) to kaname_app;

-- 段階ごとの配るもの：渡した並びが今の全部になる。id の無い行には新しい id を振る。rules のほかの鍵は変えない
--   決められるのは台帳の形を変えられる人（app.manages_scope か ledger_definitions の edit）
--   → { ok, stage_id, items } か { error: not_found | forbidden | bad_owner, field }
create or replace function app.ledger_stage_dispatch_set(p_stage uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  st ledger_stages%rowtype;
  v_scope uuid; v_mode text;
  e record; v_out jsonb := '[]'::jsonb; v_rules jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception '配るものは並びで渡す' using errcode = '22023'; end if;
  if v_me is null or v_tenant is null then return jsonb_build_object('error', 'not_found'); end if;
  select * into st from ledger_stages where id = p_stage and tenant_id = v_tenant and deleted_at is null for update;
  v_mode := case when found then app.ledger_rec_mode(st.definition_id) end;
  if v_mode is null then return jsonb_build_object('error', 'not_found'); end if;
  select d.scope_id into v_scope from ledger_definitions d where d.id = st.definition_id;
  if v_mode in ('shared', 'none')
     or not (app.manages_scope(v_scope) or coalesce(has_permission(v_me, 'ledger_definitions', v_scope, 'edit'), false)) then
    return jsonb_build_object('error', 'forbidden');
  end if;
  for e in select value, n from jsonb_array_elements(p_items) with ordinality as x(value, n) order by n loop
    if app.ledger_uuid(e.value->'assignee_id') is null
       or not app.ledger_rec_member_ok(app.ledger_uuid(e.value->'assignee_id'), true) then
      return jsonb_build_object('error', 'bad_owner', 'field', 'items.' || (e.n - 1) || '.assignee_id');
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', coalesce(app.ledger_uuid(e.value->'id'), gen_random_uuid()),
      'title', app.ledger_rec_title(e.value->>'title'),
      'note', coalesce(e.value->>'note', ''),
      'assignee_id', e.value->>'assignee_id'));
  end loop;
  v_rules := coalesce(case when jsonb_typeof(st.rules) = 'object' then st.rules end, '{}'::jsonb) || jsonb_build_object('dispatch', v_out);
  update ledger_stages set rules = v_rules, updated_by = v_me where id = st.id;
  perform app.record_audit('ledger_stages.dispatch', 'ledger_records', st.id::text, 'C2',
    jsonb_build_object('count', jsonb_array_length(v_out)));
  return jsonb_build_object('ok', true, 'stage_id', st.id, 'items', app.ledger_dispatch_json(v_rules));
end $$;
revoke all on function app.ledger_stage_dispatch_set(uuid, jsonb) from public;
grant execute on function app.ledger_stage_dispatch_set(uuid, jsonb) to kaname_app;

-- 取り込む：{ ok, ledger_id, stage_id, count, ids } か { error: not_found | forbidden | no_stages | too_many | bad_draft | bad_key | bad_value, field? }
--   全部の行を確かめてから 1 つの取引で入れる。p_draft が在れば、本人の ready の下書きで同じ台帳かを見て used にする
create or replace function app.ledger_record_import(p_ledger uuid, p_rows jsonb, p_draft uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  d ledger_definitions%rowtype;
  v_mode text;
  v_stage uuid; v_seq int; v_id uuid; v_ids jsonb := '[]'::jsonb;
  e record; v_data jsonb; v_all jsonb := '[]'::jsonb;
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
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0
     or jsonb_array_length(p_rows) > app.ledger_limit('record_import_max') then
    return jsonb_build_object('error', 'too_many', 'field', 'rows');
  end if;
  if p_draft is not null then
    perform 1 from ledger_ai_tasks
     where id = p_draft and tenant_id = v_tenant and kind = 'import_draft' and member_id = v_me
       and definition_id = d.id and state = 'ready' and deleted_at is null for update;
    if not found then return jsonb_build_object('error', 'bad_draft'); end if;
  end if;
  for e in select value, n from jsonb_array_elements(p_rows) with ordinality as x(value, n) order by n loop
    v_data := app.ledger_rec_data(d.id, e.value->'data');
    if v_data ? 'error' then
      return jsonb_build_object('error', v_data->>'error', 'field', 'rows.' || (e.n - 1) || '.' || (v_data->>'field'));
    end if;
    v_all := v_all || jsonb_build_array(v_data->'set');
  end loop;
  select coalesce(max(seq_no), 0) into v_seq from ledger_records where definition_id = d.id;
  for e in select value, n from jsonb_array_elements(p_rows) with ordinality as x(value, n) order by n loop
    insert into ledger_records (tenant_id, scope_id, definition_id, stage_id, title, seq_no, data, created_by, updated_by)
      values (v_tenant, d.scope_id, d.id, v_stage, app.ledger_rec_title(e.value->>'title'), v_seq + e.n::int,
              v_all->((e.n - 1)::int), v_me, v_me)
      returning id into v_id;
    v_ids := v_ids || to_jsonb(v_id);
  end loop;
  if p_draft is not null then
    update ledger_ai_tasks set state = 'used', updated_by = v_me where id = p_draft;
  end if;
  perform app.record_audit('ledger_records.import', 'ledger_records', d.id::text, 'C2',
    jsonb_build_object('count', jsonb_array_length(v_ids)));
  return jsonb_build_object('ok', true, 'ledger_id', d.id, 'stage_id', v_stage, 'count', jsonb_array_length(v_ids), 'ids', v_ids);
end $$;
revoke all on function app.ledger_record_import(uuid, jsonb, uuid) from public;
grant execute on function app.ledger_record_import(uuid, jsonb, uuid) to kaname_app;

insert into app.schema_migrations (name) values ('20261228201902_ledger_records_links') on conflict do nothing;
