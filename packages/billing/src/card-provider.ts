// 関門 C7 の中の、決済の会社（カード）の呼び出し（K-2043・D-202）。ここだけが決済の会社の口を呼ぶ（関門 C1 の例外 X-020）。
//   新しい依存を足さず、公開の HTTP の口を直に呼ぶ（体は form の形・版は API_VERSION に固定）。
//   書く呼び出しは必ず冪等の鍵を付ける（鍵が空なら呼ばずに投げる）。金額は呼ぶ側が DB から読んだ円の整数だけ。
//   カード番号はここにも Kaname のどこにも来ない（画面の中の欄から決済の会社へ直に行く）。受け取るのは参照・ブランド・下 4 桁・期限だけ。
//   失敗は CardProviderError で投げる（握りつぶさない）。文に鍵・メール・決済の会社の生の文を入れない（番号と種類だけ）
import { createHmac, timingSafeEqual } from "node:crypto";

export const API_VERSION = "2026-12-16.endive";
const API_BASE = "https://api.stripe.com/v1";
const TIMEOUT_MS = 20_000;
/** 署名の時刻のずれの上限（秒） */
export const EVENT_TOLERANCE_SEC = 300;

/** declined＝カードが通らない／busy＝混んでいる・同じ鍵の処理中／down＝つながらない・相手の失敗／refused＝頼み方か設定が違う */
export type CardErrorKind = "declined" | "busy" | "down" | "refused";
export class CardProviderError extends Error {
  constructor(
    readonly kind: CardErrorKind,
    readonly status: number | null,
    readonly code: string | null,
  ) {
    super(`決済の会社の呼び出しが通らなかった（${kind}・${status ?? "-"}・${code ?? "-"}）`);
    this.name = "CardProviderError";
  }
}

export interface CardProviderOptions {
  secretKey: string;
  webhookSecret: string;
  /** 通信（試験で差し替える） */
  http?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
}
export interface CardInfo {
  ref: string;
  brand: string;
  last4: string;
  /** 期限の月の最後の日（YYYY-MM-DD） */
  expiresOn: string;
}
export interface SetupInfo {
  ref: string;
  status: string;
  customer: string | null;
  tenantId: string | null;
  card: CardInfo | null;
}
export type CardInvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible";
export interface CardInvoice {
  ref: string;
  status: CardInvoiceStatus;
  total: number;
  invoiceId: string | null;
}
/** 受け口に来た出来事のうち、書くのに要る欄だけ */
export interface CardEvent {
  id: string;
  type: string;
  customer: string | null;
  data: Record<string, string | number>;
}

/** 受け口が処理する種類。ほかは受け取るだけで何も書かない */
export const CARD_EVENT_TYPES = [
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "invoice.voided",
  "invoice.marked_uncollectible",
  "payment_method.automatically_updated",
] as const;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** 参照（字）か、広げた物（id を持つ）か */
const refOf = (v: unknown): string | null => str(v) ?? str(obj(v)["id"]);

/** 秒の時刻 → 日本の暦の日 */
const jstDate = (sec: number): string => new Date(sec * 1000 + 9 * 3_600_000).toISOString().slice(0, 10);
/** 日本の暦の日の 0 時 → 秒 */
const jstStart = (day: string): number => Math.floor(Date.parse(`${day}T00:00:00+09:00`) / 1000);
const monthEnd = (year: number, month: number): string => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

function cardOf(method: unknown): CardInfo | null {
  const m = obj(method);
  const c = obj(m["card"]);
  const ref = str(m["id"]);
  const last4 = str(c["last4"]);
  const month = num(c["exp_month"]);
  const year = num(c["exp_year"]);
  if (!ref || !last4 || month === null || year === null) return null;
  return { ref, brand: str(c["brand"]) ?? "", last4, expiresOn: monthEnd(year, month) };
}

const STATUSES: readonly string[] = ["draft", "open", "paid", "void", "uncollectible"];
function invoiceOf(v: unknown): CardInvoice {
  const i = obj(v);
  const ref = str(i["id"]);
  const status = str(i["status"]);
  const total = num(i["total"]);
  if (!ref || !status || !STATUSES.includes(status) || total === null)
    throw new CardProviderError("down", null, "unexpected_invoice");
  return {
    ref,
    status: status as CardInvoiceStatus,
    total,
    invoiceId: str(obj(i["metadata"])["kaname_invoice_id"]),
  };
}

/** 入れ子を form の形に直す（a[b]=c・a[0]=c）。空（undefined）は送らない */
function form(v: Json): string {
  const out = new URLSearchParams();
  const put = (k: string, x: unknown): void => {
    if (x === undefined || x === null) return;
    if (Array.isArray(x)) return x.forEach((e, i) => put(`${k}[${i}]`, e));
    if (typeof x === "object") return Object.entries(x as Json).forEach(([n, e]) => put(`${k}[${n}]`, e));
    out.append(k, String(x));
  };
  Object.entries(v).forEach(([k, x]) => put(k, x));
  return out.toString();
}

function kindOf(status: number, type: string | null): CardErrorKind {
  if (type === "card_error" || status === 402) return "declined";
  if (status === 429 || status === 409) return "busy";
  if (status >= 500) return "down";
  return "refused";
}

export class CardProvider {
  private readonly http: (url: string, init: RequestInit) => Promise<Response>;
  constructor(private readonly o: CardProviderOptions) {
    if (!o.secretKey || !o.webhookSecret) throw new Error("決済の会社の設定が足りない（PAYMENT_*）");
    this.http = o.http ?? ((url, init) => fetch(url, init));
  }

  private async call(method: "GET" | "POST" | "DELETE", path: string, body?: Json, key?: string): Promise<Json> {
    if (method === "POST" && !key) throw new Error("冪等の鍵が無い（二重の引き落としの防止）");
    const query = method === "GET" && body ? `?${form(body)}` : "";
    let res: Response;
    let text: string;
    try {
      res = await this.http(`${API_BASE}${path}${query}`, {
        method,
        headers: {
          authorization: `Bearer ${this.o.secretKey}`,
          "stripe-version": API_VERSION,
          ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}),
          ...(key ? { "idempotency-key": key } : {}),
        },
        ...(method === "POST" ? { body: form(body ?? {}) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(this.o.timeoutMs ?? TIMEOUT_MS),
      });
      text = await res.text();
    } catch {
      throw new CardProviderError("down", null, "unreachable");
    }
    let json: Json;
    try {
      json = obj(JSON.parse(text));
    } catch {
      throw new CardProviderError("down", res.status, "not_json");
    }
    if (res.ok) return json;
    const e = obj(json["error"]);
    throw new CardProviderError(kindOf(res.status, str(e["type"])), res.status, str(e["code"]) ?? str(e["type"]));
  }

  async createCustomer(p: { tenantId: string; name: string; email: string | null }, key: string): Promise<string> {
    const r = await this.call(
      "POST",
      "/customers",
      { name: p.name, email: p.email, metadata: { kaname_tenant_id: p.tenantId } },
      key,
    );
    const ref = str(r["id"]);
    if (!ref) throw new CardProviderError("down", null, "no_customer");
    return ref;
  }

  /** カードの登録を始める。clientSecret は画面の中の欄が決済の会社へ渡す 1 回きりの物（記録・ログに残さない） */
  async createSetup(
    p: { customer: string; tenantId: string },
    key: string,
  ): Promise<{ ref: string; clientSecret: string }> {
    const r = await this.call(
      "POST",
      "/setup_intents",
      {
        customer: p.customer,
        usage: "off_session",
        payment_method_types: ["card"],
        metadata: { kaname_tenant_id: p.tenantId },
      },
      key,
    );
    const ref = str(r["id"]);
    const clientSecret = str(r["client_secret"]);
    if (!ref || !clientSecret) throw new CardProviderError("down", null, "no_setup");
    return { ref, clientSecret };
  }

  async getSetup(ref: string): Promise<SetupInfo> {
    const r = await this.call("GET", `/setup_intents/${encodeURIComponent(ref)}`, { expand: ["payment_method"] });
    return {
      ref: str(r["id"]) ?? "",
      status: str(r["status"]) ?? "",
      customer: refOf(r["customer"]),
      tenantId: str(obj(r["metadata"])["kaname_tenant_id"]),
      card: cardOf(r["payment_method"]),
    };
  }

  async setDefaultCard(customer: string, card: string, key: string): Promise<void> {
    await this.call(
      "POST",
      `/customers/${encodeURIComponent(customer)}`,
      { invoice_settings: { default_payment_method: card } },
      key,
    );
  }

  async detachCard(card: string): Promise<void> {
    await this.call("POST", `/payment_methods/${encodeURIComponent(card)}/detach`, {}, `detach:${card}`);
  }

  /** 下書きの請求書を作る。金額の行を足し終えるまで自動では進めない */
  async createInvoice(
    p: { customer: string; card: string; tenantId: string; invoiceId: string; description: string },
    key: string,
  ): Promise<CardInvoice> {
    return invoiceOf(
      await this.call(
        "POST",
        "/invoices",
        {
          customer: p.customer,
          default_payment_method: p.card,
          collection_method: "charge_automatically",
          auto_advance: false,
          currency: "jpy",
          pending_invoice_items_behavior: "exclude",
          description: p.description,
          metadata: { kaname_tenant_id: p.tenantId, kaname_invoice_id: p.invoiceId },
        },
        key,
      ),
    );
  }

  /** 前に作った物を探す（作った後、参照を残す前に止まった時）。無ければ null。続きの頁も最後まで見る */
  async findInvoice(customer: string, invoiceId: string): Promise<CardInvoice | null> {
    let after: string | undefined;
    for (;;) {
      const r = await this.call("GET", "/invoices", { customer, limit: 100, starting_after: after });
      const rows = Array.isArray(r["data"]) ? r["data"].map(invoiceOf) : [];
      const hit = rows.find((i) => i.invoiceId === invoiceId && i.status !== "void");
      if (hit) return hit;
      const last = rows.at(-1);
      if (r["has_more"] !== true || !last) return null;
      after = last.ref;
    }
  }

  async getInvoice(ref: string): Promise<CardInvoice> {
    return invoiceOf(await this.call("GET", `/invoices/${encodeURIComponent(ref)}`));
  }

  /** 金額の行を足す。amount は円の整数（円は小数の無い通貨なので、そのままの数） */
  async addLine(
    p: { customer: string; invoice: string; amount: number; description: string },
    key: string,
  ): Promise<void> {
    if (!Number.isSafeInteger(p.amount) || p.amount <= 0) throw new Error("金額が正の整数でない");
    await this.call("POST", "/invoiceitems", { ...p, currency: "jpy" }, key);
  }

  /** 確定して引き落とす。chargeOn（日本の暦の日）が在れば、その日の 0 時に確定させる */
  async start(ref: string, card: string, chargeOn: string | null): Promise<void> {
    const path = `/invoices/${encodeURIComponent(ref)}`;
    // 途中でカードが替わっていたら、今のカードで引き落とす
    await this.call(
      "POST",
      path,
      {
        default_payment_method: card,
        ...(chargeOn ? { auto_advance: true, automatically_finalizes_at: jstStart(chargeOn) } : {}),
      },
      `schedule:${ref}:${card}:${chargeOn ?? "now"}`,
    );
    if (!chargeOn) await this.call("POST", `${path}/finalize`, { auto_advance: true }, `finalize:${ref}`);
  }

  /** 引き落とせなかった請求書を、別のカードでもう一度引き落とす */
  async pay(ref: string, card: string): Promise<CardInvoice> {
    return invoiceOf(
      await this.call(
        "POST",
        `/invoices/${encodeURIComponent(ref)}/pay`,
        { payment_method: card },
        `pay:${ref}:${card}`,
      ),
    );
  }

  /** 引き落としをやめる。下書きは消し、出した物は取り消す */
  async cancelInvoice(i: Pick<CardInvoice, "ref" | "status">): Promise<void> {
    const path = `/invoices/${encodeURIComponent(i.ref)}`;
    if (i.status === "draft") await this.call("DELETE", path);
    else await this.call("POST", `${path}/void`, {}, `void:${i.ref}`);
  }

  /** 受け口に来た体を、署名を確かめてから読む。署名が無い・違う・古い・形が違うは null（読まない） */
  readEvent(rawBody: string, header: string | null, now = Date.now()): CardEvent | null {
    if (!header) return null;
    const parts = header.split(",").map((p) => p.trim().split("=", 2) as [string, string | undefined]);
    const t = Number(parts.find(([k]) => k === "t")?.[1]);
    if (!Number.isSafeInteger(t) || Math.abs(now / 1000 - t) > EVENT_TOLERANCE_SEC) return null;
    const want = Buffer.from(createHmac("sha256", this.o.webhookSecret).update(`${t}.${rawBody}`).digest("hex"));
    // 鍵の入れ替えの間は v1 が 2 つ付く。どれか 1 つが合えばよい（知らない項目は読まない）
    const ok = parts.some(([k, v]) => {
      const got = Buffer.from(v ?? "");
      return k === "v1" && got.length === want.length && timingSafeEqual(got, want);
    });
    if (!ok) return null;
    let e: Json;
    try {
      e = obj(JSON.parse(rawBody));
    } catch {
      return null;
    }
    const id = str(e["id"]);
    const type = str(e["type"]);
    if (!id || !type) return null;
    const o = obj(obj(e["data"])["object"]);
    return { id, type, customer: refOf(o["customer"]), data: dataOf(type, o, num(e["created"]) ?? t) };
  }
}

function dataOf(type: string, o: Json, created: number): CardEvent["data"] {
  const out: CardEvent["data"] = {};
  if (type.startsWith("payment_method.")) {
    const c = cardOf(o);
    return c ? { method_ref: c.ref, brand: c.brand, last4: c.last4, expires_on: c.expiresOn } : out;
  }
  if (!type.startsWith("invoice.")) return out;
  const ref = str(o["id"]);
  const invoiceId = str(obj(o["metadata"])["kaname_invoice_id"]);
  if (ref) out["invoice_ref"] = ref;
  if (invoiceId) out["invoice_id"] = invoiceId;
  if (type === "invoice.paid") {
    out["amount_paid"] = num(o["amount_paid"]) ?? 0;
    out["paid_on"] = jstDate(num(obj(o["status_transitions"])["paid_at"]) ?? created);
  }
  return out;
}

export const isCardEventType = (t: string): boolean => (CARD_EVENT_TYPES as readonly string[]).includes(t);
