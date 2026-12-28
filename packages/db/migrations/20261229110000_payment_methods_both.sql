-- 20261229110000 支払い方法を、カード払いと請求書払いの両方にする（K-2043・D-206・関門 C2・C7）
--   ① 設定の表 app.payment_settings（猶予の日数・引き落としの日・1 回に始める件数・やり直すまでの分。関数は数を字で持たない）
--   ② payment_methods：1 社に生きた行は 1 つ。kind_id は card か invoice。行が無ければ請求書払い。持つのは決済の会社の参照・ブランド・下 4 桁・期限だけ
--   ③ invoices：カードの引き落としの進み card_state（queued → charging → paid／failed。null は振込で払う請求書）と決済の会社の請求書の参照
--      カードの会社の請求書は、作った時に引き金が queued にする（まとめて出す関数は変えない）
--   ④ billing_events・payments：同じ出来事・同じ支払いを 2 回書かない（一意の索引）
--   ⑤ 会社の人の関数：payment_customer・payment_customer_save・payment_card_save・payment_card_open・payment_card_remove
--   ⑥ 運営の関数：ops_card_charge_claim（取る）・ops_card_charge_result（始められたか）
--   ⑦ 決済の会社からの知らせ（webhook・会社の文脈なし）：payment_event_apply。署名は受け口が先に確かめる
--   ⑧ 請求書のメールの宛先 ops_invoice_mail_targets にカードの会社かを足す。読む関数 billing_get・ops_workspace_billing・billing_invoice_row に支払い方法を足し、ops_payment_record は引き落とす請求書への振込の記録を断る
--   決済の会社の呼び出しは packages/billing だけ（ここは参照を持つだけ）。もう 1 度当てても壊れない

-- ---------------------------------------------------------------- ① 設定の表（会社をまたぐ運営の値。アプリの役は直に触れない）
create table if not exists app.payment_settings (
  key text primary key,
  value integer check (value is null or value > 0),
  label text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint payment_settings_charge_day_ck check (key <> 'charge_day' or value is null or value <= 28)
);
revoke all on table app.payment_settings from public;
revoke all on table app.payment_settings from kaname_app;
insert into app.payment_settings (key, value, label) values
  ('grace_days', 7, '引き落とせなかった後、直してもらうまでの日数'),
  ('charge_day', null, '引き落としの日（1〜28。空なら請求書を出した日）'),
  ('charge_batch', 50, '1 回に始める引き落としの件数'),
  ('retry_minutes', 15, '始める途中で止まった引き落としを、やり直すまでの分')
on conflict (key) do nothing;

-- 設定を読む。行が無ければ止める（黙って既定の数に倒さない）。空を許すのは引き落としの日だけ
create or replace function app.payment_setting(p_key text) returns integer
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v app.payment_settings%rowtype;
begin
  select * into v from app.payment_settings s where s.key = p_key;
  if v.key is null or (v.value is null and p_key <> 'charge_day') then
    raise exception '支払いの設定の行が無い: %', p_key using errcode = 'P0002';
  end if;
  return v.value;
end $$;
revoke all on function app.payment_setting(text) from public;

-- ---------------------------------------------------------------- ② 支払い方法
alter table payment_methods add column if not exists stripe_method_ref text;
alter table payment_methods drop constraint if exists payment_methods_kind_ck;
alter table payment_methods add constraint payment_methods_kind_ck check (kind_id in ('card', 'invoice'));
alter table payment_methods drop constraint if exists payment_methods_card_ck;
alter table payment_methods add constraint payment_methods_card_ck
  check (kind_id <> 'card' or (stripe_customer_ref is not null and stripe_method_ref is not null and last4 ~ '^[0-9]{4}$'));
create unique index if not exists payment_methods_live_uq on payment_methods (tenant_id) where deleted_at is null;
create unique index if not exists payment_methods_customer_uq on payment_methods (stripe_customer_ref) where stripe_customer_ref is not null;

-- ---------------------------------------------------------------- ③ 請求書の引き落としの進み
alter table invoices add column if not exists stripe_invoice_ref text;
alter table invoices add column if not exists card_state text;
alter table invoices add column if not exists card_tried_at timestamptz;
alter table invoices add column if not exists card_started_at timestamptz;
alter table invoices add column if not exists card_failed_at timestamptz;
alter table invoices add column if not exists card_grace_until date;
alter table invoices drop constraint if exists invoices_card_state_ck;
alter table invoices add constraint invoices_card_state_ck check (card_state in ('queued', 'charging', 'paid', 'failed'));
create unique index if not exists invoices_stripe_ref_uq on invoices (stripe_invoice_ref) where stripe_invoice_ref is not null;
create index if not exists invoices_card_open_idx on invoices (card_state, card_tried_at) where card_state in ('queued', 'charging', 'failed');

create or replace function app.invoice_card_queue() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.issued_at is not null and new.card_state is null and coalesce(new.amount, 0) > 0
     and new.status_id is distinct from 'paid'
     and exists (select 1 from payment_methods m
                  where m.tenant_id = new.tenant_id and m.kind_id = 'card' and m.deleted_at is null) then
    new.card_state := 'queued';
  end if;
  return new;
end $$;
revoke all on function app.invoice_card_queue() from public;
drop trigger if exists invoices_card_queue on invoices;
create trigger invoices_card_queue before insert on invoices for each row execute function app.invoice_card_queue();

-- ---------------------------------------------------------------- ④ 2 回書かない
alter table payments add column if not exists stripe_payment_ref text;
create unique index if not exists payments_stripe_ref_uq on payments (stripe_payment_ref) where stripe_payment_ref is not null;
create unique index if not exists billing_events_stripe_ref_uq on billing_events (stripe_event_ref) where stripe_event_ref is not null;

-- ---------------------------------------------------------------- 支払い方法の今（中から呼ぶだけ）
--   { method, card { brand, last4, expires_on } か null, problem { count, amount_total, month, deadline } か null, transfer_due, charge_day }
--   transfer_due＝振込で払う、まだ払われていない請求書が残っている
create or replace function app.payment_view(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'method', coalesce((select m.kind_id from payment_methods m where m.tenant_id = p_tenant and m.deleted_at is null), 'invoice'),
    'card', (select jsonb_build_object('brand', coalesce(m.brand, ''), 'last4', m.last4, 'expires_on', to_char(m.expires_on, 'YYYY-MM-DD'))
               from payment_methods m where m.tenant_id = p_tenant and m.deleted_at is null and m.kind_id = 'card'),
    'problem', (select case when count(*) = 0 then null
                            else jsonb_build_object('count', count(*), 'amount_total', round(sum(i.amount))::bigint,
                                                    'month', to_char(min(i.period_start), 'YYYY-MM'),
                                                    'deadline', to_char(min(i.card_grace_until), 'YYYY-MM-DD')) end
                  from invoices i where i.tenant_id = p_tenant and i.deleted_at is null and i.card_state = 'failed'),
    'transfer_due', exists (select 1 from invoices i
                             where i.tenant_id = p_tenant and i.deleted_at is null and i.issued_at is not null
                               and i.card_state is null and i.status_id is distinct from 'paid' and coalesce(i.amount, 0) > 0),
    'charge_day', app.payment_setting('charge_day'))
$$;
revoke all on function app.payment_view(uuid) from public;

-- ---------------------------------------------------------------- ⑤ 会社の人（「プランと支払い」の権限を持つ人だけ）
create or replace function app.payment_allowed() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select app.tenant_id() is not null and app.member_ok() and coalesce(has_permission(app.user_id(), 'tenants', null, 'billing'), false)
$$;
revoke all on function app.payment_allowed() from public;

-- 決済の会社の顧客の参照（まだ無ければ null）と、作る時に渡す名前とメール
create or replace function app.payment_customer() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id();
begin
  if not app.payment_allowed() then return jsonb_build_object('error', 'forbidden'); end if;
  return jsonb_build_object('data', (
    select jsonb_build_object(
             'customer', (select m.stripe_customer_ref from payment_methods m where m.tenant_id = v_tenant and m.deleted_at is null),
             'name', coalesce(nullif(t.billing_contact->>'company', ''), t.name),
             'email', nullif(t.billing_contact->>'email', ''))
      from tenants t where t.id = v_tenant));
end $$;

-- 顧客の参照を残す。同時に 2 人が始めたら先に残した方を返す（その方を使う）
create or replace function app.payment_customer_save(p_customer text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_ref text;
begin
  if not app.payment_allowed() then return jsonb_build_object('error', 'forbidden'); end if;
  if coalesce(btrim(p_customer), '') = '' then raise exception '顧客の参照が空' using errcode = 'invalid_parameter_value'; end if;
  perform 1 from tenants where id = v_tenant for update;
  insert into payment_methods (tenant_id, kind_id, stripe_customer_ref, created_by, updated_by)
  values (v_tenant, 'invoice', p_customer, app.user_id(), app.user_id())
  on conflict (tenant_id) where deleted_at is null
  do update set stripe_customer_ref = coalesce(payment_methods.stripe_customer_ref, excluded.stripe_customer_ref), updated_by = app.user_id()
  returning stripe_customer_ref into v_ref;
  return jsonb_build_object('data', jsonb_build_object('customer', v_ref));
end $$;

-- カードにする。前のカードの参照（外すため）と、引き落とせていない請求書（新しいカードでやり直すため）を返す
create or replace function app.payment_card_save(p_customer text, p_method text, p_brand text, p_last4 text, p_expires date) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_row payment_methods%rowtype;
begin
  if not app.payment_allowed() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into v_row from payment_methods where tenant_id = v_tenant and deleted_at is null for update;
  if v_row.id is null or v_row.stripe_customer_ref is distinct from p_customer then
    return jsonb_build_object('error', 'mismatch');
  end if;
  update payment_methods
     set kind_id = 'card', stripe_method_ref = p_method, brand = p_brand, last4 = p_last4, expires_on = p_expires,
         registered_at = now(), updated_by = app.user_id()
   where id = v_row.id;
  if v_row.kind_id is distinct from 'card' or v_row.stripe_method_ref is distinct from p_method then
    perform app.record_audit('payment.card_save', 'payment_methods', v_row.id::text, 'C7',
                             jsonb_build_object('target_label', format('カード %s ···· %s', coalesce(p_brand, ''), p_last4)));
  end if;
  return jsonb_build_object('data', jsonb_build_object(
    'payment', app.payment_view(v_tenant),
    'old_method', case when v_row.stripe_method_ref is distinct from p_method then v_row.stripe_method_ref end,
    'failed', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ref', i.stripe_invoice_ref) order by i.period_start), '[]'::jsonb)
                 from invoices i where i.tenant_id = v_tenant and i.deleted_at is null and i.card_state = 'failed'
                  and i.stripe_invoice_ref is not null)));
end $$;

-- 引き落とせていない請求書のやり直し：頼む前に「引き落とし中」にし（p_on true）、頼めなかったら「引き落とせなかった」に戻す（false）。
--   先に替えるのは、結果の知らせ（webhook）が頼んだすぐ後に来ても、後から上書きしないため。もう払われた物は触らない
create or replace function app.payment_charge_retry(p_invoice uuid, p_on boolean) returns void
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
begin
  if not app.payment_allowed() then raise exception '権限が無い' using errcode = 'insufficient_privilege'; end if;
  update invoices set card_state = case when p_on then 'charging' else 'failed' end, card_tried_at = now(), updated_by = app.user_id()
   where id = p_invoice and tenant_id = app.tenant_id() and deleted_at is null
     and card_failed_at is not null and card_state = case when p_on then 'failed' else 'charging' end;
end $$;

-- 請求書払いに変える前に、決済の会社の側で取り消す請求書（まだ払われていない・参照が在る物）と今のカード
create or replace function app.payment_card_open() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id();
begin
  if not app.payment_allowed() then return jsonb_build_object('error', 'forbidden'); end if;
  return jsonb_build_object('data', jsonb_build_object(
    'method_ref', (select m.stripe_method_ref from payment_methods m where m.tenant_id = v_tenant and m.deleted_at is null and m.kind_id = 'card'),
    'invoices', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'ref', i.stripe_invoice_ref) order by i.period_start), '[]'::jsonb)
                   from invoices i where i.tenant_id = v_tenant and i.deleted_at is null
                    and i.card_state in ('queued', 'charging', 'failed') and i.stripe_invoice_ref is not null)));
end $$;

-- 請求書払いに変える。p_voided は決済の会社の側で取り消せた請求書。取り消せていない引き落としが 1 つでも残っていれば何も変えず charging
create or replace function app.payment_card_remove(p_voided uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_row payment_methods%rowtype;
begin
  if not app.payment_allowed() then return jsonb_build_object('error', 'forbidden'); end if;
  select * into v_row from payment_methods where tenant_id = v_tenant and deleted_at is null for update;
  perform 1 from invoices where tenant_id = v_tenant and card_state in ('queued', 'charging', 'failed') for update;
  if exists (select 1 from invoices i
              where i.tenant_id = v_tenant and i.deleted_at is null
                and (i.card_state in ('charging', 'failed') or (i.card_state = 'queued' and i.stripe_invoice_ref is not null))
                and not (i.id = any (coalesce(p_voided, '{}'::uuid[])))) then
    return jsonb_build_object('error', 'charging');
  end if;
  update invoices
     set card_state = null, stripe_invoice_ref = null, card_tried_at = null, card_started_at = null, card_failed_at = null,
         card_grace_until = null, updated_by = app.user_id()
   where tenant_id = v_tenant and card_state in ('queued', 'charging', 'failed');
  if v_row.kind_id = 'card' then
    update payment_methods set kind_id = 'invoice', stripe_method_ref = null, brand = null, last4 = null, expires_on = null,
                               updated_by = app.user_id()
     where id = v_row.id;
    perform app.record_audit('payment.card_remove', 'payment_methods', v_row.id::text, 'C7',
                             jsonb_build_object('target_label', '請求書払い（振込）'));
  end if;
  return jsonb_build_object('data', app.payment_view(v_tenant));
end $$;

-- ---------------------------------------------------------------- ⑥ 運営（お金の人だけ）：引き落としを始める
-- 始める請求書を取る：まだ始めていない物と、始める途中で止まった物。取った行は charging（同時に 2 人が押しても 1 回）
create or replace function app.ops_card_charge_claim() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_rows jsonb;
  v_left bigint;
  v_day integer;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_on date;
begin
  perform app.ops_require('money');
  v_day := app.payment_setting('charge_day');
  if v_day is not null then
    v_on := date_trunc('month', v_today)::date + (v_day - 1);
    if v_on <= v_today then v_on := null; end if;   -- 今月の日を過ぎていれば、すぐ引き落とす
  end if;
  with pick as (
    select i.id from invoices i
      join payment_methods m on m.tenant_id = i.tenant_id and m.deleted_at is null and m.kind_id = 'card'
     where i.deleted_at is null and i.issued_at is not null
       and (i.card_state = 'queued'
            or (i.card_state = 'charging' and i.card_started_at is null
                and i.card_tried_at < now() - make_interval(mins => app.payment_setting('retry_minutes'))))
     order by i.period_start, i.id
     limit app.payment_setting('charge_batch')
     for update of i skip locked
  ), took as (
    update invoices i set card_state = 'charging', card_tried_at = now(), updated_by = app.user_id()
      from pick where i.id = pick.id
    returning i.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', k.id, 'tenant_id', k.tenant_id, 'month', to_char(k.period_start, 'YYYY-MM'),
           'amount', round(k.amount)::bigint, 'plan_name', coalesce(k.plan_name, ''), 'ref', k.stripe_invoice_ref,
           'customer', m.stripe_customer_ref, 'method_ref', m.stripe_method_ref,
           'charge_on', to_char(v_on, 'YYYY-MM-DD'))), '[]'::jsonb)
    into v_rows
    from took k join payment_methods m on m.tenant_id = k.tenant_id and m.deleted_at is null;
  perform app.record_ops_audit((r->>'tenant_id')::uuid, 'payment.card_charge', 'invoices', r->>'id', null,
            jsonb_build_object('target_label', format('%s 月分 ¥%s', substr(r->>'month', 6)::int,
                                                     to_char((r->>'amount')::bigint, 'FM999,999,999,999,990'))))
     from jsonb_array_elements(v_rows) r;
  select count(*) into v_left from invoices i where i.card_state = 'queued' and i.deleted_at is null;
  return jsonb_build_object('rows', v_rows, 'left', v_left);
end $$;

-- 始められたかを残す。決済の会社の請求書の参照（作れていれば）も残す。
--   p_ok false は待ちに戻す（参照は残すので、次は続きから。参照が無くても、作る時に付けた請求書の番号で探し直す）。
--   結果の知らせ（webhook）が先に届いて始めた印がもう在る物は触らない
create or replace function app.ops_card_charge_result(p_invoice uuid, p_ref text, p_ok boolean) returns void
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare v_inv invoices%rowtype;
begin
  perform app.ops_require('money');
  update invoices set stripe_invoice_ref = coalesce(stripe_invoice_ref, p_ref),
                      card_state = case when p_ok then card_state else 'queued' end,
                      card_started_at = case when p_ok then now() end, updated_by = app.user_id()
   where id = p_invoice and card_state = 'charging' and card_started_at is null and deleted_at is null
  returning * into v_inv;
  if v_inv.id is null or p_ok then return; end if;
  perform app.record_ops_audit(v_inv.tenant_id, 'payment.card_charge_stop', 'invoices', v_inv.id::text, null,
    jsonb_build_object('target_label', format('%s 月分 ¥%s', extract(month from v_inv.period_start)::int,
                                             to_char(round(v_inv.amount)::bigint, 'FM999,999,999,999,990'))));
end $$;

-- ---------------------------------------------------------------- ⑦ 決済の会社からの知らせ
--   答え：unknown（どの会社の物か分からない）／duplicate（もう処理した）／ignored（書く物が無い）／done
--   出来事の行と、請求書・入金・知らせは同じ取引。途中で落ちれば全部戻り、送り直しで最初からやり直せる
create or replace function app.payment_event_apply(p_event text, p_kind text, p_customer text, p_data jsonb) returns text
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_pm payment_methods%rowtype;
  v_inv invoices%rowtype;
  v_ref text := p_data->>'invoice_ref';
  v_id uuid;
  v_paid bigint;
  v_until date;
  v_out text := 'ignored';
begin
  if coalesce(p_event, '') = '' or coalesce(p_kind, '') = '' then
    raise exception '出来事の番号か種類が無い' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_pm from payment_methods where stripe_customer_ref = p_customer;
  if v_pm.id is null then return 'unknown'; end if;

  insert into billing_events (tenant_id, stripe_event_ref, kind, payload, received_at, signature_ok)
  values (v_pm.tenant_id, p_event, p_kind, coalesce(p_data, '{}'::jsonb), now(), 'ok')
  on conflict (stripe_event_ref) where stripe_event_ref is not null do nothing
  returning id into v_id;
  if v_id is null then return 'duplicate'; end if;

  if p_kind = 'payment_method.automatically_updated' then
    update payment_methods set brand = coalesce(p_data->>'brand', brand), last4 = coalesce(p_data->>'last4', last4),
                               expires_on = coalesce((p_data->>'expires_on')::date, expires_on)
     where id = v_pm.id and kind_id = 'card' and stripe_method_ref = p_data->>'method_ref';
    if found then v_out := 'done'; end if;
  elsif v_ref is not null then
    -- 参照で探す。参照を残す前に知らせが来た時だけ、作る時に付けた請求書の番号で探す
    select * into v_inv from invoices
     where tenant_id = v_pm.tenant_id and deleted_at is null
       and (stripe_invoice_ref = v_ref
            or (stripe_invoice_ref is null and card_state = 'charging' and id::text = p_data->>'invoice_id'))
     for update;
    if v_inv.id is not null and v_inv.card_state is not null then
      if p_kind = 'invoice.paid' then
        insert into payments (tenant_id, invoice_id, paid_on, amount, method_id, stripe_payment_ref)
        values (v_inv.tenant_id, v_inv.id, (p_data->>'paid_on')::date, (p_data->>'amount_paid')::bigint, 'card', v_ref)
        on conflict (stripe_payment_ref) where stripe_payment_ref is not null do nothing;
        select round(coalesce(sum(x.amount), 0))::bigint into v_paid
          from payments x where x.invoice_id = v_inv.id and x.tenant_id = v_inv.tenant_id and x.deleted_at is null;
        update invoices set card_state = 'paid', stripe_invoice_ref = v_ref, card_started_at = coalesce(card_started_at, now()),
                            card_failed_at = null, card_grace_until = null,
                            status_id = case when v_paid = round(coalesce(v_inv.amount, 0))::bigint then 'paid' else 'issued' end
         where id = v_inv.id;
        insert into audit_events (tenant_id, actor_role, action, target_type, target_id, choke_point_id, payload)
        values (v_inv.tenant_id, 'system', 'payment.card_paid', 'invoices', v_inv.id::text, 'C7',
                jsonb_build_object('target_label', format('%s 月分', extract(month from v_inv.period_start)::int),
                                   'amount', (p_data->>'amount_paid')::bigint));
        v_out := 'done';
      elsif p_kind in ('invoice.payment_failed', 'invoice.payment_action_required') and v_inv.card_state <> 'paid' then
        v_until := coalesce(v_inv.card_grace_until, (now() at time zone 'Asia/Tokyo')::date + app.payment_setting('grace_days'));
        update invoices set card_state = 'failed', stripe_invoice_ref = v_ref, card_started_at = coalesce(card_started_at, now()),
                            card_failed_at = coalesce(card_failed_at, now()), card_grace_until = v_until
         where id = v_inv.id;
        insert into audit_events (tenant_id, actor_role, action, target_type, target_id, choke_point_id, payload)
        values (v_inv.tenant_id, 'system', 'payment.card_failed', 'invoices', v_inv.id::text, 'C7',
                jsonb_build_object('target_label', format('%s 月分', extract(month from v_inv.period_start)::int)));
        -- 知らせは請求書 1 枚につき 1 回（決済の会社の自動のやり直しのたびに鳴らさない）
        if v_inv.card_failed_at is null then
          insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload)
          select v_inv.tenant_id, m.id, 'inapp', 'billing.card_failed',
                 jsonb_build_object('invoice_id', v_inv.id, 'month', to_char(v_inv.period_start, 'YYYY-MM'),
                                    'amount_total', round(v_inv.amount)::bigint, 'due_on', v_until::text)
            from tenant_memberships tm
            join members m on m.id = tm.member_id
           where tm.tenant_id = v_inv.tenant_id and tm.role = 'admin' and tm.status = 'active'
             and tm.deleted_at is null and m.deleted_at is null;
        end if;
        v_out := 'done';
      elsif p_kind in ('invoice.voided', 'invoice.marked_uncollectible') and v_inv.card_state <> 'paid' then
        -- 決済の会社の側で取り消された：振込で払う請求書に戻す
        update invoices set card_state = null, card_tried_at = null, card_started_at = null, card_failed_at = null, card_grace_until = null
         where id = v_inv.id;
        v_out := 'done';
      end if;
    end if;
  end if;
  update billing_events set processed_at = now() where id = v_id;
  return v_out;
end $$;

-- ---------------------------------------------------------------- ⑧ 前からの関数に支払い方法を足す（ほかは前のまま）
create or replace function app.billing_get() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_rows jsonb;
  v_overdue jsonb;
  v_contact jsonb;
  v_free boolean;
begin
  if v_tenant is null or not app.member_ok() or not has_permission(app.user_id(), 'tenants', null, 'billing') then
    return jsonb_build_object('error', 'forbidden');
  end if;

  v_rows := app.tenant_invoices(v_tenant);
  select case when count(*) = 0 then null
              else jsonb_build_object('count', count(*), 'amount_total', coalesce(sum((r->>'amount_total')::bigint), 0)) end
    into v_overdue
    from jsonb_array_elements(v_rows) r
   where r->>'state' = 'overdue';

  select coalesce(t.billing_contact, jsonb_build_object('company', t.name, 'attn', '', 'email', ''))
    into v_contact
    from tenants t where t.id = v_tenant;

  -- 今のプランの決めは app.tenant_plan_id（契約が無ければ無料）。同じ決めを別に書かない
  select coalesce((select pl.key = 'free' from plans pl where pl.id = app.tenant_plan_id(v_tenant)), true) into v_free;

  return jsonb_build_object('data', jsonb_build_object(
    'contact', v_contact,
    'invoices', v_rows,
    'overdue', v_overdue,
    'free', v_free,
    'can_edit_contact', true,
    'payment', app.payment_view(v_tenant)));
end $$;

create or replace function app.ops_workspace_billing(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_plan plans%rowtype;
  v_since date;
  v_terms jsonb;
begin
  perform app.ops_require('money');
  perform app.ops_target(p_tenant);

  select * into v_plan from plans where id = app.tenant_plan_id(p_tenant);
  v_terms := app.plan_terms(v_plan.id, p_tenant, (now() at time zone 'Asia/Tokyo')::date);
  -- 今のプランの効いた日：効いている契約の始まり。契約が無ければ会社を作った日（K-961 の app.workspace_plans と同じ決め）
  select (s.started_at at time zone 'Asia/Tokyo')::date into v_since from subscriptions s
   where s.tenant_id = p_tenant and s.deleted_at is null and s.started_at <= now() and (s.ended_at is null or s.ended_at > now())
   order by s.started_at desc limit 1;
  if v_since is null then
    select (t.created_at at time zone 'Asia/Tokyo')::date into v_since from tenants t where t.id = p_tenant;
  end if;

  return jsonb_build_object(
    'plan', jsonb_build_object(
      'plan_key', v_plan.key,
      'name', v_plan.name,
      'price_monthly', coalesce((v_terms->>'price_monthly')::int, 0),
      'since', to_char(v_since, 'YYYY-MM-DD')),
    'members', jsonb_build_object(
      'count', app.tenant_seat_count(p_tenant),
      'limit', (v_terms->>'member_limit')::int),
    'payment', app.payment_view(p_tenant),
    'invoices', app.tenant_invoices(p_tenant));
end $$;

create or replace function app.billing_invoice_row(p_invoice uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with i as (
    select i.*, round(coalesce(i.amount, 0))::bigint as total,
           (select round(coalesce(sum(x.amount), 0))::bigint from payments x
             where x.invoice_id = i.id and x.tenant_id = i.tenant_id and x.deleted_at is null) as paid
      from invoices i where i.id = p_invoice
  )
  select jsonb_build_object(
           'id', i.id,
           'workspace', jsonb_build_object('id', t.id, 'name', t.name),
           'plan_name', coalesce(nullif(i.plan_name, ''),
                                 (select pl.name from subscriptions s join plans pl on pl.id = s.plan_id where s.id = i.subscription_id)),
           'month', to_char(i.period_start, 'YYYY-MM'),
           'amount_total', i.total,
           'state', app.invoice_state(i.total, i.paid, i.due_on),
           'paid_total', i.paid,
           'difference', i.total - i.paid,
           'due_on', to_char(i.due_on, 'YYYY-MM-DD'),
           'can_record_payment', app.invoice_state(i.total, i.paid, i.due_on) <> 'paid' and coalesce(i.card_state, 'paid') = 'paid',
           'payment_method', case when i.card_state is null then 'invoice' else 'card' end,
           'card_state', i.card_state,
           'payments', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', p.id,
                      'paid_on', to_char(p.paid_on, 'YYYY-MM-DD'),
                      'amount', round(coalesce(p.amount, 0))::bigint,
                      'payer_name', p.payer_name,
                      'reversed', exists (select 1 from payments r where r.reverses_payment_id = p.id and r.deleted_at is null))
                    order by p.paid_on, p.created_at, p.id)
               from payments p
              where p.invoice_id = i.id and p.tenant_id = i.tenant_id and p.deleted_at is null
                and p.reverses_payment_id is null), '[]'::jsonb))
    from i join tenants t on t.id = i.tenant_id
$$;

create or replace function app.ops_payment_record(p_invoice uuid, p_amount integer, p_paid_on date, p_payer text, p_reverses uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_inv invoices%rowtype;
  v_rev payments%rowtype;
  v_id uuid;
  v_total bigint;
  v_paid bigint;
  v_payload jsonb;
begin
  perform app.ops_require('money');

  -- 請求書：運営の会社でない会社の、消していない・出した物。同時の入金・取り消しでも合計と状態がずれないよう行を取る
  select * into v_inv from invoices
   where id = p_invoice and tenant_id <> app.ops_tenant_id() and deleted_at is null and issued_at is not null
   for update;
  if v_inv.id is null then
    raise exception '請求書が無い' using errcode = 'no_data_found';
  end if;

  -- カードで引き落とす請求書（前・途中・失敗）には振込を記録しない（二重に払わせない・K-2043）。先に請求書払いへ変える
  if v_inv.card_state is not null and v_inv.card_state <> 'paid' then
    return jsonb_build_object('error', 'card_charge');
  end if;

  -- 取り消し：その請求書の、消していない、正の額の入金だけ
  if p_reverses is not null then
    select * into v_rev from payments
     where id = p_reverses and invoice_id = v_inv.id and tenant_id = v_inv.tenant_id and deleted_at is null
     for update;
    if v_rev.id is null then
      raise exception '取り消す入金が無い' using errcode = 'no_data_found';
    end if;
    if v_rev.reverses_payment_id is not null or coalesce(v_rev.amount, 0) <= 0
       or exists (select 1 from payments r where r.reverses_payment_id = v_rev.id and r.deleted_at is null) then
      return jsonb_build_object('error', 'already_reversed');
    end if;
    -- カードの入金は決済の会社の出来事の写しなので、手で取り消さない
    if v_rev.method_id = 'card' then
      return jsonb_build_object('error', 'card_charge');
    end if;
    if v_rev.amount <> p_amount then
      return jsonb_build_object('error', 'amount_mismatch');
    end if;
  end if;

  insert into payments (tenant_id, invoice_id, paid_on, amount, payer_name, method_id, recorded_by_ops_member_id,
                        reverses_payment_id, created_by, updated_by)
  values (v_inv.tenant_id, v_inv.id, p_paid_on,
          case when p_reverses is null then p_amount else -p_amount end,
          p_payer, 'transfer', app.user_id(), p_reverses, app.user_id(), app.user_id())
  returning id into v_id;

  -- 払われたかの決めの後に請求書の status_id を書き直す（合計＝額は paid・ほかは issued）
  v_total := round(coalesce(v_inv.amount, 0))::bigint;
  select round(coalesce(sum(x.amount), 0))::bigint into v_paid
    from payments x where x.invoice_id = v_inv.id and x.tenant_id = v_inv.tenant_id and x.deleted_at is null;
  update invoices set status_id = case when v_paid = v_total then 'paid' else 'issued' end, updated_by = app.user_id()
   where id = v_inv.id;

  v_payload := jsonb_build_object(
    'target_label', format('%s 月分 ¥%s', extract(month from v_inv.period_start)::int, to_char(v_total, 'FM999,999,999,999,990')));
  if p_reverses is not null then
    v_payload := v_payload || jsonb_build_object('reason', '入金の取り消し');
  end if;
  perform app.record_ops_audit(v_inv.tenant_id, 'payment.record', 'payments', v_id::text, null, v_payload);

  return jsonb_build_object('data', app.billing_invoice_row(v_inv.id));
end $$;

-- 請求書のメールの宛先に、カードで引き落とす会社かを足す（振込を頼む文を出さないため）
create or replace function app.ops_invoice_mail_targets(p_tenants uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_rows jsonb;
begin
  perform app.ops_require('money');
  with t as (
    select x.id, min(x.ord) as ord
      from unnest(coalesce(p_tenants, array[]::uuid[])) with ordinality as x(id, ord)
     where x.id is not null
     group by x.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tenant_id', t.id,
           'card', exists (select 1 from payment_methods pm where pm.tenant_id = t.id and pm.kind_id = 'card' and pm.deleted_at is null),
           'admins', coalesce((
             select jsonb_agg(jsonb_build_object('member_id', a.member_id, 'email', a.email) order by a.email, a.member_id)
               from (select distinct m.id as member_id, u.email
                       from tenant_memberships tm
                       join members m on m.id = tm.member_id
                       join kaname_auth."user" u on u.id = m.auth_user_id
                      where tm.tenant_id = t.id and tm.role = 'admin' and tm.status = 'active'
                        and tm.deleted_at is null and m.deleted_at is null
                        and u.email is not null and u.email <> '') a), '[]'::jsonb))
         order by t.ord), '[]'::jsonb)
    into v_rows
    from t;
  return v_rows;
end $$;
revoke all on function app.ops_invoice_mail_targets(uuid[]) from public;
grant execute on function app.ops_invoice_mail_targets(uuid[]) to kaname_app;

-- 運営の記録の字（1 つ足す。ほかは 20261228220000_ops_audit_read.sql と同じ）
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
    when 'payment.card_charge' then 'カードの引き落としを始めた'
    when 'payment.card_charge_stop' then 'カードの引き落としを始められなかった'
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
    when 'two_factor.reset' then '2 段階認証を外した'
    when 'two_factor_help.code_send' then '本人確認の番号を登録のメールへ送った'
    when 'two_factor_help.code_ok' then '本人確認の番号が合った'
    when 'two_factor_help.code_wrong' then '本人確認の番号が違った'
    when 'two_factor_help.contact' then '本人の頼みか会社に確かめた'
    when 'two_factor_help.refuse' then '2 段階認証を外す頼みを断った'
    when 'two_factor_help.settings' then '2 段階認証を外す前に要る確かめを変えた'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;

-- ---------------------------------------------------------------- 渡す先
revoke all on function app.payment_customer() from public;
revoke all on function app.payment_customer_save(text) from public;
revoke all on function app.payment_card_save(text, text, text, text, date) from public;
revoke all on function app.payment_charge_retry(uuid, boolean) from public;
revoke all on function app.payment_card_open() from public;
revoke all on function app.payment_card_remove(uuid[]) from public;
revoke all on function app.ops_card_charge_claim() from public;
revoke all on function app.ops_card_charge_result(uuid, text, boolean) from public;
revoke all on function app.payment_event_apply(text, text, text, jsonb) from public;
revoke all on function app.billing_get() from public;
revoke all on function app.ops_workspace_billing(uuid) from public;
revoke all on function app.ops_payment_record(uuid, integer, date, text, uuid) from public;
revoke all on function app.billing_invoice_row(uuid) from public;
grant execute on function app.payment_customer() to kaname_app;
grant execute on function app.payment_customer_save(text) to kaname_app;
grant execute on function app.payment_card_save(text, text, text, text, date) to kaname_app;
grant execute on function app.payment_charge_retry(uuid, boolean) to kaname_app;
grant execute on function app.payment_card_open() to kaname_app;
grant execute on function app.payment_card_remove(uuid[]) to kaname_app;
grant execute on function app.ops_card_charge_claim() to kaname_app;
grant execute on function app.ops_card_charge_result(uuid, text, boolean) to kaname_app;
grant execute on function app.payment_event_apply(text, text, text, jsonb) to kaname_app;
grant execute on function app.billing_get() to kaname_app;
grant execute on function app.ops_workspace_billing(uuid) to kaname_app;
grant execute on function app.ops_payment_record(uuid, integer, date, text, uuid) to kaname_app;
