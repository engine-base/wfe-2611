-- 20261229121000 運営が用意する API の上限の行（鍵 llm_managed）は、読める数でだけ書ける（K-2059・関門 C2・D-205.5）
--   app.plan_quotas_ok(jsonb)：その鍵の行の数が 1〜99999 の整数でなければ偽（20261229120000_ops_llm_no_metered.sql の形に 1 つの条件を足す）。
--   読む側の app.plan_llm_limit_of は、範囲の外の数・数なしを「上限なし」と読む。書けてしまうと、付けたつもりの上限が効かず止まらない。
--   範囲はここに書かず、読む側の関数に 1 行だけの形を渡して確かめる（書ける値と読める値がずれない）。
--   在る行・列・表は 1 つも変えない。もう 1 度当てても壊れない
create or replace function app.plan_quotas_ok(p jsonb) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 20 then false
    else not exists (
           select 1 from jsonb_array_elements(p) e
            where case
              when jsonb_typeof(e) <> 'object' then true
              else exists (select 1 from jsonb_object_keys(e) k where k not in ('key', 'label', 'amount', 'unit', 'note'))
                or coalesce(jsonb_typeof(e -> 'key'), '') <> 'string'
                or (e ->> 'key') !~ '^[a-z][a-z0-9_]{0,39}$'
                or app.plan_quota_retired(e ->> 'key')
                or (e ->> 'key' = 'llm_managed'
                    and app.plan_llm_limit_of(jsonb_build_object('quotas', jsonb_build_array(e))) is null)
                or coalesce(jsonb_typeof(e -> 'label'), '') <> 'string'
                or btrim(e ->> 'label') = '' or char_length(e ->> 'label') > 40
                or coalesce(jsonb_typeof(e -> 'amount'), 'null') not in ('null', 'number')
                or (jsonb_typeof(e -> 'amount') = 'number'
                    and ((e ->> 'amount') !~ '^[0-9]{1,10}$' or (e ->> 'amount')::numeric > 2000000000))
                or coalesce(jsonb_typeof(e -> 'unit'), 'string') <> 'string'
                or char_length(coalesce(e ->> 'unit', '')) > 20
                or coalesce(jsonb_typeof(e -> 'note'), 'string') <> 'string'
                or char_length(coalesce(e ->> 'note', '')) > 200
                or (coalesce(jsonb_typeof(e -> 'amount'), 'null') = 'null' and btrim(coalesce(e ->> 'note', '')) = '')
              end)
      and (select count(*) = count(distinct x ->> 'key') and count(*) = count(distinct btrim(x ->> 'label'))
             from jsonb_array_elements(p) x)
  end
$$;
revoke all on function app.plan_quotas_ok(jsonb) from public;
-- 形の確かめは呼び手（kaname_app）の権限で動くので、中で呼ぶ 2 つも実行できるようにする（どちらも表を読まない計算だけ）
grant execute on function app.plan_quota_retired(text), app.plan_llm_limit_of(jsonb) to kaname_app;

insert into app.schema_migrations (name) values ('20261229121000_plan_managed_limit.sql') on conflict do nothing;
