-- 20261227020000 人ごとの AI との連携（K-1950・Kaname の中のチケット DEV-9・公式のログインの口 Sign in with ChatGPT）
--
-- app.ai_links：人ごと・提供元ごとの連携（今の提供元は chatgpt だけ）。token そのものは置かない（預け先 C8 の参照 secret_ref だけ）。
--   アプリの役は直に触れない（前例 app.scope_favorites）。人の行が消えれば一緒に消える。
-- app.ai_link_attempts：連携の途中（ブラウザで許すのを待つ間）の state・verifier（PKCE）・nonce。短い寿命で、使ったら消す。
-- 関数（security definer・public から外し kaname_app に渡す）。誰の物かは引数の人（口がログイン中の人を渡す）で決める：
--   app.ai_link_begin(人, 提供元, state, verifier, nonce, 寿命の秒) → text  ok／invalid（知らない提供元・形が違う・人が無い）
--     その人の同じ提供元の前の途中と、期限の切れた途中を消してから 1 行置く
--   app.ai_link_take(人, state) → jsonb  { provider, verifier, nonce }／{ error: 'not_found' }（無い・ほかの人の物）／{ error: 'expired' }
--     読んだ行は消す（同じ state は 2 回使えない）
--   app.ai_link_save(人, 提供元, 相手の側の本人の id, 許しの範囲, 預け先の参照) → jsonb  { old_ref }（前の参照。無ければ null）／{ error: 'invalid' }
--   app.ai_link_remove(人, 提供元) → jsonb  { secret_ref }／{ error: 'not_found' }。途中の行も消す
--   app.ai_link_list(人) → jsonb の並び  [{ provider, state: 'linked'|'waiting', linked_at }]（連携済みが在る提供元は途中を出さない）
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形

create table if not exists app.ai_links (
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id) on delete cascade,
  provider text not null,
  subject text not null,
  scopes text not null default '',
  secret_ref text not null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (member_id, provider),
  constraint ai_links_provider_check check (provider in ('chatgpt'))
);
revoke all on app.ai_links from kaname_app;

create table if not exists app.ai_link_attempts (
  state text primary key,
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id) on delete cascade,
  provider text not null,
  verifier text not null,
  nonce text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint ai_link_attempts_provider_check check (provider in ('chatgpt'))
);
create index if not exists ai_link_attempts_member_idx on app.ai_link_attempts (member_id, provider);
revoke all on app.ai_link_attempts from kaname_app;

create or replace function app.ai_link_begin(
  p_member uuid, p_provider text, p_state text, p_verifier text, p_nonce text, p_ttl_sec integer
) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid;
begin
  if p_provider is null or p_provider not in ('chatgpt') then return 'invalid'; end if;
  if p_state is null or length(p_state) < 32 or length(p_state) > 200
     or p_verifier is null or length(p_verifier) < 43 or length(p_verifier) > 128
     or p_nonce is null or length(p_nonce) < 16 or length(p_nonce) > 200
     or p_ttl_sec is null or p_ttl_sec < 1 or p_ttl_sec > 3600 then
    return 'invalid';
  end if;
  select m.tenant_id into v_tenant from members m where m.id = p_member and m.deleted_at is null;
  if v_tenant is null then return 'invalid'; end if;
  delete from app.ai_link_attempts a
   where (a.member_id = p_member and a.provider = p_provider) or a.expires_at <= now();
  insert into app.ai_link_attempts (state, tenant_id, member_id, provider, verifier, nonce, expires_at)
  values (p_state, v_tenant, p_member, p_provider, p_verifier, p_nonce, now() + make_interval(secs => p_ttl_sec));
  return 'ok';
end $$;
revoke all on function app.ai_link_begin(uuid, text, text, text, text, integer) from public;
grant execute on function app.ai_link_begin(uuid, text, text, text, text, integer) to kaname_app;

create or replace function app.ai_link_take(p_member uuid, p_state text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v app.ai_link_attempts%rowtype;
begin
  if p_member is null or p_state is null then return jsonb_build_object('error', 'not_found'); end if;
  delete from app.ai_link_attempts a
   where a.state = p_state and a.member_id = p_member
  returning a.* into v;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v.expires_at <= now() then return jsonb_build_object('error', 'expired'); end if;
  return jsonb_build_object('provider', v.provider, 'verifier', v.verifier, 'nonce', v.nonce);
end $$;
revoke all on function app.ai_link_take(uuid, text) from public;
grant execute on function app.ai_link_take(uuid, text) to kaname_app;

create or replace function app.ai_link_save(
  p_member uuid, p_provider text, p_subject text, p_scopes text, p_secret_ref text
) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid;
  v_old text;
begin
  if p_provider is null or p_provider not in ('chatgpt')
     or p_subject is null or length(btrim(p_subject)) = 0 or length(p_subject) > 400
     or p_secret_ref is null or length(btrim(p_secret_ref)) = 0 then
    return jsonb_build_object('error', 'invalid');
  end if;
  select m.tenant_id into v_tenant from members m where m.id = p_member and m.deleted_at is null;
  if v_tenant is null then return jsonb_build_object('error', 'invalid'); end if;
  select l.secret_ref into v_old from app.ai_links l
   where l.member_id = p_member and l.provider = p_provider for update;
  insert into app.ai_links (tenant_id, member_id, provider, subject, scopes, secret_ref)
  values (v_tenant, p_member, p_provider, p_subject, coalesce(p_scopes, ''), p_secret_ref)
  on conflict (member_id, provider) do update
     set tenant_id = excluded.tenant_id, subject = excluded.subject, scopes = excluded.scopes,
         secret_ref = excluded.secret_ref, linked_at = now(), updated_at = now();
  delete from app.ai_link_attempts a where a.member_id = p_member and a.provider = p_provider;
  return jsonb_build_object('old_ref', v_old);
end $$;
revoke all on function app.ai_link_save(uuid, text, text, text, text) from public;
grant execute on function app.ai_link_save(uuid, text, text, text, text) to kaname_app;

create or replace function app.ai_link_remove(p_member uuid, p_provider text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_ref text;
begin
  delete from app.ai_link_attempts a where a.member_id = p_member and a.provider = p_provider;
  delete from app.ai_links l
   where l.member_id = p_member and l.provider = p_provider
  returning l.secret_ref into v_ref;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('secret_ref', v_ref);
end $$;
revoke all on function app.ai_link_remove(uuid, text) from public;
grant execute on function app.ai_link_remove(uuid, text) to kaname_app;

create or replace function app.ai_link_list(p_member uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(x.v order by x.provider), '[]'::jsonb)
    from (
      select l.provider,
             jsonb_build_object('provider', l.provider, 'state', 'linked', 'linked_at', l.linked_at) as v
        from app.ai_links l
       where l.member_id = p_member
      union all
      select a.provider,
             jsonb_build_object('provider', a.provider, 'state', 'waiting', 'linked_at', null) as v
        from app.ai_link_attempts a
       where a.member_id = p_member and a.expires_at > now()
         and not exists (select 1 from app.ai_links l where l.member_id = p_member and l.provider = a.provider)
    ) x
$$;
revoke all on function app.ai_link_list(uuid) from public;
grant execute on function app.ai_link_list(uuid) to kaname_app;
