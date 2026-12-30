-- 20261230160000 開く・保存する時に、元のファイル名を返せるようにする（K-2066・関門 C4・D-218）
--   app.attachment_owner：期限つき URL の受け口（GET /api/auth-ext/files/:ref）が持ち主を引く関数に name を足す。ほかの鍵は 20261230110000 の本体のまま。
--     付けたファイル・資料・問い合わせ・ナレッジ＝上げた時の名前／成果物＝題名と版／DPA＝置いた時の名前／請求書＝控えのメールと同じ名前／顔・ロゴ＝null（名前を持たない）
--   もう 1 度当てても壊れない
create or replace function app.attachment_owner(p_ref text) returns jsonb
language sql stable security definer set search_path = public, app as $$
  with hit as (
    select x.tenant_id, x.name
      from (
        select m.tenant_id, null::text as name from members m
         where m.avatar_ref = p_ref and m.deleted_at is null and p_ref like 'tenants/' || m.tenant_id || '/%'
        union all
        select t.id, null::text from tenants t
         where t.logo_ref = p_ref and t.deleted_at is null and p_ref like 'tenants/' || t.id || '/%'
        union all
        select i.tenant_id, '請求書_' || to_char(i.period_start, 'YYYY-MM') || '.pdf' from invoices i
         where i.pdf_ref = p_ref and i.deleted_at is null and i.issued_at is not null
           and p_ref like 'tenants/' || i.tenant_id || '/%'
      ) x
     limit 1
  )
  select coalesce(
    (select jsonb_build_object('tenant_id', a.tenant_id, 'member_id', a.uploaded_by, 'name', a.name)
       from attachments a where a.storage_ref = p_ref and a.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', v.tenant_id, 'member_id', v.owner_member_id,
                               'name', r.title || '_v' || v.version || '.' || r.format_id)
       from artifact_versions v left join artifacts r on r.id = v.artifact_id
      where v.storage_ref = p_ref and v.deleted_at is null limit 1),
    (select jsonb_build_object('tenant_id', d.tenant_id, 'member_id', d.placed_by, 'name', d.file_name)
       from dpa_templates d
      where d.storage_ref = p_ref and d.deleted_at is null and p_ref like 'tenants/' || d.tenant_id || '/%' limit 1),
    (select jsonb_build_object('tenant_id', e.tenant_id, 'member_id', e.actor_member_id, 'actor_from', 'last_sign', 'name', h.name)
       from hit h join audit_events e
         on e.tenant_id = h.tenant_id and e.action = 'object.sign' and e.target_id = p_ref
        and e.actor_member_id is not null
      order by e.created_at desc, e.occurred_at desc
      limit 1))
$$;
grant execute on function app.attachment_owner(text) to kaname_app;
