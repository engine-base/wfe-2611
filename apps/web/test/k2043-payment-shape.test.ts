// K-2043 支払い方法（カード払いと請求書払いの両方）の単体の試験：口の答え → 画面の字。ブラウザ・口は使わない。行 ID は 11_tickets/K-2043.md の表
import { describe, expect, it } from "vitest";
import {
  brandText,
  cardText,
  isPayment,
  methodLine,
  paymentNotice,
  showsBank,
  whenText,
  type PaymentIn,
} from "../features/F12/billing/payment-shape";
import { termsText, type BillingIn } from "../features/F12/billing/billing-shape";
import {
  factsOf,
  fieldError,
  firstPlan,
  nextBill,
  nextFirst,
  planChoices,
} from "../features/F12/billing-setup/setup-shape";
import { payView } from "../features/F12/ops/ws-tenant-shape";
import { billRowView, methodText, queuedCount, type BillAnswer } from "../features/F12/ops2/bills-shape";
import { plansTaka } from "../tests/k/billing-mock";

const VISA = { brand: "visa", last4: "4242", expires_on: "2028-12-31" };
const pay = (over: Partial<PaymentIn> = {}): PaymentIn => ({
  method: "invoice",
  card: null,
  problem: null,
  transfer_due: false,
  charge_day: null,
  card_ready: true,
  publishable_key: null,
  ...over,
});
const onCard = (over: Partial<PaymentIn> = {}) => pay({ method: "card", card: VISA, ...over });
const billing = (payment: PaymentIn, free = false): BillingIn => ({
  terms: "振込の条件",
  payee: { lines: [] },
  contact: { company: "A", attn: "B", email: "c@example.test" },
  invoices: [],
  overdue: null,
  free,
  can_edit_contact: true,
  payment,
});
const NOW = Date.parse("2026-12-31T14:59:00Z");
const contact = { company: "A 社", attn: "経理", email: "c@example.test" };

describe("K-2043 支払い方法の字", () => {
  it("K2043-UN-001 支払い方法の行・条件・いつ払うか：知らないブランドは「カード」。引き落としの日が在ればその日を書く", () => {
    expect(methodLine(pay())).toBe("請求書払い（振込）");
    expect(methodLine(onCard())).toBe("カード Visa ···· 4242（有効期限 12/28）");
    expect(cardText({ ...VISA, expires_on: null })).toBe("Visa ···· 4242");
    expect(brandText("something_new")).toBe("カード");
    expect(termsText(billing(pay()))).toBe("振込の条件");
    expect(termsText(billing(onCard()))).toBe("カード払い ・ 請求書を出した日に引き落とします");
    expect(termsText(billing(onCard({ charge_day: 27 })))).toContain("27 日");
    expect(termsText(billing(onCard(), true))).toContain("無料のプラン");
    expect(whenText(27).card).toContain("27 日");
    expect(whenText(null).card).toContain("請求書を出した日");
  });

  it("K2043-UN-002 注意：引き落とせていない請求が先。カードで払う会社には振込を頼まない。前の振込の請求が残っていれば振込の字と振込先を出す", () => {
    const problem = { count: 1, amount_total: 16_500, month: "2026-11", deadline: "2026-12-08" };
    const one = paymentNotice(billing(onCard({ problem })), "振込の字")!;
    expect(one.title).toBe("カードから引き落とせませんでした");
    expect(one.body).toBe(
      "11 月分（¥16,500）を引き落とせていません。12/08 までに、別のカードを登録するか、請求書払いに変えてください。",
    );
    expect(paymentNotice(billing(onCard({ problem: { ...problem, count: 2 } })), undefined)!.body).toContain(
      "2 件の請求",
    );
    expect(paymentNotice(billing(pay()), undefined)).toBeUndefined();
    expect(paymentNotice(billing(pay()), "振込の字")!.body).toBe("振込の字");
    expect(paymentNotice(billing(onCard()), "振込の字")!.body).not.toContain("振込");
    expect(paymentNotice(billing(onCard({ transfer_due: true })), "振込の字")!.body).toBe("振込の字");
    expect([pay(), onCard(), onCard({ transfer_due: true })].map(showsBank)).toEqual([true, false, true]);
  });

  it("K2043-UN-003 答えの形が違えば読めない扱い（カードなのに中身が無い・知らない方法・用意の印が無い）", () => {
    expect([pay(), onCard()].every(isPayment)).toBe(true);
    for (const bad of [null, {}, { ...pay(), method: "cash" }, { ...pay(), method: "card" }, { method: "invoice" }])
      expect(isPayment(bad), JSON.stringify(bad)).toBe(false);
  });

  it("K2043-UN-004 プラン：いまのプランと変えられる物だけ。最初は払っているプラン・無料なら運営のおすすめ。次の請求日は上げる・下げる・そのままで分ける", () => {
    const plans = plansTaka();
    expect(planChoices(plans).map((p) => p.id)).toEqual(["team", "business"]);
    expect(firstPlan(plans)).toBe("team");
    const free = plans.map((p) => ({ ...p, current: p.plan_key === "free", can_choose: p.plan_key !== "free" }));
    expect(firstPlan(free)).toBe("business");
    expect(firstPlan([])).toBe("");
    const [none, team, business] = [free[0]!, plans[1]!, plans[2]!];
    expect(nextFirst(NOW)).toBe("2027/1/1");
    expect(nextBill(team, NOW)).toBe("2027/1/1");
    expect(nextBill(business, NOW)).toBe("2025/12/1（今月の残り 9 日分 ¥7,200 も一緒に）");
    expect(nextBill({ ...business, upgrade: null }, NOW)).toBe("2025/11/22 からこのプランに変わります");
    expect(nextBill(none, NOW)).toContain("請求はありません");
    const card = { setupId: "s", brand: "visa", last4: "4242", expiry: "12/28" };
    const facts = factsOf({ plan: team, method: "card", card, contact, now: NOW, retried: { charged: 1, failed: 2 } });
    expect(facts.map((f) => f.k)).toEqual([
      "プラン",
      "金額",
      "支払い方法",
      "次の請求日",
      "前の請求",
      "引き落とせなかった請求",
    ]);
    expect(facts[2]!.v).toBe("カード Visa ···· 4242（有効期限 12/28）");
    const inv = factsOf({ plan: team, method: "invoice", card: null, contact, now: NOW });
    expect(inv.find((f) => f.k === "請求書の宛先")!.v).toBe("A 社 経理 ・ c@example.test");
  });

  it("K2043-UN-005 カードの欄の誤り：空・途中・違う・期限切れを分ける。そろえば誤りなし", () => {
    const done = { empty: false, complete: true };
    expect(fieldError("number", done)).toBeUndefined();
    expect(fieldError("number", { empty: true, complete: false })).toBe("カード番号を入れてください");
    expect(fieldError("number", { empty: false, complete: false })).toBe("カード番号の桁が足りません");
    const wrong = (code: string) => ({ empty: false, complete: false, error: { code } });
    expect(fieldError("number", wrong("invalid_number"))).toBe("カード番号が違います");
    expect(fieldError("number", wrong("incomplete_number"))).toBe("カード番号の桁が足りません");
    expect(fieldError("expiry", wrong("invalid_expiry_year_past"))).toBe("有効期限が切れています");
  });

  it("K2043-UN-007 運営の一覧と会社の詳細：支払い方法の別と引き落としの進み・始めていない数。カードの入金は手で記録しない", () => {
    const row = (over: Partial<BillAnswer>): BillAnswer => ({
      id: "i",
      workspace: { id: "w", name: "会社" },
      plan_name: "チーム",
      month: "2026-11",
      amount_total: 16_500,
      state: "unpaid",
      paid_total: 0,
      difference: 16_500,
      due_on: "2026-12-31",
      can_record_payment: false,
      payment_method: "card",
      card_state: "queued",
      ...over,
    });
    const rows = [
      row({}),
      row({ card_state: "charging" }),
      row({ card_state: "failed" }),
      row({ card_state: "paid" }),
      row({ payment_method: "invoice", card_state: null }),
    ];
    expect(rows.map(methodText)).toEqual([
      "カード（引き落とし前）",
      "カード（引き落とし中）",
      "カード（引き落とせなかった）",
      "カード",
      "請求書払い",
    ]);
    expect(queuedCount(rows)).toBe(1);
    expect(billRowView(rows[0]!, new Date(NOW)).canPay).toBe(false);
    expect(payView(null)).toBeNull();
    const v = payView({ method: "card", card: VISA, problem: { count: 1, deadline: "2026-12-08" } })!;
    expect(v.label).toBe("カード Visa ···· 4242");
    expect(v.text).toContain("引き落とせていない請求が 1 件（12/08 まで）");
  });
});
