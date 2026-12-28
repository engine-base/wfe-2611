-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ledger_record_tickets enable row level security;
alter table ledger_record_tickets force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_record_tickets' and policyname <> all (array['ledger_record_tickets_no_direct']::name[]) loop execute format('drop policy %I on ledger_record_tickets', r.policyname); end loop; end $$;
drop policy if exists ledger_record_tickets_no_direct on ledger_record_tickets;
create policy ledger_record_tickets_no_direct on ledger_record_tickets for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));

alter table ledger_record_guest_shares enable row level security;
alter table ledger_record_guest_shares force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_record_guest_shares' and policyname <> all (array['ledger_record_guest_shares_no_direct']::name[]) loop execute format('drop policy %I on ledger_record_guest_shares', r.policyname); end loop; end $$;
drop policy if exists ledger_record_guest_shares_no_direct on ledger_record_guest_shares;
create policy ledger_record_guest_shares_no_direct on ledger_record_guest_shares for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));

alter table ledger_ai_tasks enable row level security;
alter table ledger_ai_tasks force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ledger_ai_tasks' and policyname <> all (array['ledger_ai_tasks_no_direct']::name[]) loop execute format('drop policy %I on ledger_ai_tasks', r.policyname); end loop; end $$;
drop policy if exists ledger_ai_tasks_no_direct on ledger_ai_tasks;
create policy ledger_ai_tasks_no_direct on ledger_ai_tasks for all using (app.member_ok() AND (false)) with check (app.member_ok() AND (false));
