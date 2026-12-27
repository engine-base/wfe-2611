-- 20261227010000 会話ごとに動かす AI（提供元）を持つ（K-1949・Kaname の中のチケット DEV-9・D-083・D-123.1）
--
-- conversations.provider：その会話を動かす提供元（claude＝Claude Code・codex＝Codex）。既定は claude（今までの会話は全部 claude）。
--   続きの id（agent_session_id）は提供元ごとの物なので、仕事が 1 つでも在る会話の提供元は変えない。
-- app.agent_provider_ready(p_member, p_provider) returns boolean：その人の PC で、その提供元が使えるか。
--   claude はいつも true（今までの動きを変えない。使えない訳は Bridge が仕事の結末で返す）。
--   codex は、その人のつないである PC（kind bridge・外していない）の自己診断（sessions.health）に、
--   provider が codex の行が 1 つ以上在り、その行が全部 ok のときだけ true。古い Bridge（行を送らない）は false。
-- app.agent_conversation_provider(p_member, p_conv, p_provider) returns text：会話の提供元を決める。
--   ok（決まった・もう同じ）／invalid（知らない値）／not_found（自分の会話でない・消した）／locked（もう仕事が在る）／not_ready（その PC で使えない）
-- app.agent_conversation_inherit_provider(p_member, p_conv) returns text：送り直しで分かれた会話に、元の会話の提供元を写す（仕事がまだ無いときだけ）。
-- app.bridge_job_provider(p_session, p_job) returns text：Bridge に渡す仕事の提供元。会話の無い仕事は claude。
-- 中に begin／commit を書かない。もう一度当てても誤りにならない形

alter table conversations add column if not exists provider text not null default 'claude';
alter table conversations drop constraint if exists conversations_provider_check;
alter table conversations add constraint conversations_provider_check check (provider in ('claude', 'codex'));

create or replace function app.agent_provider_ready(p_member uuid, p_provider text) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
    when p_provider = 'claude' then true
    when p_provider = 'codex' then exists (
      select 1
        from sessions s
       where s.member_id = p_member and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
         and exists (
           select 1 from jsonb_array_elements(case when jsonb_typeof(s.health) = 'array' then s.health else '[]'::jsonb end) e
            where e->>'provider' = p_provider)
         and not exists (
           select 1 from jsonb_array_elements(case when jsonb_typeof(s.health) = 'array' then s.health else '[]'::jsonb end) e
            where e->>'provider' = p_provider and (e->'ok') is distinct from 'true'::jsonb))
    else false
  end
$$;
revoke all on function app.agent_provider_ready(uuid, text) from public;
grant execute on function app.agent_provider_ready(uuid, text) to kaname_app;

create or replace function app.agent_conversation_provider(p_member uuid, p_conv uuid, p_provider text) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_cur text;
begin
  if p_provider is null or p_provider not in ('claude', 'codex') then return 'invalid'; end if;
  select c.provider into v_cur from conversations c
   where c.id = p_conv and c.owner_member_id = p_member and c.deleted_at is null
     for update;
  if v_cur is null then return 'not_found'; end if;
  if v_cur = p_provider then return 'ok'; end if;
  if exists (select 1 from bridge_jobs j where j.conversation_id = p_conv) then return 'locked'; end if;
  if not app.agent_provider_ready(p_member, p_provider) then return 'not_ready'; end if;
  update conversations set provider = p_provider where id = p_conv;
  return 'ok';
end $$;
revoke all on function app.agent_conversation_provider(uuid, uuid, text) from public;
grant execute on function app.agent_conversation_provider(uuid, uuid, text) to kaname_app;

create or replace function app.agent_conversation_inherit_provider(p_member uuid, p_conv uuid) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v text;
begin
  update conversations c set provider = p.provider
    from conversations p
   where c.id = p_conv and c.owner_member_id = p_member and c.deleted_at is null
     and p.id = c.parent_conversation_id and p.owner_member_id = p_member
     and not exists (select 1 from bridge_jobs j where j.conversation_id = c.id)
  returning c.provider into v;
  return v;
end $$;
revoke all on function app.agent_conversation_inherit_provider(uuid, uuid) from public;
grant execute on function app.agent_conversation_inherit_provider(uuid, uuid) to kaname_app;

create or replace function app.bridge_job_provider(p_session uuid, p_job uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(
    (select c.provider
       from bridge_jobs j
       join sessions s on s.member_id = j.member_id
       join conversations c on c.id = j.conversation_id
      where j.id = p_job and s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null),
    'claude')
$$;
revoke all on function app.bridge_job_provider(uuid, uuid) from public;
grant execute on function app.bridge_job_provider(uuid, uuid) to kaname_app;
