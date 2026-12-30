-- 台帳の自分のAI の名前を「高本のAI」の形で返す（K-2068・K-2018 の決め）
--   app.ledger_def_board() の ai.name は、部屋の頭（app.clone_me()）の人の呼び名をそのまま返していた。
--   台帳の画面は「<名前>に読ませる」「<名前>が読んでいます」と書くので、AI でなく本人が読む字になっていた。ほかの決まりは今のまま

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
    v_ai := jsonb_build_object('name', (v_clone->>'name') || 'のAI', 'stopped', coalesce(v_stopped, false));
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
