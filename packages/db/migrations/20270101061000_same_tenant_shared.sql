-- K-2072：「同じ会社の行だけ」の引き金 3 つの中身を、表をまたいで 1 つの関数にまとめる。
-- Postgres は、引き金の関数の組み立てと中の文の計画を、付けた表ごとに別々に覚える（接続ごと・閉じるまで）。
-- 5〜9 の表に同じ大きい中身を付けていたので、1 本の接続で約 2.7 MB になっていた（CI 53001814483）。
-- 引き金に残すのは「中身を呼ぶ」1 行だけ。確かめる事・順番・誤りの字・番号は前と同じ（K2072-MEM-007 が前の形と比べる）。
-- 中身を変える時は app.<名前>_check の方を変える。

-- 取引先まわり 5 つの表
create or replace function app.client_same_tenant_check(p_table text, j jsonb) returns void language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := (j->>'tenant_id')::uuid;
begin
  if (j->>'client_id') is not null and not exists (select 1 from clients where id = (j->>'client_id')::uuid and tenant_id = v_tenant) then
    raise exception '取引先は同じ会社のもの' using errcode = '22023';
  end if;
  if (j->>'scope_id') is not null and not exists (select 1 from scopes where id = (j->>'scope_id')::uuid and tenant_id = v_tenant) then
    raise exception 'グループは同じ会社のもの' using errcode = '22023';
  end if;
  if (j->>'routed_scope_id') is not null and not exists (select 1 from scopes where id = (j->>'routed_scope_id')::uuid and tenant_id = v_tenant) then
    raise exception '届け先のグループは同じ会社のもの' using errcode = '22023';
  end if;
  if (j->>'ticket_id') is not null and not exists (select 1 from tickets where id = (j->>'ticket_id')::uuid and tenant_id = v_tenant) then
    raise exception 'チケットは同じ会社のもの' using errcode = '22023';
  end if;
  if (j->>'contact_id') is not null and not exists (
       select 1 from client_contacts k where k.id = (j->>'contact_id')::uuid and k.tenant_id = v_tenant
         and (p_table <> 'client_requests' or k.client_id = (j->>'client_id')::uuid)) then
    raise exception '先方の人は同じ会社・同じ取引先の人' using errcode = '22023';
  end if;
  if p_table = 'acceptances' and not exists (
       select 1 from tickets t join client_contacts k on k.id = (j->>'contact_id')::uuid
       where t.id = (j->>'ticket_id')::uuid and t.client_id = k.client_id) then
    raise exception '検収を頼めるのは、そのチケットの取引先の人だけ' using errcode = '22023';
  end if;
  return;
end $$;
revoke all on function app.client_same_tenant_check(text, jsonb) from public;
create or replace function app.client_same_tenant() returns trigger language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.client_same_tenant_check(tg_table_name, to_jsonb(new));
  return new;
end $$;

-- チケットまわり 9 つの表
create or replace function app.ticket_around_same_tenant_check(p_table text, j jsonb) returns void language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := (j->>'tenant_id')::uuid;
begin
  if p_table = 'ticket_links' then
    if (select count(*) from tickets where id in ((j->>'from_ticket_id')::uuid, (j->>'to_ticket_id')::uuid) and tenant_id = v_tenant) <> 2 then
      raise exception 'つなぐのは同じ会社のチケットだけ' using errcode = '22023';
    end if;
    return;
  end if;
  if p_table in ('saved_views', 'ticket_imports') then
    if j->>'scope_id' is not null and not exists (select 1 from scopes where id = (j->>'scope_id')::uuid and tenant_id = v_tenant) then
      raise exception 'グループは同じ会社のもの' using errcode = '22023';
    end if;
    return;
  end if;
  if not exists (select 1 from tickets where id = (j->>'ticket_id')::uuid and tenant_id = v_tenant) then
    raise exception '元のチケットと同じ会社の行だけ' using errcode = '22023';
  end if;
  if p_table = 'checks' and not exists (select 1 from test_specs where id = (j->>'test_spec_id')::uuid and ticket_id = (j->>'ticket_id')::uuid) then
    raise exception '検査は元のチケットのテスト仕様の結果' using errcode = '22023';
  end if;
  if p_table = 'ticket_handovers' and j->>'to_scope_id' is not null
     and not exists (select 1 from scopes where id = (j->>'to_scope_id')::uuid and tenant_id = v_tenant) then
    raise exception '渡す先のグループは同じ会社のもの' using errcode = '22023';
  end if;
  return;
end $$;
revoke all on function app.ticket_around_same_tenant_check(text, jsonb) from public;
create or replace function app.ticket_around_same_tenant() returns trigger language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_around_same_tenant_check(tg_table_name, to_jsonb(new));
  return new;
end $$;

-- ナレッジ 4 つの表
create or replace function app.knowledge_same_tenant_check(p_table text, j jsonb) returns void language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := (j->>'tenant_id')::uuid; f record;
begin
  if p_table in ('knowledge_pages', 'knowledge_folders') then
    if not exists (select 1 from scopes where id = (j->>'scope_id')::uuid and tenant_id = v_tenant) then
      raise exception '置き場は同じ会社のグループ' using errcode = '22023';
    end if;
    if (j->>'is_personal')::boolean
       and not exists (select 1 from members m where m.id = (j->>'owner_member_id')::uuid and m.scope_id = (j->>'scope_id')::uuid) then
      raise exception 'KNW_PERSONAL_SCOPE 自分の棚は持ち主の主の所属' using errcode = '22023';
    end if;
  end if;
  if p_table = 'knowledge_folders' then
    if (j->>'parent_folder_id') is not null then
      select * into f from knowledge_folders where id = (j->>'parent_folder_id')::uuid;
      if not found or f.tenant_id <> v_tenant then
        raise exception '親フォルダは同じ会社のフォルダ' using errcode = '22023';
      end if;
      if f.scope_id <> (j->>'scope_id')::uuid or f.is_personal <> (j->>'is_personal')::boolean
         or ((j->>'is_personal')::boolean and f.owner_member_id <> (j->>'owner_member_id')::uuid) then
        raise exception 'KNW_FOLDER_SHELF 親フォルダは同じ棚' using errcode = '22023';
      end if;
    end if;
    return;
  end if;
  if p_table = 'knowledge_pages' then
    if (j->>'parent_page_id') is not null and not exists (select 1 from knowledge_pages where id = (j->>'parent_page_id')::uuid and tenant_id = v_tenant) then
      raise exception '親ページは同じ会社のページ' using errcode = '22023';
    end if;
    if (j->>'archived_to_page_id') is not null and not exists (select 1 from knowledge_pages where id = (j->>'archived_to_page_id')::uuid and tenant_id = v_tenant) then
      raise exception '移し先は同じ会社のページ' using errcode = '22023';
    end if;
    if (j->>'copied_from_page_id') is not null and not exists (select 1 from knowledge_pages where id = (j->>'copied_from_page_id')::uuid and tenant_id = v_tenant) then
      raise exception '写しの元は同じ会社のページ' using errcode = '22023';
    end if;
    if (j->>'folder_id') is not null then
      select * into f from knowledge_folders where id = (j->>'folder_id')::uuid;
      if not found or f.tenant_id <> v_tenant then
        raise exception 'フォルダは同じ会社のフォルダ' using errcode = '22023';
      end if;
      if f.scope_id <> (j->>'scope_id')::uuid or f.is_personal <> (j->>'is_personal')::boolean
         or ((j->>'is_personal')::boolean and f.owner_member_id <> (j->>'owner_member_id')::uuid) then
        raise exception 'KNW_FOLDER_SHELF フォルダは同じ棚' using errcode = '22023';
      end if;
    end if;
    return;
  end if;
  if not exists (select 1 from knowledge_pages where id = coalesce((j->>'page_id')::uuid, (j->>'from_page_id')::uuid) and tenant_id = v_tenant) then
    raise exception '元のページと同じ会社の行だけ' using errcode = '22023';
  end if;
  if p_table = 'knowledge_page_versions' and (j->>'proposed_from_ticket_id') is not null
     and not exists (select 1 from tickets where id = (j->>'proposed_from_ticket_id')::uuid and tenant_id = v_tenant) then
    raise exception '直す案の出どころは同じ会社のチケット' using errcode = '22023';
  end if;
  return;
end $$;
revoke all on function app.knowledge_same_tenant_check(text, jsonb) from public;
create or replace function app.knowledge_same_tenant() returns trigger language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.knowledge_same_tenant_check(tg_table_name, to_jsonb(new));
  return new;
end $$;
