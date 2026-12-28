// K-2043 決済の会社の呼び出し（関門 C7・CardProvider）。通信は差し替え、本物の会社へは出ない
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { API_VERSION, CARD_EVENT_TYPES, CardProvider, CardProviderError, isCardEventType } from "../src/index.js";

const KEY = "test-webhook-key";
interface Sent {
  url: string;
  init: RequestInit;
}
const make = (answer: (s: Sent) => Response | Promise<Response>) => {
  const sent: Sent[] = [];
  const p = new CardProvider({
    secretKey: "test-secret",
    webhookSecret: KEY,
    http: async (url, init) => {
      sent.push({ url, init });
      return answer({ url, init });
    },
  });
  return { p, sent };
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const inv = (o: Record<string, unknown> = {}) => ({ id: "in_1", status: "draft", total: 0, metadata: {}, ...o });
const failure = async (work: Promise<unknown>): Promise<CardProviderError> => {
  const e = await work.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(CardProviderError);
  return e as CardProviderError;
};
const sign = (raw: string, t: number, key = KEY) => createHmac("sha256", key).update(`${t}.${raw}`).digest("hex");

describe("K-2043 CardProvider", () => {
  it("K2043-UNIT-001 書く呼び出しは版と冪等の鍵を付けて form で送る。入れ子は a[b] の形・空は送らない。鍵が空なら呼ばない", async () => {
    const { p, sent } = make(() => json(200, { id: "cus_1" }));
    await p.createCustomer({ tenantId: "t1", name: "会社", email: null }, "k1");
    const h = new Headers(sent[0]!.init.headers);
    expect([h.get("idempotency-key"), h.get("stripe-version"), h.get("content-type")]).toEqual([
      "k1",
      API_VERSION,
      "application/x-www-form-urlencoded",
    ]);
    expect(Object.fromEntries(new URLSearchParams(String(sent[0]!.init.body)))).toEqual({
      name: "会社",
      "metadata[kaname_tenant_id]": "t1",
    });
    await expect(p.createCustomer({ tenantId: "t1", name: "会社", email: null }, "")).rejects.toThrow("冪等の鍵");
    expect(sent).toHaveLength(1);
  });

  it("K2043-UNIT-002 額は正の整数だけ・円はそのままの数で送る", async () => {
    const { p, sent } = make(() => json(200, { id: "ii_1" }));
    const line = (amount: number) => p.addLine({ customer: "c", invoice: "i", amount, description: "d" }, "k");
    for (const bad of [0, -1, 1.5, Number.NaN]) await expect(line(bad)).rejects.toThrow("正の整数");
    expect(sent).toHaveLength(0);
    await line(16_500);
    const body = new URLSearchParams(String(sent[0]!.init.body));
    expect([body.get("amount"), body.get("currency")]).toEqual(["16500", "jpy"]);
  });

  it("K2043-UNIT-003 失敗の分け方：通らない・混んでいる・つながらない・断られた。誤りの文に鍵も決済の会社の生の文も入れない", async () => {
    for (const [status, type, kind] of [
      [402, "card_error", "declined"],
      [429, "rate_limit_error", "busy"],
      [409, "idempotency_error", "busy"],
      [500, "api_error", "down"],
      [400, "invalid_request_error", "refused"],
      [401, "authentication_error", "refused"],
    ] as const) {
      const { p } = make(() => json(status, { error: { type, message: "raw text a@example.test" } }));
      const e = await failure(p.getInvoice("in_1"));
      expect([e.kind, e.status], String(status)).toEqual([kind, status]);
      expect(e.message).not.toMatch(/raw text|test-secret/);
    }
    const cut = make(() => Promise.reject(new TypeError("fetch failed")));
    expect((await failure(cut.p.getInvoice("in_1"))).kind).toBe("down");
    const html = make(() => new Response("<html>", { status: 200 }));
    expect((await failure(html.p.getInvoice("in_1"))).code).toBe("not_json");
    const odd = make(() => json(200, inv({ status: "new_status" })));
    expect((await failure(odd.p.getInvoice("in_1"))).code).toBe("unexpected_invoice");
  });

  it("K2043-UNIT-004 前に作った請求書は続きの頁まで探し、取り消した物は選ばない", async () => {
    const { p, sent } = make(({ url }) =>
      new URL(url).searchParams.get("starting_after")
        ? json(200, { data: [inv({ id: "in_3", metadata: { kaname_invoice_id: "x" } })], has_more: false })
        : json(200, {
            data: [inv({ id: "in_2", status: "void", metadata: { kaname_invoice_id: "x" } })],
            has_more: true,
          }),
    );
    expect((await p.findInvoice("cus_1", "x"))?.ref).toBe("in_3");
    expect(new URL(sent[1]!.url).searchParams.get("starting_after")).toBe("in_2");
    expect(await p.findInvoice("cus_1", "none")).toBeNull();
  });

  it("K2043-UNIT-005 引き落とし：日が無ければすぐ確定、日が在ればその日の 0 時（日本）の予約だけ。やめる時は下書きを消し、出した物は取り消す", async () => {
    const { p, sent } = make(() => json(200, inv()));
    const seen = () => sent.splice(0).map((s) => `${s.init.method} ${new URL(s.url).pathname.replace("/v1", "")}`);
    await p.start("in_1", "pm_1", null);
    expect(seen()).toEqual(["POST /invoices/in_1", "POST /invoices/in_1/finalize"]);
    await p.start("in_1", "pm_1", "2027-01-27");
    const at = new URLSearchParams(String(sent[0]!.init.body)).get("automatically_finalizes_at");
    expect(Number(at) * 1000).toBe(Date.parse("2027-01-26T15:00:00Z"));
    expect(seen()).toEqual(["POST /invoices/in_1"]);
    await p.cancelInvoice({ ref: "in_1", status: "draft" });
    await p.cancelInvoice({ ref: "in_1", status: "open" });
    expect(seen()).toEqual(["DELETE /invoices/in_1", "POST /invoices/in_1/void"]);
  });

  it("K2043-UNIT-006 知らせの署名：合う物だけ読む。鍵の入れ替えの間（v1 が 2 つ）も読む。違う・古い・先の時刻・体が違う・v1 が無いは null", () => {
    const { p } = make(() => json(200, {}));
    const now = 1_800_000_000;
    const raw = JSON.stringify({
      id: "evt_1",
      type: "invoice.paid",
      data: { object: { id: "in_1", customer: "cus_1" } },
    });
    const read = (h: string | null, body = raw) => p.readEvent(body, h, now * 1000);
    expect(read(`t=${now},v1=${sign(raw, now)}`)?.id).toBe("evt_1");
    expect(read(`t=${now},v1=${sign(raw, now, "old")},v1=${sign(raw, now)},v0=x`)?.id).toBe("evt_1");
    for (const h of [
      null,
      "",
      "v1=x",
      `t=${now}`,
      `t=${now},v0=${sign(raw, now)}`,
      `t=${now},v1=${sign(raw, now, "other")}`,
      `t=${now - 301},v1=${sign(raw, now - 301)}`,
      `t=${now + 301},v1=${sign(raw, now + 301)}`,
    ])
      expect(read(h), String(h)).toBeNull();
    expect(read(`t=${now},v1=${sign(raw, now)}`, `${raw} `)).toBeNull();
    expect(read(`t=${now},v1=${sign("[]", now)}`, "[]")).toBeNull();
  });

  it("K2043-UNIT-007 知らせから取るのは要る欄だけ（メールや番号を持ち出さない）。払われた日は日本の暦・カードの期限は月の終わり", () => {
    const { p } = make(() => json(200, {}));
    const now = 1_800_000_000;
    const read = (type: string, object: unknown) => {
      const raw = JSON.stringify({ id: "evt_1", type, created: now, data: { object } });
      return p.readEvent(raw, `t=${now},v1=${sign(raw, now)}`, now * 1000)!;
    };
    const paid = read("invoice.paid", {
      id: "in_1",
      customer: { id: "cus_1", email: "a@example.test" },
      customer_email: "a@example.test",
      amount_paid: 16_500,
      metadata: { kaname_invoice_id: "x" },
      status_transitions: { paid_at: Date.parse("2027-01-31T15:00:00Z") / 1000 },
    });
    expect(paid).toEqual({
      id: "evt_1",
      type: "invoice.paid",
      customer: "cus_1",
      data: { invoice_ref: "in_1", invoice_id: "x", amount_paid: 16_500, paid_on: "2027-02-01" },
    });
    const card = read("payment_method.automatically_updated", {
      id: "pm_1",
      customer: "cus_1",
      card: { brand: "visa", last4: "4242", exp_month: 2, exp_year: 2028, fingerprint: "secret" },
    });
    expect(card.data).toEqual({ method_ref: "pm_1", brand: "visa", last4: "4242", expires_on: "2028-02-29" });
    expect(CARD_EVENT_TYPES.every(isCardEventType)).toBe(true);
    expect(isCardEventType("charge.refunded")).toBe(false);
  });
});
