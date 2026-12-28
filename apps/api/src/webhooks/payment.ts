// 決済の会社からの知らせの受け口 POST /api/webhooks/payment（K-2043・D-206・関門 C7・C2）。server.ts が /api/webhooks に差す（契約の口の外・ログインなし）。
//   順：設定が無い 404 → 体の大きさ 413 → 署名（生の体・時刻のずれ・関門 C7）400 → 許した種類だけ → DB の関数 1 回（app.payment_event_apply）。
//   同じ出来事の 2 回目は何も書かず 200（DB の一意の索引）。書けなければ 500 を返し、決済の会社の送り直しに任せる（握りつぶさない）。
//   知らない顧客・要らない種類は 200（送り直させない）。ログは種類と結末だけ（体・参照・額を出さない）
import { Hono, type Context } from "hono";
import type pg from "pg";
import { isCardEventType, type CardProvider } from "@kaname/billing";
import { kanameError } from "@kaname/errors";
import { readBodyLimited, TOO_LARGE } from "../contract/op.js";

export interface PaymentWebhookDeps {
  appPool: pg.Pool;
  cards?: CardProvider | null;
}
const APPLIED: ReadonlySet<string> = new Set(["done", "duplicate", "ignored", "unknown"]);

async function receive(d: PaymentWebhookDeps, c: Context): Promise<Response> {
  if (!d.cards) return c.json({ error: "not_found", code: "NOT_FOUND" }, 404);
  const raw = await readBodyLimited(c);
  if (raw === null) return c.json(TOO_LARGE, 413);
  const event = d.cards.readEvent(raw, c.req.header("stripe-signature") ?? null);
  if (!event) {
    console.error("[billing] 決済の知らせの署名が合わない（処理していない）");
    return c.json(kanameError("E-PAY-005").toJSON(), 400);
  }
  if (!isCardEventType(event.type)) return c.json({ received: true }, 200);
  try {
    const r = await d.appPool.query<{ v: string }>("select app.payment_event_apply($1, $2, $3, $4::jsonb) as v", [
      event.id,
      event.type,
      event.customer,
      JSON.stringify(event.data),
    ]);
    const v = r.rows[0]?.v ?? "";
    if (!APPLIED.has(v)) throw new Error("unexpected");
    if (v === "unknown") console.error(`[billing] 決済の知らせの会社が分からない（${event.type}）`);
    return c.json({ received: true }, 200);
  } catch (e) {
    const x = e as { code?: unknown; name?: unknown };
    console.error(`[billing] 決済の知らせを書けなかった（${event.type}・${String(x.code ?? x.name ?? "Error")}）`);
    return c.json({ error: "unavailable", code: "E-PAGE-003" }, 500);
  }
}

export function paymentWebhookRoute(d: PaymentWebhookDeps): Hono {
  const app = new Hono();
  app.post("/payment", (c) => receive(d, c));
  return app;
}
