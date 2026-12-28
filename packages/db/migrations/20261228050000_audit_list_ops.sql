-- 20261228050000 運営がしたことを、会社の記録の札「運営がしたこと」で見られるようにする（K-1964・D-128.108）
--   運営の操作は前から app.record_ops_audit が会社の記録（audit_events・actor_role が ops）にも書いている。読む関数 app.audit_list だけを作り直す
--   （引数・返す列・security definer・search_path・grant は前のまま。書く関数・表・札 app.audit_kind は変えない）。
--     ① 運営がした行の札は、操作の名前に関わらず 'ops'（前は 'ops' の絞りがいつも 0 件だった）
--     ② 運営がした行の名前は、運営の会社の人の名前を引く（前は会社の中の人だけを引き、空だった）
--   誰がどの行を見られるかは前のまま（管理者は全部・マネージャーと自分の範囲の人は、見られるチケットの行だけ）

create or replace function app.audit_list(
  p_kind text, p_member uuid, p_ticket uuid, p_from timestamptz, p_to timestamptz,
  p_after_at timestamptz, p_after_id uuid, p_limit int
) returns table (
  id uuid, occurred_at timestamptz, action text, kind text, actor_id uuid, actor_name text,
  target_type text, target_id text, target_label text, payload jsonb
)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_all boolean;
  v_self boolean := false;
  v_scopes uuid[] := '{}'::uuid[];
begin
  if v_tenant is null then
    raise exception '記録を読む権限がありません' using errcode = '42501';
  end if;
  v_all := app.is_admin(v_me);
  if not v_all then
    select coalesce(array_agg(s), '{}'::uuid[]) into v_scopes from app.audit_scopes() s;
    if cardinality(v_scopes) = 0 then
      v_self := app.member_ok() and not app.is_guest_member();
      if not v_self then
        raise exception '記録を読む権限がありません' using errcode = '42501';
      end if;
    end if;
  end if;
  return query
    select e.id, e.occurred_at, e.action, case when e.actor_role = 'ops' then 'ops' else app.audit_kind(e.action) end, e.actor_member_id, am.display_name,
           e.target_type, e.target_id,
           case e.target_type
             when 'tickets' then (select t.number from tickets t where t.tenant_id = v_tenant and t.id::text = e.target_id)
             when 'members' then (select m.display_name from members m where m.tenant_id = v_tenant and m.id::text = e.target_id)
             when 'scopes' then (select sc.name from scopes sc where sc.tenant_id = v_tenant and sc.id::text = e.target_id)
             when 'layers' then (select l.label from layers l where l.tenant_id = v_tenant and l.id::text = e.target_id)
             else null
           end,
           e.payload
      from audit_events e
      left join members am on am.id = e.actor_member_id and (am.tenant_id = v_tenant or (e.actor_role = 'ops' and am.tenant_id = app.ops_tenant_id()))
     where e.tenant_id = v_tenant
       and (p_kind is null or case when e.actor_role = 'ops' then 'ops' else app.audit_kind(e.action) end = p_kind)
       and (p_member is null or e.actor_member_id = p_member)
       and (p_ticket is null or (e.target_type = 'tickets' and e.target_id = p_ticket::text))
       and (p_from is null or e.occurred_at >= p_from)
       and (p_to is null or e.occurred_at < p_to)
       and (p_after_at is null or (e.occurred_at, e.id) < (p_after_at, p_after_id))
       and (
         v_all
         or (v_self and (
               e.actor_member_id = v_me
               or (e.target_type = 'tickets' and exists (
                     select 1 from tickets t
                      where t.tenant_id = v_tenant and t.id::text = e.target_id and app.ticket_visible(t.id)))))
         or (not v_self and e.target_type = 'tickets' and exists (
               select 1 from tickets t
                where t.tenant_id = v_tenant and t.id::text = e.target_id and t.scope_id = any (v_scopes)))
         or (not v_self and exists (
               select 1 from scope_memberships sm
                where sm.tenant_id = v_tenant and sm.member_id = e.actor_member_id and sm.deleted_at is null
                  and sm.scope_id = any (v_scopes)))
         or (not v_self and exists (
               select 1 from members mm
                where mm.tenant_id = v_tenant and mm.id = e.actor_member_id and mm.scope_id = any (v_scopes)))
       )
     order by e.occurred_at desc, e.id desc
     limit greatest(p_limit, 0) + 1;
end $$;
revoke all on function app.audit_list(text, uuid, uuid, timestamptz, timestamptz, timestamptz, uuid, int) from public;
grant execute on function app.audit_list(text, uuid, uuid, timestamptz, timestamptz, timestamptz, uuid, int) to kaname_app;
