// 運営がカードの引き落としを始める口（K-2043・chargeOpsCardInvoices・POST /api/v1/ops/invoices/card-charges・D-202.3・関門 C2・C7）。
//   体なし。待っている請求書を DB が取り（app.ops_card_charge_claim・額も DB の請求書のまま）、1 枚ずつ決済の会社の請求書にして引き落とす。
//   順（1 枚）：前に作った物を探す → 無ければ下書きを作る → 額の行を足す → 額が同じか確かめる → 確定（引き落とし）→ 始めた印と参照を残す。
//   どこで止まっても次は続きから（参照か、作る時に付けた請求書の番号で探す・冪等の鍵 inv:<請求書>:…）。同じ請求書を 2 回引き落とさない。
//   1 枚が落ちてもほかは続け、落ちた物は待ちに戻して数を failed に返す（握りつぶさない）。結果（払われた・通らない）は受け口に届く。
//   お金の人と本人確認の取り直しは入口（契約の ops:money・step_up always）。ログに会社・額・参照を出さない
import type pg from "pg";
import { CardProviderError, type CardProvider } from "@kaname/billing";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { opsErrorReply, opsTx } from "./db.js";

export interface CardChargeDeps {
  appPool: pg.Pool;
  cards: () => CardProvider | null;
}
interface Row {
  id: string;
  tenant_id: string;
  month: string;
  amount: number;
  plan_name: string;
  ref: string | null;
  customer: string;
  method_ref: string;
  charge_on: string | null;
}
const WHERE = "card-charges";
/** 1 回の要求で始め続ける時間の上限。超えたら残りは待ちに戻し、left で知らせる（要求を長くつかまない） */
const BUDGET_MS = 25_000;

const kindOf = (e: unknown): string =>
  e instanceof CardProviderError
    ? `${e.kind}:${e.code ?? "-"}`
    : String((e as { code?: unknown } | null)?.code ?? (e as Error | null)?.name ?? "Error");

/** seen は、途中で落ちても参照を残せるように、作れた時点で知らせる */
async function startOne(cards: CardProvider, r: Row, seen: (ref: string) => void): Promise<void> {
  const [y, m] = r.month.split("-");
  const description = `Kaname ${r.plan_name} ${y} 年 ${Number(m)} 月分`.replace(/\s+/g, " ");
  let inv = r.ref ? await cards.getInvoice(r.ref) : await cards.findInvoice(r.customer, r.id);
  inv ??= await cards.createInvoice(
    { customer: r.customer, card: r.method_ref, tenantId: r.tenant_id, invoiceId: r.id, description },
    `inv:${r.id}:${r.method_ref}:create`,
  );
  seen(inv.ref);
  if (inv.status === "draft") {
    if (inv.total === 0) {
      await cards.addLine(
        { customer: r.customer, invoice: inv.ref, amount: r.amount, description },
        `inv:${r.id}:${inv.ref}:item`,
      );
      inv = await cards.getInvoice(inv.ref);
    }
    if (inv.total !== r.amount) throw new CardProviderError("refused", null, "amount_mismatch");
    await cards.start(inv.ref, r.method_ref, r.charge_on);
  } else if (inv.status !== "open" && inv.status !== "paid") {
    throw new CardProviderError("refused", null, `invoice_${inv.status}`);
  }
}

export function createChargeOpsCardInvoices(d: CardChargeDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const cards = d.cards();
    if (!cards) return { status: 409, body: kanameError("E-PAY-007").toJSON() };
    let got: { rows: Row[]; left: number };
    try {
      got = await opsTx(d.appPool, a.ctx, async (cl) => {
        const q = await cl.query<{ v: { rows: Row[]; left: number } }>("select app.ops_card_charge_claim() as v");
        return q.rows[0]!.v;
      });
    } catch (e) {
      return opsErrorReply(e, WHERE);
    }
    const until = Date.now() + BUDGET_MS;
    const count = { started: 0, failed: 0, left: Number(got.left) };
    const settle = (id: string, ref: string | null, ok: boolean) =>
      opsTx(d.appPool, a.ctx, (cl) => cl.query("select app.ops_card_charge_result($1, $2, $3)", [id, ref, ok]));
    // 戻せなくても、設定の「やり直すまでの分」の後に次の回が拾う
    const release = (id: string, ref: string | null) =>
      settle(id, ref, false).catch((e: unknown) => console.error(`[ops] ${WHERE} 待ちに戻せなかった（${kindOf(e)}）`));
    for (const r of got.rows) {
      if (Date.now() > until) {
        await release(r.id, r.ref);
        count.left += 1;
        continue;
      }
      let ref = r.ref;
      try {
        await startOne(cards, r, (x) => (ref = x));
        await settle(r.id, ref, true);
        count.started += 1;
      } catch (e) {
        console.error(`[ops] ${WHERE} 引き落としを始められなかった（${kindOf(e)}）`);
        await release(r.id, ref);
        count.failed += 1;
      }
    }
    return { status: 200, body: { data: count } };
  };
}
