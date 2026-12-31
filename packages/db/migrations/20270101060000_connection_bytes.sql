-- K-2072：今の接続が持つメモリの合計（バイト）を返す。口のプールが、太った接続を閉じる時に使う（packages/db/src/backend-limit.ts）。
-- 元の関数は監視の役（pg_read_all_stats）にしか許されていないので、持ち主の権限で読む。
-- 返すのは合計の数 1 つだけ。文の字・人の情報・ほかの接続の事は返さない。引数は無い。閉じる力もここには持たせない。
-- 持ち主が読めない置き場では 42501 で断られ、口は作ってからの長さだけで閉じる。
create or replace function app.connection_bytes() returns bigint
language sql volatile security definer set search_path = pg_catalog, pg_temp as $$
  select sum(total_bytes)::bigint from pg_catalog.pg_get_backend_memory_contexts()
$$;
revoke all on function app.connection_bytes() from public;
grant execute on function app.connection_bytes() to kaname_app;

-- 認証の接続（kaname_auth）は schema app に入れない（境界 B2）。同じ物を認証の schema に置く
create or replace function kaname_auth.connection_bytes() returns bigint
language sql volatile security definer set search_path = pg_catalog, pg_temp as $$
  select sum(total_bytes)::bigint from pg_catalog.pg_get_backend_memory_contexts()
$$;
revoke all on function kaname_auth.connection_bytes() from public;
grant execute on function kaname_auth.connection_bytes() to kaname_auth;
