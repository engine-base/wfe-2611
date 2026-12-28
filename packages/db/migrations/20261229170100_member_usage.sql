-- 20261229170100 メンバーの 1 人の使った量を読む（K-2057・契約の口 getMember の clone.usage・D-213）
--
-- app.member_usage(p_member) returns jsonb：その人の、窓ごとのいちばん新しい値。
--   答えの形は app.my_usage（K-1960）と同じ { "five_hour": { utilization, resets_at, observed_at }, "week": { … } }。値がまだ無い窓は鍵ごと無い。
--   見られるのは app.member_detail と同じ人だけ（members の view）。見る権限が無い・相手が居ない（外した・別の会社）なら {}。
--   読むのは、いまのワークスペースのその人の行だけ。同じログインのほかのワークスペースの行は読まない（会社の区切り）。
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.member_usage(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v jsonb;
begin
  if app.tenant_id() is null or not coalesce(app.admin_can('members', 'view'), false) or app.admin_target(p_member) is null then
    return '{}'::jsonb;
  end if;
  select coalesce(
           jsonb_object_agg(w.window_id,
             jsonb_build_object('utilization', w.utilization, 'resets_at', w.resets_at, 'observed_at', w.observed_at)),
           '{}'::jsonb)
    into v
    from (
      select distinct on (u.window_id) u.window_id, u.utilization, u.resets_at, u.observed_at
        from agent_usage_snapshots u
       where u.tenant_id = app.tenant_id()
         and u.member_id = p_member
         and u.deleted_at is null
         and u.window_id in ('five_hour', 'week')
         and u.utilization is not null
         and u.observed_at is not null
       order by u.window_id, u.observed_at desc, u.id
    ) w;
  return v;
end $$;
revoke all on function app.member_usage(uuid) from public;
grant execute on function app.member_usage(uuid) to kaname_app;
