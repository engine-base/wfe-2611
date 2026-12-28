// 決済の会社の偽物（K-2043 の試験だけ）。本物の会社へは出ない：CardProvider の http に差し、覚えている顧客・登録・請求書で答える。
//   ・同じ冪等の鍵の 2 回目は 1 回目と同じ答えを返し、もう 1 度作らない（本物と同じ約束）
//   ・fail に道の字を入れると、その道への呼び出しだけ落とす（down＝つながらない・declined＝通らない・refused＝断る）
import { createHmac, randomUUID } from "node:crypto";
import { CardProvider } from "@kaname/billing";

export const WEBHOOK_KEY = "test-webhook-key";
const SECRET = "test-secret-key";

export interface Call {
  method: string;
  path: string;
  body: URLSearchParams;
  key: string | null;
}
export interface FakeInvoice {
  id: string;
  customer: string;
  status: string;
  total: number;
  metadata: Record<string, string>;
  card: string;
  finalizeAt: number | null;
  pays: number;
}
interface Setup {
  id: string;
  customer: string;
  tenant: string;
  status: string;
  card: { id: string; brand: string; last4: string } | null;
}
type Fail = "down" | "declined" | "refused";

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export function fakeCards() {
  const calls: Call[] = [];
  const setups = new Map<string, Setup>();
  const invoices = new Map<string, FakeInvoice>();
  const detached: string[] = [];
  const done = new Map<string, unknown>();
  const fail = new Map<string, Fail>();
  let customers = 0;
  const id = (p: string) => `${p}_${randomUUID().replaceAll("-", "")}`;
  const view = (i: FakeInvoice) => ({ ...i, object: "invoice" });

  const answer = (c: Call, query: URLSearchParams): unknown => {
    const [, kind, ref, act] = c.path.split("/");
    if (kind === "customers") {
      if (ref) return { id: ref };
      customers += 1;
      return { id: id("cus") };
    }
    if (kind === "setup_intents") {
      if (ref) {
        const s = setups.get(ref);
        if (!s) return null;
        const pm = s.card
          ? {
              id: s.card.id,
              card: { brand: s.card.brand, last4: s.card.last4, exp_month: 2, exp_year: 2031, network: "x" },
            }
          : null;
        return {
          id: s.id,
          status: s.status,
          customer: s.customer,
          metadata: { kaname_tenant_id: s.tenant },
          payment_method: pm,
        };
      }
      const s: Setup = {
        id: id("seti"),
        customer: c.body.get("customer")!,
        tenant: c.body.get("metadata[kaname_tenant_id]")!,
        status: "requires_payment_method",
        card: null,
      };
      setups.set(s.id, s);
      return { id: s.id, client_secret: `${s.id}_secret` };
    }
    if (kind === "payment_methods") {
      detached.push(ref!);
      return { id: ref };
    }
    if (kind === "invoiceitems") {
      invoices.get(c.body.get("invoice")!)!.total += Number(c.body.get("amount"));
      return { id: id("ii") };
    }
    if (kind === "invoices" && !ref) {
      if (c.method === "GET")
        return {
          data: [...invoices.values()].filter((i) => i.customer === query.get("customer")).map(view),
          has_more: false,
        };
      const i: FakeInvoice = {
        id: id("in"),
        customer: c.body.get("customer")!,
        status: "draft",
        total: 0,
        metadata: { kaname_invoice_id: c.body.get("metadata[kaname_invoice_id]")! },
        card: c.body.get("default_payment_method")!,
        finalizeAt: null,
        pays: 0,
      };
      invoices.set(i.id, i);
      return view(i);
    }
    const i = invoices.get(ref!);
    if (!i) return null;
    if (c.method === "DELETE") invoices.delete(i.id);
    else if (act === "finalize") i.status = "open";
    else if (act === "void") i.status = "void";
    else if (act === "pay") {
      i.pays += 1;
      i.status = "paid";
    } else if (c.method === "POST") {
      i.card = c.body.get("default_payment_method") ?? i.card;
      const at = c.body.get("automatically_finalizes_at");
      if (at) i.finalizeAt = Number(at);
    }
    return view(i);
  };

  const http = async (url: string, init: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const c: Call = {
      method: init.method ?? "GET",
      path: u.pathname.replace(/^\/v1/, ""),
      body: new URLSearchParams(typeof init.body === "string" ? init.body : ""),
      key: headers.get("idempotency-key"),
    };
    calls.push(c);
    const bad = [...fail].find(([p]) => c.method !== "GET" && c.path.includes(p))?.[1];
    if (bad === "down") throw new TypeError("試験で切った");
    if (bad === "declined") return reply(402, { error: { type: "card_error", code: "card_declined" } });
    if (bad === "refused")
      return reply(400, { error: { type: "invalid_request_error", code: "invoice_not_editable" } });
    if (c.key && done.has(c.key)) return reply(200, done.get(c.key));
    const out = answer(c, u.searchParams);
    if (out === null) return reply(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
    if (c.key) done.set(c.key, out);
    return reply(200, out);
  };

  const sign = (raw: string, at = Math.floor(Date.now() / 1000), key = WEBHOOK_KEY): string =>
    `t=${at},v1=${createHmac("sha256", key).update(`${at}.${raw}`).digest("hex")}`;
  /** 受け口に来る体（要る欄だけでなく、要らない欄も付ける） */
  const event = (type: string, object: Record<string, unknown>, eventId = id("evt")): string =>
    JSON.stringify({ id: eventId, object: "event", type, created: 1_798_520_400, livemode: false, data: { object } });

  return {
    provider: new CardProvider({ secretKey: SECRET, webhookSecret: WEBHOOK_KEY, http }),
    calls,
    setups,
    invoices,
    detached,
    fail,
    customers: () => customers,
    /** 画面の中の欄でカードを入れ終えた形にする */
    finishSetup: (ref: string, last4 = "4242", brand = "visa") => {
      const s = setups.get(ref)!;
      s.status = "succeeded";
      s.card = { id: id("pm"), brand, last4 };
      return s.card.id;
    },
    sign,
    event,
  };
}
export type FakeCards = ReturnType<typeof fakeCards>;
