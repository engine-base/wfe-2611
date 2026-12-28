-- 20261228220000 運営の記録を、全部のワークスペースをまたいで読む（K-2033・関門 C2・D-042・D-074.4・D-075.6・D-200.16）
--   ① app.ops_audit_action_label：操作の字。前からの字は 20261228202600_ops_disclosure_base.sql のまま、無かった字を足す
--   ② app.security_event_label・app.security_event_handled：セキュリティの出来事の字と手当て
--   ③ app.ops_audit_read(区画, 続きの時刻, 続きの id, 行の数)：運営の記録・セキュリティの出来事・運営の人 を読む（口 listOpsAudit）
--   顧客のデータの中身は出さない：payload は対象の名前・理由・上限の前と後だけ、security_events は detail・ip_region を返さない
--   新しい端末からのログインは security_events に無く、本人への通知（security.new_device・0083）の行から読む。もう 1 度当てても壊れない
create index if not exists ops_audit_events_time_idx on ops_audit_events (occurred_at desc, id desc);
create index if not exists security_events_time_idx on security_events (occurred_at desc, id desc);
create index if not exists notifications_new_device_idx on notifications (created_at desc, id desc)
  where event_kind_id = 'security.new_device';

-- ① 操作の字
create or replace function app.ops_audit_action_label(p_action text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_action
    when 'peek.open' then '中を見た'
    when 'peek.close' then '中を見るのを閉じた'
    when 'peek.list' then '中の一覧を見た'
    when 'peek.read' then '中の 1 件を開いた'
    when 'workspace.stop_scheduled' then '止める日を決めた'
    when 'workspace.stop' then '止めた'
    when 'workspace.resume' then '再開した'
    when 'verification.resend' then '本人確認のメールを送り直した'
    when 'plan.change' then '代わりにプランを変えた'
    when 'invoice.issue' then '請求書を出した'
    when 'payment.record' then '入金を記録した'
    when 'notice.send' then 'お知らせを送った'
    when 'inquiry.take' then '問い合わせの担当を取った'
    when 'inquiry.release' then '問い合わせの担当を外した'
    when 'inquiry.done' then '問い合わせを済みにした'
    when 'inquiry.reopen' then '問い合わせを開き直した'
    when 'inquiry.later' then '問い合わせを後でにした'
    when 'inquiry.reply' then '問い合わせに返した'
    when 'inquiry.note' then '社内メモを書いた'
    when 'invoice.overdue_notice' then '期限を過ぎた知らせを出した'
    when 'pwned.acknowledge' then '照合が使えなかった登録を確かめた'
    when 'llm.limit_set' then 'AI の使用量の上限を変えた'
    when 'llm.limit_reset' then 'AI の使用量の上限をプランの値に戻した'
    when 'llm.permit_allow' then '運営のキーを許可した'
    when 'llm.permit_stop' then '運営のキーの許可を止めた'
    when 'disclosure.publish' then '開示資料の版を出した'
    when 'disclosure.revert' then '開示資料を前の版に戻した'
    when 'subprocessor.add' then 'サブプロセッサを足した'
    when 'notice.create' then 'お知らせの下書きを作った'
    when 'notice.update' then 'お知らせを直した'
    when 'notice.publish' then 'お知らせを出した'
    when 'notice.incident_update' then '止まっている事の続きを知らせた'
    when 'plan.add' then '新しいプランの案を作った'
    when 'plan.propose' then 'プランを変える案を作った'
    when 'plan.update' then 'プランの案を直した'
    when 'plan.submit' then 'プランの案を出した'
    when 'plan.return' then 'プランの案を差し戻した'
    when 'plan.decide' then 'プランの案を決めた'
    when 'plan.recommend' then 'おすすめのプランを変えた'
    when 'ops_member.add' then '運営の人を足した'
    when 'ops_member.caps' then '運営の人のできることを変えた'
    when 'ops_member.remove' then '運営の人を外した'
    when 'invoice_template.update' then '請求書の雛形を直した'
    when 'mcp.plan_caps' then 'Claude から使える物をプランごとに変えた'
    when 'template.release' then 'ひな形の版を出した'
    when 'skill.create' then 'スキルを作った'
    when 'skill.release' then 'スキルの版を出した'
    when 'skill.deal' then 'スキルを配る先を変えた'
    when 'pwned.acknowledge_pending' then '登録の途中の照合を確かめた'
    when 'catalog.create' then '配るものを作った'
    when 'catalog.edit' then '配るものを直した'
    when 'catalog.release' then '配るものの版を出した'
    when 'catalog.start' then '配るものを使えるようにした'
    when 'catalog.stop' then '配るものを止めた'
    when 'catalog.tags' then '配るもののタグを変えた'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;

-- ② 出来事の字と手当て。決まっていない種類も隠さず出す
create or replace function app.security_event_label(p_kind text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_kind
    when 'login_locked' then 'ログインに続けて失敗'
    when 'login_code_locked' then '確かめの番号に続けて失敗'
    when 'new_device' then 'いつもと違う端末からのログイン'
    when 'passkey_counter_rollback' then '写しの疑いが在るパスキー'
    when 'pwned_check_unavailable' then '漏れたパスワードの照合が使えない間の登録'
    when 'password_changed' then 'パスワードを変えた'
    when 'password_set' then 'パスワードを付けた'
    when 'password_reset_done' then 'パスワードを作り直した'
    when 'email_changed' then 'ログインのメールを変えた'
    when 'passkey_added' then 'パスキーを足した'
    when 'passkey_removed' then 'パスキーを外した'
    when 'two_factor_enabled' then '2 段階のログインを付けた'
    when 'two_factor_disabled' then '2 段階のログインを外した'
    when 'backup_codes_regenerated' then '予備の番号を作り直した'
    when 'admin_recovery_requested' then '管理者がログインの手助けを頼んだ'
    when 'admin_recovery_send_failed' then 'ログインの手助けのメールを送れなかった'
    when 'sessions_revoked' then 'ログイン中の端末をログアウトさせた'
    when 'device_removed' then 'つないだ PC を外した'
    when 'ai_token_reuse' then '使い終わった AI の接続の鍵が使われた'
    when 'ai_disconnected' then 'AI の接続を切った'
    else 'その他の安全の出来事'
  end
$$;
revoke all on function app.security_event_label(text) from public;

create or replace function app.security_event_handled(p_kind text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_kind
    when 'login_locked' then 'ログインをしばらく止めた（自動）'
    when 'login_code_locked' then 'ログインをしばらく止めた（自動）'
    when 'new_device' then '本人に知らせた（自動）'
    when 'passkey_counter_rollback' then 'そのログインを断った（自動）'
    when 'pwned_check_unavailable' then '運営が本人に確かめる'
    when 'password_changed' then '本人が変えた'
    when 'password_set' then '本人が付けた'
    when 'password_reset_done' then '本人がメールから作り直した'
    when 'email_changed' then '本人が変えた'
    when 'passkey_added' then '本人が足した'
    when 'passkey_removed' then '本人が外した'
    when 'two_factor_enabled' then '本人が付けた'
    when 'two_factor_disabled' then '本人が外した'
    when 'backup_codes_regenerated' then '前の番号は使えなくした（自動）'
    when 'admin_recovery_requested' then '記録に残した'
    when 'admin_recovery_send_failed' then '記録に残した'
    when 'sessions_revoked' then 'その端末のログインを切った'
    when 'device_removed' then 'その PC の鍵を使えなくした'
    when 'ai_token_reuse' then 'その接続を切った（自動）'
    when 'ai_disconnected' then 'その接続の鍵を使えなくした'
    else '記録に残した'
  end
$$;
revoke all on function app.security_event_handled(text) from public;

-- ③ 読む。p_part が log・security ならその区画だけ、null なら 3 つとも。続きの鍵は（時刻, id）で、区画を指した時だけ使う
create or replace function app.ops_audit_read(p_part text, p_after_at timestamptz, p_after_id uuid, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  -- 数が多いだけで手当ての要らない物（ふつうのログイン・1 回だけの失敗・参加）は出さない。続けて失敗して止めた時に 1 行出る
  v_quiet text[] := array['login_succeeded', 'login_failed', 'login_code_failed', 'company_created', 'invitation_accepted', 'member_restored', 'bridge_connected', 'ai_connected', 'two_factor_started', 'password_reset_requested', 'password_change_failed', 'pwned_check_acknowledged'];
  v_titles boolean;
  v_logs jsonb := '[]'::jsonb;
  v_logs_next jsonb;
  v_logs_total bigint := 0;
  v_sec jsonb := '[]'::jsonb;
  v_sec_next jsonb;
  v_waiting bigint := 0;
  v_people jsonb := '[]'::jsonb;
begin
  perform app.ops_require('any');
  if p_part is not null and p_part not in ('log', 'security') then
    raise exception '知らない区画' using errcode = 'invalid_parameter_value';
  end if;
  if (p_after_at is null) <> (p_after_id is null) or (p_after_at is not null and p_part is null) then
    raise exception '続きの鍵の形が違う' using errcode = 'invalid_parameter_value';
  end if;
  -- 問い合わせの題はお客さんが書いた字なので、問い合わせを持つ人にだけ出す
  v_titles := exists (select 1 from ops_members o
                       where o.member_id = app.user_id() and o.revoked_at is null and o.deleted_at is null and 'inquiry' = any(o.caps));

  if p_part is null or p_part = 'log' then
    select count(*) into v_logs_total from ops_audit_events a where a.deleted_at is null;
    with r as (
      select a.id, a.occurred_at, a.action, a.payload, a.ops_member_id, a.target_tenant_id,
             row_number() over (order by a.occurred_at desc, a.id desc) as n
        from ops_audit_events a
       where a.deleted_at is null and (p_after_at is null or (a.occurred_at, a.id) < (p_after_at, p_after_id))
       order by a.occurred_at desc, a.id desc
       limit v_limit + 1
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id,
             'at', to_char(date_trunc('milliseconds', r.occurred_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'actor_name', m.display_name,
             'workspace_id', case when r.target_tenant_id <> v_ops then r.target_tenant_id end,
             'workspace_name', case when r.target_tenant_id <> v_ops then t.name end,
             'workspace_open', r.target_tenant_id <> v_ops and t.deleted_at is null and t.half_made_at is null,
             'action', r.action,
             'action_label', app.ops_audit_action_label(r.action),
             'target_label', case when r.action not like 'inquiry.%' or v_titles then r.payload ->> 'target_label' end,
             'reason', r.payload ->> 'reason',
             'from_man', case when jsonb_typeof(r.payload -> 'from_man') = 'number' then r.payload -> 'from_man' end,
             'to_man', case when jsonb_typeof(r.payload -> 'to_man') = 'number' then r.payload -> 'to_man' end)
             order by r.n) filter (where r.n <= v_limit), '[]'::jsonb),
           case when count(*) > v_limit then
             (jsonb_agg(jsonb_build_object(
                'at', to_char(r.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'id', r.id)) filter (where r.n = v_limit)) -> 0 end
      into v_logs, v_logs_next
      from r
      join tenants t on t.id = r.target_tenant_id
      left join members m on m.id = r.ops_member_id;
  end if;

  if p_part is null or p_part = 'security' then
    select count(*) into v_waiting
      from security_events e
     where e.kind_id = 'pwned_check_unavailable' and e.deleted_at is null
       and not exists (select 1 from security_events k
                        where k.tenant_id = e.tenant_id and k.kind_id = 'pwned_check_acknowledged' and k.occurred_at >= e.occurred_at);
    with r as (
      select x.*, row_number() over (order by x.at desc, x.id desc) as n
        from (
          (select e.id, e.occurred_at as at, e.kind_id as kind, e.tenant_id, e.member_id
             from security_events e
            where e.deleted_at is null and e.kind_id <> all (v_quiet)
              and (p_after_at is null or (e.occurred_at, e.id) < (p_after_at, p_after_id))
            order by e.occurred_at desc, e.id desc limit v_limit + 1)
          union all
          (select d.id, d.created_at, 'new_device', d.tenant_id, d.member_id
             from notifications d
            where d.event_kind_id = 'security.new_device'
              and (p_after_at is null or (d.created_at, d.id) < (p_after_at, p_after_id))
            order by d.created_at desc, d.id desc limit v_limit + 1)
        ) x
       order by x.at desc, x.id desc
       limit v_limit + 1
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', r.id,
             'at', to_char(date_trunc('milliseconds', r.at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'kind', r.kind,
             'label', app.security_event_label(r.kind),
             'workspace_id', case when r.tenant_id <> v_ops then r.tenant_id end,
             'workspace_name', case when r.tenant_id <> v_ops then t.name end,
             'workspace_open', r.tenant_id <> v_ops and t.deleted_at is null and t.half_made_at is null,
             'person_name', m.display_name,
             'handled', app.security_event_handled(r.kind),
             'state', case when r.kind = 'pwned_check_unavailable'
                            and not exists (select 1 from security_events k
                                             where k.tenant_id = r.tenant_id and k.kind_id = 'pwned_check_acknowledged' and k.occurred_at >= r.at)
                           then 'waiting' else 'done' end)
             order by r.n) filter (where r.n <= v_limit), '[]'::jsonb),
           case when count(*) > v_limit then
             (jsonb_agg(jsonb_build_object(
                'at', to_char(r.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'id', r.id)) filter (where r.n = v_limit)) -> 0 end
      into v_sec, v_sec_next
      from r
      join tenants t on t.id = r.tenant_id
      left join members m on m.id = r.member_id;
  end if;

  if p_part is null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'member_id', m.id,
             'name', m.display_name,
             'caps', to_jsonb(coalesce(o.caps, '{}'::text[])),
             'is_self', m.id = app.user_id()) order by o.created_at, o.id), '[]'::jsonb)
      into v_people
      from ops_members o
      join members m on m.id = o.member_id
     where o.revoked_at is null and o.deleted_at is null;
  end if;

  return jsonb_build_object(
    'logs', v_logs, 'logs_total', v_logs_total, 'logs_next', v_logs_next,
    'security', v_sec, 'security_waiting', v_waiting, 'security_next', v_sec_next,
    'people', v_people);
end $$;
revoke all on function app.ops_audit_read(text, timestamptz, uuid, integer) from public;
grant execute on function app.ops_audit_read(text, timestamptz, uuid, integer) to kaname_app;

insert into app.schema_migrations (name) values ('20261228220000_ops_audit_read.sql') on conflict do nothing;
