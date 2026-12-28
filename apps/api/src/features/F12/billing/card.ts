// カード払いの口 3 本（K-2043・D-206・関門 C2・C7）：
//   startCardSetup … 登録を始める（決済の会社の顧客を 1 社に 1 つ作り、画面の中の欄が使う 1 回きりの字を返す）
//   saveCard       … 登録を確定する。画面の言い分は信じず、決済の会社に読み直して「終わった・この会社の物」だけを受ける。
//                    引き落とせていない請求書が在れば、新しいカードでもう一度引き落とす（結果は受け口に届く）
//   removeCard     … 請求書払いに変える。先に決済の会社の側の引き落としをやめ、やめられない物が 1 つでも在れば何も変えない
//   権限は入口（契約の admin）と DB の関数の頭の 2 層。本人確認の取り直し（確定・外す）は入口（契約の step_up always）。
//   カード番号は届かない。ログに参照・会社・額を出さない（場所と例外の種類だけ）
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { CardProviderError, type CardInvoice, type CardProvider } from "@kaname/billing";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { fromCatalog, kindOf } from "./errors.js";

export interface CardDeps {
  appPool: pg.Pool;
  /** 決済の会社の呼び出し（関門 C7）。設定が無い環境は null＝カードは準備中 */
  cards: () => CardProvider | null;
  /** 画面に渡す公開の鍵 */
  publishableKey: () => string | null;
}

type Fn<T> = { error?: string; data?: T };
type Payment = Record<string, unknown>;

/** 支払い方法の答え（getBilling の payment と同じ形） */
export const paymentOf = (view: unknown, d: Pick<CardDeps, "cards" | "publishableKey">): Payment => {
  const ready = d.cards() !== null;
  return { ...(view as Payment), card_ready: ready, publishable_key: ready ? d.publishableKey() : null };
};

const FORBIDDEN: HookReply = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };

const log = (where: string, e: unknown): void =>
  console.error(`[billing] ${where}（${e instanceof CardProviderError ? `${e.kind}:${e.code ?? "-"}` : kindOf(e)}）`);

/** DB の失敗：止める側に倒す（503・E-PAGE-003） */
const down = (where: string, e: unknown): HookReply => {
  log(where, e);
  return { status: 503, body: kanameError("E-PAGE-003", {}).toJSON() };
};
/** 決済の会社につながらない・断られた（502・E-PAY-006） */
const unreachable = (where: string, e: unknown): HookReply => {
  log(where, e);
  return fromCatalog("E-PAY-006", 502);
};

async function callFn<T>(d: CardDeps, a: HookArgs, sql: string, args: unknown[]): Promise<Fn<T>> {
  const v = await withTenant(
    d.appPool,
    a.ctx,
    async (cl) => (await cl.query<{ v: Fn<T> | null }>(sql, args)).rows[0]?.v,
  );
  if (!v) throw new Error("empty");
  return v;
}

const isDown = (e: unknown): boolean => !(e instanceof CardProviderError);
const missing = (e: unknown): boolean => e instanceof CardProviderError && e.status === 404;

export function startCardSetup(d: CardDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    const where = "カードの登録を始められなかった";
    const cards = d.cards();
    if (!cards) return fromCatalog("E-PAY-007", 409);
    const tenantId = a.ctx.tenantId ?? "";
    try {
      const got = await callFn<{ customer: string | null; name: string; email: string | null }>(
        d,
        a,
        "select app.payment_customer() as v",
        [],
      );
      if (got.error === "forbidden") return FORBIDDEN;
      if (!got.data) return down(where, { name: "empty" });
      let customer = got.data.customer;
      if (!customer) {
        const made = await cards.createCustomer(
          { tenantId, name: got.data.name, email: got.data.email },
          // 同じ会社・同じ名前とメールなら、続けて押しても同じ顧客が返る
          `customer:${tenantId}:${createHash("sha256")
            .update(JSON.stringify([got.data.name, got.data.email]))
            .digest("hex")}`,
        );
        const kept = await callFn<{ customer: string }>(d, a, "select app.payment_customer_save($1) as v", [made]);
        if (kept.error === "forbidden") return FORBIDDEN;
        if (!kept.data) return down(where, { name: "empty" });
        customer = kept.data.customer;
      }
      const setup = await cards.createSetup({ customer, tenantId }, `setup:${randomUUID()}`);
      return { status: 201, body: { data: { client_secret: setup.clientSecret, setup_ref: setup.ref } } };
    } catch (e) {
      return isDown(e) ? down(where, e) : unreachable(where, e);
    }
  };
}

interface Saved {
  payment: Payment;
  old_method: string | null;
  failed: { id: string; ref: string }[];
}

/** 引き落とせていない請求書を新しいカードでもう一度。頼む前に「引き落とし中」にし、頼めなければ戻す。返すのは頼めた数と通らなかった数 */
async function retryFailed(
  d: CardDeps,
  a: HookArgs,
  cards: CardProvider,
  card: string,
  rows: Saved["failed"],
): Promise<{ charged: number; charge_failed: number }> {
  const out = { charged: 0, charge_failed: 0 };
  const mark = (id: string, on: boolean) =>
    withTenant(d.appPool, a.ctx, (cl) => cl.query("select app.payment_charge_retry($1, $2)", [id, on]));
  for (const r of rows) {
    try {
      await mark(r.id, true);
      try {
        await cards.pay(r.ref, card);
        out.charged += 1;
      } catch (e) {
        await mark(r.id, false);
        throw e;
      }
    } catch (e) {
      log("引き落としのやり直しが通らなかった", e);
      out.charge_failed += 1;
    }
  }
  return out;
}

export function saveCard(d: CardDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    const where = "カードを登録できなかった";
    const cards = d.cards();
    if (!cards) return fromCatalog("E-PAY-007", 409);
    const setupId = typeof a.input["setup_ref"] === "string" ? a.input["setup_ref"] : "";
    let saved: Saved;
    let card: string;
    try {
      const got = await callFn<{ customer: string | null }>(d, a, "select app.payment_customer() as v", []);
      if (got.error === "forbidden") return FORBIDDEN;
      const setup = await cards.getSetup(setupId);
      const mine = got.data?.customer && setup.customer === got.data.customer && setup.tenantId === a.ctx.tenantId;
      if (!mine) return fromCatalog("E-PAGE-001", 404);
      if (setup.status !== "succeeded" || !setup.card) return fromCatalog("E-PAY-002", 402);
      card = setup.card.ref;
      await cards.setDefaultCard(setup.customer!, card, `default:${setup.customer}:${card}:${setup.ref}`);
      const r = await callFn<Saved>(d, a, "select app.payment_card_save($1, $2, $3, $4, $5::date) as v", [
        setup.customer,
        card,
        setup.card.brand,
        setup.card.last4,
        setup.card.expiresOn,
      ]);
      if (r.error === "forbidden") return FORBIDDEN;
      if (!r.data) return down(where, { name: r.error ?? "empty" });
      saved = r.data;
    } catch (e) {
      if (isDown(e)) return down(where, e);
      if (missing(e)) return fromCatalog("E-PAGE-001", 404);
      if ((e as CardProviderError).kind === "declined") return fromCatalog("E-PAY-001", 402);
      return unreachable(where, e);
    }
    // ここから先は登録が済んだ後。前のカードを外せなくても登録は戻さない（使わないカードが決済の会社に残るだけ）
    if (saved.old_method) await cards.detachCard(saved.old_method).catch((e) => log("前のカードを外せなかった", e));
    const retried = await retryFailed(d, a, cards, card, saved.failed);
    let view: unknown = saved.payment;
    if (saved.failed.length) {
      try {
        const now = await callFn<{ payment: unknown }>(d, a, "select app.billing_get() as v", []);
        view = now.data?.payment ?? view;
      } catch (e) {
        log("登録の後の様子を読み直せなかった", e);
      }
    }
    return { status: 200, body: { data: { payment: paymentOf(view, d), ...retried } } };
  };
}

export function removeCard(d: CardDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    const where = "請求書払いに変えられなかった";
    const cards = d.cards();
    try {
      const open = await callFn<{ method_ref: string | null; invoices: { id: string; ref: string }[] }>(
        d,
        a,
        "select app.payment_card_open() as v",
        [],
      );
      if (open.error === "forbidden") return FORBIDDEN;
      if (!open.data) return down(where, { name: "empty" });
      const { method_ref, invoices } = open.data;
      if ((method_ref || invoices.length) && !cards) return fromCatalog("E-PAY-007", 409);
      if (cards) {
        // 先に全部を読み、もう払われた物が在れば 1 つも取り消さずに止める。無くなった物は取り消し済みと同じ
        const live: CardInvoice[] = [];
        for (const i of invoices) {
          const now = await cards.getInvoice(i.ref).catch((e: unknown) => {
            if (missing(e)) return null;
            throw e;
          });
          if (now?.status === "paid") return fromCatalog("E-PAY-008", 409);
          if (now && now.status !== "void") live.push(now);
        }
        for (const i of live) await cards.cancelInvoice(i);
      }
      const r = await callFn<unknown>(d, a, "select app.payment_card_remove($1::uuid[]) as v", [
        invoices.map((i) => i.id),
      ]);
      if (r.error === "forbidden") return FORBIDDEN;
      if (r.error === "charging") return fromCatalog("E-PAY-008", 409);
      if (!r.data) return down(where, { name: r.error ?? "empty" });
      if (cards && method_ref) await cards.detachCard(method_ref).catch((e) => log("カードを外せなかった", e));
      return { status: 200, body: { data: paymentOf(r.data, d) } };
    } catch (e) {
      if (isDown(e)) return down(where, e);
      // 取り消しを断られた（いま引き落としの最中）
      if ((e as CardProviderError).kind === "refused") {
        log(where, e);
        return fromCatalog("E-PAY-008", 409);
      }
      return unreachable(where, e);
    }
  };
}
