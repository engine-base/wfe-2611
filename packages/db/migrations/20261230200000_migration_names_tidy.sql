-- K-2072：適用の記録（app.schema_migrations）から、.sql の抜けた名前の行を 3 つだけ消す。
-- 台帳の migration 3 本が、自分の名前を .sql 抜きで書いていた。正しい名前の行は適用の台本が別に書くので、消すのは余分な行だけ。
-- staging の健康診断が「手元に無い migration」と見て止まる元だった。何度流しても同じ。
delete from app.schema_migrations
 where name in (
   '20261228201900_ledger_records_ops',
   '20261228201901_ledger_records_ai',
   '20261228201902_ledger_records_links'
 );
