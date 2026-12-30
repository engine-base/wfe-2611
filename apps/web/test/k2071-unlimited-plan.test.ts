// K-2071 の単体の試験（画面の外の関数だけ・口もブラウザも使わない）。行 ID は 11_tickets/K-2071.md の表と 1 対 1。
//   人数の上限なし（member_limit が null）のプランを会社と運営の画面が受けて「人数の上限なし」と書く事と、
//   運営の許可がまだ無い会社の「AI の動かし方」の字に嘘が無い事を見る
import { describe, expect, it } from "vitest";
import { planChoices } from "../features/F12/billing-setup/setup-shape";
import {
  changeText,
  isMemberLimit,
  isPlan,
  limitText,
  planRowLine,
  planViews,
  type PlanIn,
} from "../features/F12/billing/plan-shape";
import { defaultNotice, historyItem, reviewFacts, type PlanProposal } from "../features/F12/ops2/plans-shape";
import { alertsOf, optionsOf, type LlmRoutesAnswer } from "../features/V2/llm-routes/shape";
import { HISTORY_A, proposalOf } from "../tests/k/ops-plans-mock";

const plan = (o: Partial<PlanIn> = {}): PlanIn => ({
  plan_key: "team",
  name: "のびのび",
  price_monthly: 8000,
  member_limit: null,
  current: false,
  can_choose: true,
  effective_from: "2026-12-30",
  summary: "",
  recommended: false,
  upgrade: null,
  upcoming: null,
  ...o,
});
const NOW = Date.parse("2026-12-30T03:00:00Z");
const upcoming = (member_limit: number | null): PlanIn["upcoming"] => ({
  price_monthly: 9000,
  member_limit,
  from_month: "2027-02",
  noticed_on: "2026-12-30",
});

describe("K-2071 会社の側の、人数の上限なし", () => {
  it("K2071-UN-001 答えの形：上限は数か null を通す。欄が無い・字は通さない（読めなかった扱い）", () => {
    expect([isPlan(plan()), isPlan(plan({ member_limit: 10 }))]).toEqual([true, true]);
    const without = { plan_key: "team", name: "のびのび" };
    expect([isPlan(without), isPlan({ ...without, member_limit: "10" }), isPlan(null)]).toEqual([false, false, false]);
    expect([null, 0, undefined, "3"].map(isMemberLimit)).toEqual([true, true, false, false]);
  });

  it("K2071-UN-002 字：設定の 1 行・小窓のプランの並び・支払い方法の画面のプランの並びは「人数の上限なし」。null や 0 人とは書かない。数の時は今までの字", () => {
    expect([limitText(null), limitText(10)]).toEqual(["人数の上限なし", "10 人まで"]);
    const meta = { members: 5, member_limit: null };
    expect(planRowLine([plan({ current: true })], meta, NOW).line).toBe(
      "のびのび ・ 人数の上限なし ・ いま 5 人 ・ 次の請求 01/01 ¥8,000",
    );
    expect(planViews([plan(), plan({ summary: "＋ ゲストを招く" })]).map((v) => v.limit)).toEqual([
      "人数の上限なし",
      "人数の上限なし ・ ＋ ゲストを招く",
    ]);
    expect(planChoices([plan({ current: true }), plan({ member_limit: 10 })]).map((c) => c.note)).toEqual([
      "いまのプラン。人数の上限なし。税別",
      "10 人まで。税別",
    ]);
  });

  it("K2071-UN-003 変わるお知らせ：数 → 上限なし・上限なし → 数・上限なしのまま・数 → 数の 4 通り", () => {
    const text = (now: number | null, next: number | null) =>
      changeText(plan({ member_limit: now, upcoming: upcoming(next) }))?.change;
    const of = (s: string) => `2027 年 2 月分から ¥9,000（税別）・ ${s}。それまでは今のまま`;
    expect([text(10, null), text(null, 10), text(null, null), text(10, 12)]).toEqual([
      of("人数の上限はなくなる"),
      of("人数は 10 人まで に変わる"),
      of("人数は上限なしのまま"),
      of("人数は 12 人まで に広がる"),
    ]);
  });
});

describe("K-2071 運営の側の、人数の上限なし", () => {
  const proposal = (before: number | null, after: number | null, o: Partial<Record<string, unknown>> = {}) =>
    proposalOf({
      before: { price_monthly: 8000, member_limit: before },
      changes: { member_limit: after },
      ...o,
    }) as unknown as PlanProposal;

  it("K2071-UN-004 値段の記録：上限をなくす・付ける・上限なしのまま・新しいプランの案・数どうし", () => {
    const detail = (action: string, from: number | null, to: number | null) =>
      historyItem({ ...HISTORY_A[0]!, action, price: null, reason: null, members: { from, to } }).detail;
    expect([
      detail("plan.propose", 10, null),
      detail("plan.decide", null, 10),
      detail("plan.decide", null, null),
      detail("plan.add", null, null),
      detail("plan.add", null, 5),
      detail("plan.decide", 10, 12),
    ]).toEqual([
      "人数 10 人 → 上限なし",
      "人数 上限なし → 10 人",
      "人数 上限なし",
      "人数 上限なし",
      "人数 5 人",
      "人数 10 → 12 人",
    ]);
  });

  it("K2071-UN-005 決める頁：上限なしに上限を付ける案は「上限なし → 10 人まで」の行が出る。新しいプランの案には前の値の行が無い", () => {
    const added = proposal(null, 5, { from_version: null, before: { price_monthly: null, member_limit: null } });
    expect(reviewFacts(proposal(null, 10), null, {}).members).toEqual(["上限なし", "10 人まで"]);
    expect(reviewFacts(proposal(10, 12), null, {}).members).toEqual(["10 人まで", "12 人まで"]);
    expect(reviewFacts(added, null, {}).members).toBeNull();
    expect(defaultNotice(added, null)).not.toContain("人数の上限");
  });

  it("K2071-UN-006 お知らせの既定の文：上限をなくす・付けるを書く。変わらない時は書かない", () => {
    expect(defaultNotice(proposal(10, null), null)).toContain("チームプランの人数の上限（10 人）をなくします。");
    expect(defaultNotice(proposal(null, 10), null)).toContain("チームプランの人数の上限を 10 人にします。");
    expect(defaultNotice(proposal(null, null), null)).not.toContain("人数の上限");
  });
});

describe("K-2071 運営の許可がまだ無い会社の、AI の動かし方", () => {
  const answer = (allowed: boolean): LlmRoutesAnswer => {
    const managed = { key: "managed", label: "運営マネージド", selectable: allowed, reason: allowed ? null : "x" };
    return {
      default_route: "bridge",
      offline_route: "wait",
      routes: [{ ...managed, note: "運営のキーで動きます。", needs_allow: true, member_side: false }],
      offline_routes: [{ ...managed, note: "上限に近づくと、お知らせが届きます。" }],
      managed_allowed: allowed,
      keys: [
        {
          provider: "anthropic",
          label: "Anthropic",
          state: "invalid",
          by: null,
          since: null,
          checked_at: null,
          alert_acknowledged: false,
        },
      ],
      usage: { period_start: "2026-12-01", managed: { tokens: 0, limit: null }, byok: [] },
      overage_acknowledged: false,
    };
  };

  it("K2071-UN-007 運営マネージドの行：許可が無い間は、頼み方と、許可の後に選べるようになる事を書く。許可の後は今までの字だけ", () => {
    const [before] = optionsOf(answer(false)).defaults;
    expect(before).toMatchObject({ disabled: true, pill: "運営の許可が要ります" });
    expect(before?.note).toBe(
      "運営のキーで動きます。使うには、「困ったとき・お知らせ」から運営に問い合わせて許可を頼んでください。許可されると、ここで選べるようになります。",
    );
    expect(optionsOf(answer(true)).defaults[0]?.note).toBe("運営のキーで動きます。");
  });

  it("K2071-UN-008 キーが無効の知らせ：許可が無い会社には、選べない運営マネージドへ戻す道を書かない", () => {
    expect(alertsOf(answer(false))[0]?.body).toContain("動かす道を Bridge に戻してください");
    expect(alertsOf(answer(false))[0]?.body).not.toContain("運営マネージド");
    expect(alertsOf(answer(true))[0]?.body).toContain("動かす道を Bridge か運営マネージドに戻してください");
  });
});
