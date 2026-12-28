// K-2043 支払い方法（カード払いと請求書払いの両方）：登録の始め・確定・外す・運営の引き落とし・決済の会社からの知らせ。
//   テストの名前の頭の行 ID（K2043-…）は 11_tickets/K-2043.md の表の行に 1 対 1 で結ぶ。
//   決済の会社は偽物（card.kit.ts）。本物の会社へは出ない。DB は本物。引き落としは全部の会社の待ちを取るので、カードの試験はこの 1 ファイルに置く
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { afterClose } from "../fixture.js";
import { paymentWebhookRoute } from "../../../src/webhooks/payment.js";
import {
  jstDay,
  startBillingOps,
  STEP,
  type BillingOps,
  type Json,
  type Who,
  type World,
} from "./billing-ops.harness.js";
import { fakeCards, type FakeCards, type FakeInvoice } from "./card.kit.js";

type Row = Record<string, unknown>;
const HOOKS = [
  "billing-card",
  "billing-read",
  "ops-card-charges",
  "ops-invoice-payments",
  "ops-invoices-issue",
  "ops-invoices-list",
];
const PUBLIC_KEY = "test-publishable-key";
let t: BillingOps;
let off: BillingOps;
let cards: FakeCards;
let money: Who;
let noMoney: Who;
let quiet: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  cards = fakeCards();
  t = await startBillingOps("k2043", HOOKS, {
    cards: cards.provider,
    payment: { secretKey: "x", publishableKey: PUBLIC_KEY, webhookSecret: "x" },
  });
  off = await startBillingOps("k2043off", HOOKS);
  t.limits["chargeOpsCardInvoices"] = 1000; // このファイルだけで 1 分の上限（回数）を超える
  for (const b of [t, off])
    afterClose(async () => {
      const own = [`${b.run}%`];
      for (const table of ["billing_events", "payment_methods"])
        await b.f.admin.query(
          `delete from ${table} where tenant_id in (select id from tenants where name like $1)`,
          own,
        );
    });
  money = await t.opsWho("佐野", ["money"]);
  noMoney = await t.opsWho("中を見るだけ", ["peek"]);
});
afterAll(async () => {
  quiet?.mockRestore();
  await off.close();
  await t.close();
});
beforeEach(() => {
  cards.fail.clear();
  quiet?.mockRestore();
  quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const hit = async (
  who: Who | null,
  method: string,
  path: string,
  body?: unknown,
  step: number | null = STEP,
  b = t,
) => {
  const r = await b.call(who, method, path, body, step === null ? {} : { stepUpAgoSec: step });
  return { s: r.status, j: (await b.json(r)) as Json & Row };
};
const SETUP = "/workspace/payment-method/card-setup";
const CARD = "/workspace/payment-method/card";
const CHARGE = "/ops/invoices/card-charges";
const row = (w: World) =>
  t.row<Row>(
    "select kind_id, stripe_customer_ref as customer, stripe_method_ref as method, brand, last4, expires_on::text as expires from payment_methods where tenant_id = $1 and deleted_at is null",
    [w.tenantId],
  );
const invoiceRow = async (id: string) =>
  (await t.row<Row>(
    "select card_state, status_id, stripe_invoice_ref as ref, card_grace_until::text as until, card_started_at is not null as started from invoices where id = $1",
    [id],
  ))!;
const paymentNow = async (w: World) =>
  ((await hit(w.admin, "GET", "/workspace/billing", undefined, null)).j.data as Row)["payment"] as Row;
/** カードの会社にする（登録を始める → 欄で入れ終える → 確定） */
const register = async (w: World, last4 = "4242") => {
  const a = await hit(w.admin, "POST", SETUP);
  expect(a.s, JSON.stringify(a.j)).toBe(201);
  const ref = String((a.j.data as Row)["setup_ref"]);
  const card = cards.finishSetup(ref, last4);
  const b = await hit(w.admin, "PUT", CARD, { setup_ref: ref });
  expect(b.s, JSON.stringify(b.j)).toBe(200);
  return { card, data: b.j.data as Row };
};
const bill = (w: World, month: string, amount = 16_500) => t.invoice(w.tenantId, { month, amount, dueOn: jstDay(20) });
const charge = (who: Who | null = money, step: number | null = STEP) => hit(who, "POST", CHARGE, undefined, step);
const providerInvoice = (id: string): FakeInvoice =>
  [...cards.invoices.values()].find((i) => i.metadata["kaname_invoice_id"] === id)!;

const route = () => paymentWebhookRoute({ appPool: t.f.pool, cards: cards.provider });
const send = async (raw: string, signature: string | null = cards.sign(raw), app = route()) =>
  app.request("/payment", {
    method: "POST",
    body: raw,
    headers: signature === null ? {} : { "stripe-signature": signature },
  });
const events = (w: World) => t.n("select count(*) as n from billing_events where tenant_id = $1", [w.tenantId]);
const payments = (id: string) => t.n("select count(*) as n from payments where invoice_id = $1", [id]);
const invoiceEvent = (type: string, id: string, extra: Row = {}, eventId?: string) => {
  const i = providerInvoice(id);
  return cards.event(
    type,
    { id: i.id, customer: i.customer, metadata: i.metadata, customer_email: "secret@example.test", ...extra },
    eventId,
  );
};
const paidEvent = (id: string, amount = 16_500, eventId?: string) =>
  invoiceEvent("invoice.paid", id, { amount_paid: amount, status_transitions: { paid_at: 1_798_520_400 } }, eventId);

describe("K-2043 カードの登録", () => {
  it("K2043-API-001 設定が無い環境：読む口は card_ready false・鍵 null、登録と引き落としの口は 409 E-PAY-007 で何も書かない。請求書払いの会社の外す口は 200 のまま変わらない", async () => {
    const w = await off.world("準備中", { plan: "team" });
    const opsMoney = await off.opsWho("佐野", ["money"]);
    const got = await hit(w.admin, "GET", "/workspace/billing", undefined, null, off);
    const p = (got.j.data as Row)["payment"] as Row;
    expect([p["method"], p["card"], p["card_ready"], p["publishable_key"]]).toEqual(["invoice", null, false, null]);
    const start = await hit(w.admin, "POST", SETUP, undefined, STEP, off);
    const save = await hit(w.admin, "PUT", CARD, { setup_ref: "seti_x" }, STEP, off);
    const ch = await hit(opsMoney, "POST", CHARGE, undefined, STEP, off);
    expect([start, save, ch].map((x) => [x.s, x.j["code"]])).toEqual(Array(3).fill([409, "E-PAY-007"]));
    const rm = await hit(w.admin, "DELETE", CARD, undefined, STEP, off);
    expect([rm.s, (rm.j.data as Row)["method"]]).toEqual([200, "invoice"]);
    expect(await off.n("select count(*) as n from payment_methods where tenant_id = $1", [w.tenantId])).toBe(0);
  });

  it("K2043-API-002 登録を始める：201・2 欄だけ。顧客は 1 社に 1 つ（2 回目も同じ顧客）。書く呼び出しは全部、冪等の鍵つき。まだカードの会社にならない", async () => {
    const w = await t.world("始める", { plan: "team" });
    const [before, from] = [cards.customers(), cards.calls.length];
    const a = await hit(w.admin, "POST", SETUP);
    const b = await hit(w.admin, "POST", SETUP);
    expect([a.s, b.s]).toEqual([201, 201]);
    expect(Object.keys(a.j.data as Row).sort()).toEqual(["client_secret", "setup_ref"]);
    expect((a.j.data as Row)["setup_ref"]).not.toBe((b.j.data as Row)["setup_ref"]);
    expect(cards.customers() - before).toBe(1);
    const wrote = cards.calls.slice(from).filter((c) => c.method !== "GET");
    expect(wrote.map((c) => c.path)).toEqual(["/customers", "/setup_intents", "/setup_intents"]);
    expect(wrote.every((c) => Boolean(c.key))).toBe(true);
    expect((await row(w))!["kind_id"]).toBe("invoice");
    expect((await paymentNow(w))["method"]).toBe("invoice");
  });

  it("K2043-API-003 確定する：決済の会社に読み直してカードの会社にする。残るのは参照・ブランド・下 4 桁・期限（月の終わり）だけ。答えに参照を出さない。替えると前のカードを外す", async () => {
    const w = await t.world("確定", { plan: "team" });
    const a = await register(w);
    expect(await row(w)).toMatchObject({ kind_id: "card", brand: "visa", last4: "4242", expires: "2031-02-28" });
    expect(Object.keys(a.data).sort()).toEqual(["charge_failed", "charged", "payment"]);
    const p = a.data["payment"] as Row;
    expect([p["method"], p["card"], p["card_ready"], p["publishable_key"]]).toEqual([
      "card",
      { brand: "visa", last4: "4242", expires_on: "2031-02-28" },
      true,
      PUBLIC_KEY,
    ]);
    expect(JSON.stringify(a.data)).not.toMatch(/cus_|pm_|seti_/);
    const b = await register(w, "1881");
    expect(cards.detached).toContain(a.card);
    expect(cards.detached).not.toContain(b.card);
    expect((await row(w))!["last4"]).toBe("1881");
    expect(
      await t.n("select count(*) as n from audit_events where tenant_id = $1 and action = 'payment.card_save'", [
        w.tenantId,
      ]),
    ).toBe(2);
  });

  it("K2043-API-004 確定を断る：ほかの会社の登録と無い番号は 404、本人確認が終わっていないと 402 E-PAY-002、カードが通らないと 402 E-PAY-001、番号・金額など知らない欄は 422。どれも支払い方法は変わらない", async () => {
    const [w, other] = [await t.world("断る", { plan: "team" }), await t.world("よその会社", { plan: "team" })];
    const start = async (x: World) => String(((await hit(x.admin, "POST", SETUP)).j.data as Row)["setup_ref"]);
    const [mine, theirs] = [await start(w), await start(other)];
    cards.finishSetup(theirs);
    const save = (body: unknown) => hit(w.admin, "PUT", CARD, body);
    for (const ref of [theirs, "seti_none"]) {
      const r = await save({ setup_ref: ref });
      expect([r.s, r.j["code"]], ref).toEqual([404, "E-PAGE-001"]);
    }
    const early = await save({ setup_ref: mine });
    expect([early.s, early.j["code"]]).toEqual([402, "E-PAY-002"]);
    cards.finishSetup(mine);
    cards.fail.set("/customers/", "declined");
    const declined = await save({ setup_ref: mine });
    expect([declined.s, declined.j["code"]]).toEqual([402, "E-PAY-001"]);
    for (const body of [
      {},
      { setup_ref: "" },
      { setup_ref: "../x" },
      { setup_ref: mine, number: "x" },
      { setup_ref: mine, amount: 1 },
    ]) {
      const r = await save(body);
      expect([r.s, r.j["code"]], JSON.stringify(body)).toEqual([422, "VALIDATION_ERROR"]);
    }
    expect((await row(w))!["kind_id"]).toBe("invoice");
  });

  it("K2043-API-005 権限：ログインなし 401・権限の無い人とゲスト 403・取り直しなし 403 STEP_UP_REQUIRED（始める口は要らない）。決済の会社を呼ばず、何も変えない", async () => {
    const w = await t.world("権限", { plan: "team" });
    const from = cards.calls.length;
    for (const [method, path, body] of [
      ["POST", SETUP, undefined],
      ["PUT", CARD, { setup_ref: "seti_x" }],
      ["DELETE", CARD, undefined],
    ] as const) {
      expect((await hit(null, method, path, body)).s, path).toBe(401);
      expect((await hit(w.staff, method, path, body)).s, path).toBe(403);
      expect((await hit(w.guest, method, path, body)).s, path).toBe(403);
      if (path === SETUP) continue;
      const r = await hit(w.admin, method, path, body, null);
      expect([r.s, r.j["code"]], path).toEqual([403, "STEP_UP_REQUIRED"]);
    }
    expect(cards.calls.length).toBe(from);
    expect(await row(w)).toBeUndefined();
  });

  it("K2043-API-006 決済の会社につながらない：502 E-PAY-006。Kaname の支払い方法は変わらない", async () => {
    const w = await t.world("つながらない", { plan: "team" });
    cards.fail.set("/customers", "down");
    const a = await hit(w.admin, "POST", SETUP);
    expect([a.s, a.j["code"]]).toEqual([502, "E-PAY-006"]);
    expect(await row(w)).toBeUndefined();
    cards.fail.clear();
    const ref = String(((await hit(w.admin, "POST", SETUP)).j.data as Row)["setup_ref"]);
    cards.finishSetup(ref);
    cards.fail.set("/customers/", "down");
    const c = await hit(w.admin, "PUT", CARD, { setup_ref: ref });
    expect([c.s, c.j["code"], (await row(w))!["kind_id"]]).toEqual([502, "E-PAY-006", "invoice"]);
    cards.fail.clear();
    await register(w);
    const id = await bill(w, "2002-01");
    await charge();
    cards.fail.set("/void", "down");
    const b = await hit(w.admin, "DELETE", CARD);
    expect([b.s, b.j["code"]]).toEqual([502, "E-PAY-006"]);
    expect([(await row(w))!["kind_id"], (await invoiceRow(id))["card_state"]]).toEqual(["card", "charging"]);
  });

  it("K2043-API-007 DB の関数が使えない：3 本とも 503 E-PAGE-003", async () => {
    const w = await t.world("止まる", { plan: "team" });
    const fix = [await t.breakFn("app.payment_customer()"), await t.breakFn("app.payment_card_open()")];
    try {
      for (const [method, path, body] of [
        ["POST", SETUP, undefined],
        ["PUT", CARD, { setup_ref: "seti_x" }],
        ["DELETE", CARD, undefined],
      ] as const) {
        const r = await hit(w.admin, method, path, body);
        expect([r.s, r.j["code"]], `${method} ${path}`).toEqual([503, "E-PAGE-003"]);
      }
    } finally {
      for (const f of fix) await f();
    }
  });
});

describe("K-2043 運営が引き落としを始める", () => {
  it("K2043-OPS-001 額は DB の請求書のまま・1 枚に 1 つの請求書。続けて押しても、同時に押しても 2 回引き落とさない。振込の会社の請求書は触らない", async () => {
    const [w, plain] = [await t.world("引き落とす", { plan: "team" }), await t.world("振込の会社", { plan: "team" })];
    await register(w);
    const [a, b] = [await bill(w, "2003-01", 16_500), await bill(w, "2003-02", 7_700)];
    const c = await bill(plain, "2003-01");
    const [x, y] = await Promise.all([charge(), charge()]);
    expect([x!.s, y!.s]).toEqual([200, 200]);
    expect(Number((x!.j.data as Row)["started"]) + Number((y!.j.data as Row)["started"])).toBe(2);
    expect((await charge()).j.data).toEqual({ started: 0, failed: 0, left: 0 });
    for (const [id, amount] of [
      [a, 16_500],
      [b, 7_700],
    ] as const) {
      const all = [...cards.invoices.values()].filter((i) => i.metadata["kaname_invoice_id"] === id);
      expect(all.map((i) => [i.status, i.total])).toEqual([["open", amount]]);
      expect(await invoiceRow(id)).toMatchObject({ card_state: "charging", started: true, ref: all[0]!.id });
    }
    expect([(await invoiceRow(c))["card_state"], providerInvoice(c)]).toEqual([null, undefined]);
    const list = await hit(money, "GET", "/ops/invoices?month=2003-01", undefined, null);
    const mine = t
      .mine(list.j.data)
      .map((r) => [r["id"], r["payment_method"], r["card_state"], r["can_record_payment"]]);
    expect(mine).toEqual(
      expect.arrayContaining([
        [a, "card", "charging", false],
        [c, "invoice", null, true],
      ]),
    );
  });

  it("K2043-OPS-002 途中で落ちた物は failed に数えて待ちに戻る。次に押すと続きから始め、決済の会社の請求書も金額の行も増えない", async () => {
    const w = await t.world("途中", { plan: "team" });
    await register(w);
    const id = await bill(w, "2004-01");
    cards.fail.set("/finalize", "down");
    expect((await charge()).j.data).toEqual({ started: 0, failed: 1, left: 0 });
    expect((await invoiceRow(id))["card_state"]).toBe("queued");
    cards.fail.clear();
    expect((await charge()).j.data).toEqual({ started: 1, failed: 0, left: 0 });
    const all = [...cards.invoices.values()].filter((i) => i.metadata["kaname_invoice_id"] === id);
    expect(all.map((i) => [i.status, i.total])).toEqual([["open", 16_500]]);
  });

  it("K2043-OPS-003 権限：お金の人でない運営 403・会社の人 403・ログインなし 401・取り直しなし 403 STEP_UP_REQUIRED。引き落としは始まらない", async () => {
    const w = await t.world("運営の権限", { plan: "team" });
    await register(w);
    const id = await bill(w, "2005-01");
    expect((await charge(null)).s).toBe(401);
    expect((await charge(noMoney)).s).toBe(403);
    expect((await charge(w.admin)).s).toBe(403);
    const r = await charge(money, null);
    expect([r.s, r.j["code"]]).toEqual([403, "STEP_UP_REQUIRED"]);
    expect([(await invoiceRow(id))["card_state"], providerInvoice(id)]).toEqual(["queued", undefined]);
    await charge();
  });

  it("K2043-OPS-004 引き落とす請求書に振込の入金を記録すると 409 E-BILL-008。カードの入金も手で取り消せない", async () => {
    const w = await t.world("二重", { plan: "team" });
    await register(w);
    const id = await bill(w, "2006-01");
    const record = (body: Row) => hit(money, "POST", `/ops/invoices/${id}/payments`, body);
    const a = await record({ amount: 16_500, paid_on: jstDay() });
    expect([a.s, a.j["code"], await payments(id)]).toEqual([409, "E-BILL-008", 0]);
    await charge();
    expect((await send(paidEvent(id))).status).toBe(200);
    const p = (await t.row<{ id: string }>("select id from payments where invoice_id = $1", [id]))!.id;
    const b = await record({ amount: 16_500, paid_on: jstDay(), reverses_payment_id: p });
    expect([b.s, b.j["code"], await payments(id)]).toEqual([409, "E-BILL-008", 1]);
  });

  it("K2043-OPS-005 引き落としの日を設定すると、その日の 0 時（日本）に確定させる予約になる。設定の行が無ければ 404 で始めない", async () => {
    const w = await t.world("日を決める", { plan: "team" });
    await register(w);
    const set = (v: number | null) =>
      t.f.admin.query("update app.payment_settings set value = $1 where key = 'charge_day'", [v]);
    const id = await bill(w, "2007-01");
    const today = Number(jstDay().slice(8, 10));
    try {
      await t.f.admin.query("update app.payment_settings set key = 'charge_batch_off' where key = 'charge_batch'");
      expect((await charge()).s).toBe(404);
      await t.f.admin.query("update app.payment_settings set key = 'charge_batch' where key = 'charge_batch_off'");
      expect((await invoiceRow(id))["card_state"]).toBe("queued");
      await set(28);
      expect((await charge()).j.data).toMatchObject({ started: 1, failed: 0 });
      const i = providerInvoice(id);
      // 28 日より前ならその日の予約、過ぎていればすぐ
      const at = Date.parse(`${jstDay().slice(0, 8)}28T00:00:00+09:00`) / 1000;
      expect([i.status, i.finalizeAt]).toEqual(today < 28 ? ["draft", at] : ["open", null]);
    } finally {
      await t.f.admin.query("update app.payment_settings set key = 'charge_batch' where key = 'charge_batch_off'");
      await set(null);
    }
  });

  it("K2043-OPS-006 まとめて出す：カードの会社の請求書だけが引き落としの待ちに入り、メールは振込を頼まない。振込の会社のメールは支払い期限のまま", async () => {
    const [w, plain] = [await t.world("カードで出す"), await t.world("振込で出す")];
    const mailOf = async (x: World) => {
      const [id, email] = [randomUUID(), `${t.run}-${x.tenantId.slice(0, 8)}@example.test`];
      await t.f.admin.query(
        `insert into kaname_auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, 'k2043', $2, true, now(), now())`,
        [id, email],
      );
      await t.f.admin.query("update members set auth_user_id = $2 where id = $1", [x.admin.id, id]);
      await t.f.admin.query("update tenant_memberships set auth_user_id = $2 where member_id = $1", [x.admin.id, id]);
      return email;
    };
    const [a, b] = [await mailOf(w), await mailOf(plain)];
    for (const x of [w, plain]) await t.contract(x, "team", "2011-01-01");
    await register(w);
    const r = await hit(money, "POST", "/ops/invoices/issue", { month: "2011-05" });
    expect(r.s, JSON.stringify(r.j)).toBe(201);
    const text = (to: string) => t.mails.find((m) => m.to === to)!.text;
    expect(text(a)).toContain("ご登録のカードから引き落とします");
    expect(text(a)).not.toContain("お支払い期限");
    expect(text(b)).toContain("お支払い期限");
    expect((await t.invoiceOf(w, "2011-05"))!["card_state"]).toBe("queued");
    expect((await t.invoiceOf(plain, "2011-05"))!["card_state"]).toBeNull();
    expect((await charge()).j.data).toEqual({ started: 1, failed: 0, left: 0 });
  });

  it("K2043-OPS-007 DB の関数が使えない：503 E-PAGE-003。請求書は待ちのまま", async () => {
    const w = await t.world("運営で止まる", { plan: "team" });
    await register(w);
    const id = await bill(w, "2012-01");
    const fix = await t.breakFn("app.ops_card_charge_claim()");
    try {
      const r = await charge();
      expect([r.s, r.j["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await fix();
    }
    expect((await invoiceRow(id))["card_state"]).toBe("queued");
    await charge();
  });
});

describe("K-2043 決済の会社からの知らせ", () => {
  it("K2043-HOOK-001 署名が無い・違う・古い・体を変えたは 400 E-PAY-005 で何も書かない。設定が無い環境は 404", async () => {
    const w = await t.world("署名", { plan: "team" });
    await register(w);
    const id = await bill(w, "2008-01");
    await charge();
    const raw = paidEvent(id);
    const old = Math.floor(Date.now() / 1000) - 301;
    for (const sig of [
      null,
      "",
      "t=1,v1=00",
      cards.sign(raw, undefined, "other"),
      cards.sign(raw, old),
      cards.sign(`${raw} `),
    ]) {
      const r = await send(raw, sig);
      expect([r.status, ((await r.json()) as Row)["code"]], String(sig)).toEqual([400, "E-PAY-005"]);
    }
    expect([await events(w), await payments(id), (await invoiceRow(id))["card_state"]]).toEqual([0, 0, "charging"]);
    const none = await send(raw, cards.sign(raw), paymentWebhookRoute({ appPool: t.f.pool, cards: null }));
    expect(none.status).toBe(404);
  });

  it("K2043-HOOK-002 払われた：入金 1 件（カード・額・日本の日）と請求書が払われた。同じ出来事を続けて・同時に受けても、別の番号で同じ請求書が来ても入金は 1 件。体の余計な欄（メール）は残さない", async () => {
    const w = await t.world("払われた", { plan: "team" });
    await register(w);
    const id = await bill(w, "2008-02");
    await charge();
    const raw = paidEvent(id, 16_500, `evt_${w.tenantId.replaceAll("-", "")}`);
    const both = await Promise.all([send(raw), send(raw)]);
    expect([...both, await send(raw), await send(paidEvent(id))].map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const p = await t.row<Row>(
      "select amount::int as amount, method_id, paid_on::text as day from payments where invoice_id = $1",
      [id],
    );
    expect(p).toEqual({ amount: 16_500, method_id: "card", day: jstOf(1_798_520_400) });
    expect([await payments(id), await events(w)]).toEqual([1, 2]);
    expect(await invoiceRow(id)).toMatchObject({ card_state: "paid", status_id: "paid" });
    expect(
      await t.n("select count(*) as n from billing_events where tenant_id = $1 and payload::text like '%example%'", [
        w.tenantId,
      ]),
    ).toBe(0);
  });

  it("K2043-HOOK-003 引き落とせない：管理者に鈴を 1 回だけ（自動のやり直しで増えない）・猶予の日は設定の日数・プランと支払いに出る。別のカードを登録するとやり直し、払われれば消える", async () => {
    const w = await t.world("失敗", { plan: "team" });
    const a = await register(w);
    const id = await bill(w, "2008-03");
    await charge();
    await send(invoiceEvent("invoice.payment_failed", id));
    await send(invoiceEvent("invoice.payment_failed", id));
    const days = Number(
      (await t.row<{ v: number }>("select value as v from app.payment_settings where key = 'grace_days'"))!.v,
    );
    expect(await invoiceRow(id)).toMatchObject({ card_state: "failed", status_id: "issued", until: jstDay(days) });
    expect(await t.bells(w, "billing.card_failed")).toEqual({ admin: 1, payer: 0, staff: 0 });
    expect((await paymentNow(w))["problem"]).toEqual({
      count: 1,
      amount_total: 16_500,
      month: "2008-03",
      deadline: jstDay(days),
    });
    const b = await register(w, "1881");
    expect(b.card).not.toBe(a.card);
    expect([b.data["charged"], b.data["charge_failed"], (b.data["payment"] as Row)["problem"]]).toEqual([1, 0, null]);
    expect([providerInvoice(id).pays, (await invoiceRow(id))["card_state"]]).toEqual([1, "charging"]);
    await send(paidEvent(id));
    // 後から遅れて届いた失敗の知らせで、払われた物を戻さない
    await send(invoiceEvent("invoice.payment_failed", id));
    expect((await invoiceRow(id))["card_state"]).toBe("paid");
  });

  it("K2043-HOOK-004 別のカードでもやり直しが通らなければ、登録は済み・charge_failed 1・請求書は引き落とせなかったまま（握りつぶさない）", async () => {
    const w = await t.world("また失敗", { plan: "team" });
    await register(w);
    const id = await bill(w, "2008-04");
    await charge();
    await send(invoiceEvent("invoice.payment_failed", id));
    cards.fail.set("/pay", "declined");
    // 前のカードを外す道 /payment_methods/ も同じ字を含むが、外せなくても登録は済む
    const b = await register(w, "1881");
    expect([b.data["charged"], b.data["charge_failed"]]).toEqual([0, 1]);
    expect([(await row(w))!["last4"], (await invoiceRow(id))["card_state"]]).toEqual(["1881", "failed"]);
  });

  it("K2043-HOOK-005 要らない種類・知らない顧客は 200 で何も書かない。カードの自動の入れ替えは下 4 桁と期限だけ替わる", async () => {
    const w = await t.world("種類", { plan: "team" });
    const { card } = await register(w);
    const customer = String((await row(w))!["customer"]);
    expect((await send(cards.event("charge.refunded", { id: "ch_x", customer }))).status).toBe(200);
    expect((await send(cards.event("invoice.paid", { id: "in_x", customer: "cus_unknown" }))).status).toBe(200);
    expect(await events(w)).toBe(0);
    const raw = cards.event("payment_method.automatically_updated", {
      id: card,
      customer,
      card: { brand: "visa", last4: "0005", exp_month: 12, exp_year: 2033 },
    });
    expect((await send(raw)).status).toBe(200);
    expect(await row(w)).toMatchObject({ last4: "0005", expires: "2033-12-31", method: card });
  });

  it("K2043-HOOK-006 書けない時は 500（送り直しを頼む）で出来事の行も残さず、送り直しで書ける", async () => {
    const w = await t.world("書けない", { plan: "team" });
    await register(w);
    const id = await bill(w, "2008-05");
    await charge();
    const raw = paidEvent(id);
    const fix = await t.breakWrites("payments", { tenant_id: w.tenantId });
    try {
      expect((await send(raw)).status).toBe(500);
      expect([await events(w), await payments(id)]).toEqual([0, 0]);
    } finally {
      await fix();
    }
    expect((await send(raw)).status).toBe(200);
    expect([await payments(id), (await invoiceRow(id))["card_state"]]).toEqual([1, "paid"]);
  });
});

describe("K-2043 請求書払いに変える", () => {
  it("K2043-API-008 待ち・途中・失敗の引き落としをやめ、残りは振込で払う請求書になる。カードを外し、入金を記録できる", async () => {
    const w = await t.world("外す", { plan: "team" });
    const { card } = await register(w);
    const failed = await bill(w, "2009-01");
    await charge();
    await send(invoiceEvent("invoice.payment_failed", failed));
    const waiting = await bill(w, "2009-02");
    const r = await hit(w.admin, "DELETE", CARD);
    expect(r.s, JSON.stringify(r.j)).toBe(200);
    const d = r.j.data as Row;
    expect([d["method"], d["card"], d["problem"], d["transfer_due"]]).toEqual(["invoice", null, null, true]);
    expect(providerInvoice(failed).status).toBe("void");
    for (const id of [failed, waiting])
      expect(await invoiceRow(id)).toMatchObject({ card_state: null, ref: null, status_id: "issued" });
    expect(cards.detached).toContain(card);
    expect(await row(w)).toMatchObject({ kind_id: "invoice", method: null, last4: null });
    const rec = await hit(money, "POST", `/ops/invoices/${failed}/payments`, { amount: 16_500, paid_on: jstDay() });
    expect(rec.s).toBe(201);
  });

  it("K2043-API-009 もう払われたのに知らせがまだの請求書・引き落としの最中（取り消しを断られた）は 409 E-PAY-008 で何も変えない", async () => {
    const w = await t.world("途中で外す", { plan: "team" });
    await register(w);
    const id = await bill(w, "2010-01");
    await charge();
    cards.fail.set("/void", "refused");
    const a = await hit(w.admin, "DELETE", CARD);
    cards.fail.clear();
    providerInvoice(id).status = "paid";
    const b = await hit(w.admin, "DELETE", CARD);
    expect([a, b].map((x) => [x.s, x.j["code"]])).toEqual(Array(2).fill([409, "E-PAY-008"]));
    expect([(await row(w))!["kind_id"], (await invoiceRow(id))["card_state"]]).toEqual(["card", "charging"]);
  });
});

/** 秒の時刻の日本の日 */
function jstOf(sec: number): string {
  return new Date(sec * 1000 + 9 * 3_600_000).toISOString().slice(0, 10);
}
