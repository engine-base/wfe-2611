// K-2029「プランごとの上限の行と知らせる %・案で名前を変える・おすすめ」の単体の試験（画面の外の、決まった形だけ）：
//   口の値（listOpsPlans の 1 行・案の changes）→ 小窓の値 → 誤りの字 → 口の体（変えた鍵だけ）→ 決める頁・箱の字
//   （features/F12/ops2/plan-shape.ts と、plans-shape.ts の planBox・plan-add-shape.ts の addBody）。
//   ブラウザ・口は使わない。数・単位・% はどれも試験の中だけの見本。行 ID は 11_tickets/K-2029.md の表
import { describe, expect, it } from "vitest";
import {
  QUOTA_MAX,
  addQuotaRow,
  hasShapeErrors,
  nameBody,
  nameError,
  notifyText,
  quotaText,
  recommendDone,
  recommendView,
  removeQuotaRow,
  setQuotaRow,
  shapeBody,
  shapeChanges,
  shapeErrors,
  shapeFormOf,
  shapeNowOf,
  shapeRows,
  shapeSummary,
  type PlanQuota,
  type PlanShapeForm,
  type PlanShapeNow,
  type QuotaRow,
} from "../features/F12/ops2/plan-shape";
import { addBody, addErrors, emptyAddForm } from "../features/F12/ops2/plan-add-shape";
import { historyItem, planBox } from "../features/F12/ops2/plans-shape";
import { PLANS_A } from "../tests/k/ops-plans-mock";

const FILES: PlanQuota = {
  key: "q0f1e2d3c",
  label: "ファイルの量（月）",
  amount: 100,
  unit: "GB",
  note: "",
};
const EXTRA: PlanQuota = { key: "q1a2b3c4d", label: "追加の分", amount: null, unit: "", note: "使った分だけ請求" };
const NOW2: PlanShapeNow = { member_limit: 10, quotas: [FILES, EXTRA], notify_percent: 60 };
const NOW0: PlanShapeNow = { member_limit: 10, quotas: [], notify_percent: null };
const row = (o: Partial<QuotaRow> = {}): QuotaRow => ({ key: "", label: "行", amount: "1", unit: "", note: "", ...o });
const form = (o: Partial<PlanShapeForm> = {}): PlanShapeForm => ({ membersNone: false, quotas: [], notify: "", ...o });
/** 運営が用意する API の上限が無いプランの箱の行（K-2059） */
const MANAGED_NONE = ["運営が用意する API の上限（月）", "上限なし"];
const E_LABEL = "名前を入れてください";
const E_LABEL_MAX = "名前は 40 字までです";
const E_SAME = "同じ名前の行がもうあります";
const E_AMOUNT = "0 〜 2,000,000,000 の整数で入れてください（数で決めないなら空のまま）";
const E_UNIT = "単位は 20 字までです";
const E_NOTE = "説明は 200 字までです";
const E_EITHER = "数か説明のどちらかを入れてください";
const E_NOTIFY = "1 〜 100 の整数で入れてください（決めないなら空のまま）";

describe("K-2029 口の値 → 小窓の値", () => {
  it("K2029-UT-001 shapeNowOf：鍵が全部在る行は値のまま。quotas・notify_percent の鍵が無い行（今までの答え）は quotas []・notify_percent null・人数はそのまま。人数の鍵も無ければ null", () => {
    expect(shapeNowOf({ member_limit: 10, quotas: [FILES, EXTRA], notify_percent: 60 })).toEqual(NOW2);
    expect(shapeNowOf({ member_limit: null, quotas: [], notify_percent: null })).toEqual({
      member_limit: null,
      quotas: [],
      notify_percent: null,
    });
    expect(shapeNowOf(PLANS_A[1]!)).toEqual(NOW0);
    expect(shapeNowOf({})).toEqual({ member_limit: null, quotas: [], notify_percent: null });
  });

  it("K2029-UT-002 shapeFormOf：案なしは今の値（数なしは空・% なしは空）。案の changes に鍵が在ればその値（人数 null はチェックが付く）。鍵が無い案は今の値。今が上限なしのプランはチェックが付いている", () => {
    expect(shapeFormOf(NOW2)).toEqual({
      membersNone: false,
      quotas: [
        { key: "q0f1e2d3c", label: "ファイルの量（月）", amount: "100", unit: "GB", note: "" },
        { key: "q1a2b3c4d", label: "追加の分", amount: "", unit: "", note: "使った分だけ請求" },
      ],
      notify: "60",
    });
    expect(shapeFormOf(NOW0)).toEqual({ membersNone: false, quotas: [], notify: "" });
    expect(shapeFormOf(NOW2, { member_limit: null, quotas: [EXTRA], notify_percent: null })).toEqual({
      membersNone: true,
      quotas: [{ key: "q1a2b3c4d", label: "追加の分", amount: "", unit: "", note: "使った分だけ請求" }],
      notify: "",
    });
    expect(shapeFormOf(NOW2, { member_limit: 12 })).toEqual(shapeFormOf(NOW2));
    expect(shapeFormOf(NOW2, {})).toEqual(shapeFormOf(NOW2));
    expect(shapeFormOf({ ...NOW0, member_limit: null }).membersNone).toBe(true);
    expect(shapeFormOf({ ...NOW0, member_limit: null }, { member_limit: 5 }).membersNone).toBe(false);
  });
});

describe("K-2029 誤りの字", () => {
  it("K2029-UT-003 shapeErrors：名前が空・41 字・同じ名前（後ろの行だけ）、数が -1・1.5・全角・上限の外、単位 21 字、説明 201 字、数も説明も空、% が 0・101・1.5・全角", () => {
    const e = shapeErrors(
      form({
        quotas: [
          row({ label: "  " }),
          row({ label: "あ".repeat(41) }),
          row({ label: "同じ" }),
          row({ label: " 同じ " }),
          row({ label: "負", amount: "-1" }),
          row({ label: "小数", amount: "1.5" }),
          row({ label: "全角", amount: "２０" }),
          row({ label: "外", amount: "2000000001" }),
          row({ label: "単位", unit: "あ".repeat(21) }),
          row({ label: "説明", note: "あ".repeat(201) }),
          row({ label: "どちらも無い", amount: "", note: "  " }),
        ],
      }),
    );
    expect(e.rows).toEqual({
      0: { label: E_LABEL },
      1: { label: E_LABEL_MAX },
      3: { label: E_SAME },
      4: { amount: E_AMOUNT },
      5: { amount: E_AMOUNT },
      6: { amount: E_AMOUNT },
      7: { amount: E_AMOUNT },
      8: { unit: E_UNIT },
      9: { note: E_NOTE },
      10: { amount: E_EITHER },
    });
    expect(hasShapeErrors(e)).toBe(true);
    for (const notify of ["0", "101", "1.5", "６０", "-1", "abc"]) {
      const n = shapeErrors(form({ notify }));
      expect([n.notify, n.rows, hasShapeErrors(n)], notify).toEqual([E_NOTIFY, {}, true]);
    }
  });

  it("K2029-UT-004 shapeErrors：数 0 と 2000000000・数が空で説明あり・名前 40 字・単位 20 字・説明 200 字・% が 1・100・空・行 0 は誤りなし", () => {
    const fine = form({
      quotas: [
        row({ label: "あ".repeat(40), amount: "0", unit: "い".repeat(20), note: "う".repeat(200) }),
        row({ label: "上の境", amount: "2000000000" }),
        row({ label: "説明だけ", amount: "", note: "使った分だけ請求" }),
      ],
    });
    for (const notify of ["1", "100", ""]) {
      const e = shapeErrors({ ...fine, notify });
      expect([e, hasShapeErrors(e)], notify).toEqual([{ rows: {} }, false]);
    }
    expect(shapeErrors(form())).toEqual({ rows: {} });
  });
});

describe("K-2029 行を足す・外す・直す", () => {
  it("K2029-UT-005 addQuotaRow は 20 行で止まり、足した行は key も 4 欄も空。removeQuotaRow はその行だけ外す。setQuotaRow はその行のその欄だけ変える。どれも渡した値を書き換えない", () => {
    expect(QUOTA_MAX).toBe(20);
    const start = form({ quotas: [row({ key: "a", label: "一" }), row({ key: "b", label: "二" })] });
    const frozen = JSON.stringify(start);
    const one = addQuotaRow(start);
    expect(one.quotas).toHaveLength(3);
    expect(one.quotas[2]).toEqual({ key: "", label: "", amount: "", unit: "", note: "" });
    expect(one).not.toBe(start);
    expect(one.quotas).not.toBe(start.quotas);
    let f = start;
    for (let i = 0; i < 21; i += 1) f = addQuotaRow(f);
    expect(f.quotas).toHaveLength(20);
    expect(addQuotaRow(f).quotas).toHaveLength(20);
    expect(removeQuotaRow(start, 0).quotas.map((q) => q.label)).toEqual(["二"]);
    expect(removeQuotaRow(start, 5).quotas.map((q) => q.label)).toEqual(["一", "二"]);
    const set = setQuotaRow(start, 1, { amount: "300", unit: "回" });
    expect(set.quotas).toEqual([
      row({ key: "a", label: "一" }),
      row({ key: "b", label: "二", amount: "300", unit: "回" }),
    ]);
    expect([set.membersNone, set.notify]).toEqual([false, ""]);
    expect(JSON.stringify(start)).toBe(frozen);
  });
});

describe("K-2029 小窓の値 → 口の体", () => {
  it("K2029-UT-006 shapeBody：変えた鍵だけを返す。何も変えないと {}・行を足すと quotas（今ある行は key つき・足した行は key の鍵なし・前後の空白が落ちる）・全部外すと quotas []・人数の上限を決めないは member_limit null（今が上限なしなら鍵なし）・% は数か null・誤りが在れば null", () => {
    const now = shapeFormOf(NOW2);
    expect(shapeBody(now, NOW2)).toEqual({});
    expect(shapeBody(shapeFormOf(NOW0), NOW0)).toEqual({});
    const added = setQuotaRow(addQuotaRow(now), 2, { label: "  ファイルの量  ", amount: "50", unit: " GB ", note: "" });
    expect(shapeBody(added, NOW2)).toEqual({
      quotas: [FILES, EXTRA, { label: "ファイルの量", amount: 50, unit: "GB", note: "" }],
    });
    expect(shapeBody({ ...now, quotas: [] }, NOW2)).toEqual({ quotas: [] });
    expect(shapeBody(setQuotaRow(now, 0, { amount: "", note: "数で決めない" }), NOW2)).toEqual({
      quotas: [{ ...FILES, amount: null, note: "数で決めない" }, EXTRA],
    });
    expect(shapeBody({ ...now, membersNone: true }, NOW2)).toEqual({ member_limit: null });
    const none: PlanShapeNow = { ...NOW2, member_limit: null };
    expect(shapeBody(shapeFormOf(none), none)).toEqual({});
    expect(shapeBody({ ...shapeFormOf(NOW0), notify: "60" }, NOW0)).toEqual({ notify_percent: 60 });
    expect(shapeBody({ ...now, notify: "" }, NOW2)).toEqual({ notify_percent: null });
    expect(shapeBody({ ...now, notify: "70", membersNone: true, quotas: [] }, NOW2)).toEqual({
      member_limit: null,
      quotas: [],
      notify_percent: 70,
    });
    expect(shapeBody({ ...now, notify: "101" }, NOW2)).toBeNull();
    expect(shapeBody(addQuotaRow(now), NOW2)).toBeNull();
  });
});

describe("K-2029 字", () => {
  it("K2029-UT-007 quotaText は 数（桁区切り）＋単位＋（説明）、数なしは説明。notifyText は「N% で知らせる」か「決めていない」。shapeSummary は升の 1 行", () => {
    expect(quotaText(FILES)).toBe("100 GB");
    expect(quotaText({ ...FILES, amount: 1_000_000, unit: "回", note: "月ごと" })).toBe("1,000,000 回（月ごと）");
    expect(quotaText(EXTRA)).toBe("使った分だけ請求");
    expect(quotaText({ ...FILES, amount: 5, unit: "" })).toBe("5");
    expect(quotaText({ ...FILES, amount: 0, unit: "件" })).toBe("0 件");
    expect([notifyText(60), notifyText(null), notifyText(undefined)]).toEqual([
      "60% で知らせる",
      "決めていない",
      "決めていない",
    ]);
    expect(shapeSummary(shapeFormOf(NOW2))).toBe(
      "上限の行 2 行 ・ 人数 上の欄の値 ・ 知らせ 60% ・ 運営が用意する API 上限なし",
    );
    expect(shapeSummary(form({ membersNone: true }))).toBe(
      "上限の行 0 行 ・ 人数 上限なし ・ 知らせ 決めていない ・ 運営が用意する API 上限なし",
    );
  });

  it("K2029-UT-008 shapeRows：案の changes に鍵が在る物だけ、人数・上限の行・知らせ の順に「前 → 後」。鍵が無ければ 0 行。0 行は「なし」", () => {
    const all = shapeRows({
      before: { price_monthly: 15000, member_limit: 10, quotas: [], notify_percent: null },
      changes: { price_monthly: 15000, member_limit: null, quotas: [FILES, EXTRA], notify_percent: 60 },
    });
    expect(all).toEqual([
      ["人数", "10 人まで → 上限なし"],
      ["上限の行", "なし → ファイルの量（月） 100 GB、追加の分 使った分だけ請求"],
      ["知らせ", "決めていない → 60% で知らせる"],
    ]);
    expect(
      shapeRows({
        before: { price_monthly: 15000, member_limit: 10, quotas: [FILES] },
        changes: { price_monthly: 18000, member_limit: 12, quotas: [] },
      }),
    ).toEqual([["上限の行", "ファイルの量（月） 100 GB → なし"]]);
    expect(
      shapeRows({
        before: { price_monthly: 15000, member_limit: 10, notify_percent: 60 },
        changes: { price_monthly: 15000, member_limit: 10, notify_percent: null },
      }),
    ).toEqual([["知らせ", "60% で知らせる → 決めていない"]]);
    expect(
      shapeRows({
        before: { price_monthly: 15000, member_limit: 10 },
        changes: { price_monthly: 18000, member_limit: 12 },
      }),
    ).toEqual([]);
  });

  it("K2029-UT-009 planBox：上限の行と知らせる % の在る行は、今までの行の後ろに上限の行ごとの行と「知らせ」が足される。鍵の無い行は今までと同じ。人数が null の行でも落ちない。addBody：チェックを付けると member_limit null・quotas []、付けなければ今までの 6 鍵だけ", () => {
    const team = PLANS_A[1]!;
    const base = planBox(team).rows;
    expect(planBox({ ...team, quotas: [FILES, EXTRA], notify_percent: 60 }).rows).toEqual([
      ...base,
      MANAGED_NONE,
      ["ファイルの量（月）", "100 GB"],
      ["追加の分", "使った分だけ請求"],
      ["知らせ", "60% で知らせる"],
    ]);
    expect(planBox({ ...team, quotas: [], notify_percent: null }).rows).toEqual([...base, MANAGED_NONE]);
    expect(planBox(team).rows).toEqual(base);
    const none = planBox({
      ...team,
      member_limit: null,
      facts: [{ label: "人数", value: "上限なし" }, team.facts[1]!],
    });
    expect(none.rows[0]).toEqual(["人数", "上限なし"]);

    const filled = {
      ...emptyAddForm("team"),
      name: "スタート",
      price: "8000",
      members: "5",
      trial: "14",
      reason: "足す",
    };
    const plain = {
      name: "スタート",
      price_monthly: 8000,
      member_limit: 5,
      trial_days: 14,
      base_plan_key: "team",
      reason: "足す",
    };
    expect(addBody(filled)).toEqual(plain);
    expect(addBody({ ...filled, membersNone: false, noQuotas: false })).toEqual(plain);
    const open = { ...filled, members: "", membersNone: true, noQuotas: true };
    expect(addErrors(open)).toEqual({});
    expect(addBody(open)).toEqual({ ...plain, member_limit: null, quotas: [] });
    expect(addErrors({ ...filled, members: "" }).members).toBe("1 〜 10,000 の整数で入れてください");
  });
});

describe("K-2029 名前を変える・おすすめ", () => {
  const PLANS = PLANS_A.map((p) => ({ plan_key: p.plan_key, name: p.name }));

  it("K2029-UT-010 nameError：空・空白だけは「名前を入れてください」・41 字は「名前は 40 字までです」・ほかのプランと同じは「同じ名前のプランがもうあります」。今の名前のまま・40 字・前後に空白の付いた新しい名前は誤りなし。nameBody：今と違う時だけ、前後の空白を落とした name を返す", () => {
    expect([nameError("", PLANS, "team"), nameError("   ", PLANS, "team")]).toEqual([
      "名前を入れてください",
      "名前を入れてください",
    ]);
    expect(nameError("あ".repeat(41), PLANS, "team")).toBe("名前は 40 字までです");
    expect(nameError("ビジネス", PLANS, "team")).toBe("同じ名前のプランがもうあります");
    expect(nameError(" ビジネス ", PLANS, "team")).toBe("同じ名前のプランがもうあります");
    expect([
      nameError("チーム", PLANS, "team"),
      nameError("あ".repeat(40), PLANS, "team"),
      nameError("  チームプラス  ", PLANS, "team"),
      nameError("ビジネス", PLANS, "business"),
    ]).toEqual([undefined, undefined, undefined, undefined]);
    expect(nameBody("チーム", "チーム")).toEqual({});
    expect(nameBody("  チーム  ", "チーム")).toEqual({});
    expect(nameBody("  チームプラス  ", "チーム")).toEqual({ name: "チームプラス" });
  });

  it("K2029-UT-011 shapeChanges：案の changes に鍵が在る物だけ、名前・人数・上限の行・知らせ の順に { label, from, to }。名前だけの案は 1 行。鍵が無ければ 0 行。shapeRows は同じ並びの「前 → 後」（名前の行も入る）", () => {
    const p = {
      before: { price_monthly: 15000, member_limit: 10, name: "チーム", quotas: [], notify_percent: null },
      changes: {
        price_monthly: 15000,
        member_limit: null,
        name: "チームプラス",
        quotas: [FILES],
        notify_percent: 60,
      },
    };
    expect(shapeChanges(p)).toEqual([
      { label: "名前", from: "チーム", to: "チームプラス" },
      { label: "人数", from: "10 人まで", to: "上限なし" },
      { label: "上限の行", from: "なし", to: "ファイルの量（月） 100 GB" },
      { label: "知らせ", from: "決めていない", to: "60% で知らせる" },
    ]);
    expect(shapeRows(p)[0]).toEqual(["名前", "チーム → チームプラス"]);
    expect(shapeRows(p)).toHaveLength(4);
    expect(
      shapeChanges({
        before: { price_monthly: 15000, member_limit: 10, name: "チーム" },
        changes: { price_monthly: 15000, member_limit: 10, name: "チームプラス" },
      }),
    ).toEqual([{ label: "名前", from: "チーム", to: "チームプラス" }]);
    expect(
      shapeChanges({
        before: { price_monthly: 15000, member_limit: 10 },
        changes: { price_monthly: 18000, member_limit: 12 },
      }),
    ).toEqual([]);
  });

  it("K2029-UT-012 recommendView：recommended が真の行は mark・can_recommend が真の行は act・どちらの鍵も無い行（今までの答え）と偽の行は null。recommendDone は知らせの字。historyItem：plan.recommend の行は「が <プランの名前> をおすすめにした」（版の字・値段・人数の字は無い）", () => {
    const team: { recommended?: boolean; can_recommend?: boolean } & (typeof PLANS_A)[number] = PLANS_A[1]!;
    expect(recommendView({ ...team, recommended: true, can_recommend: false })).toBe("mark");
    expect(recommendView({ ...team, recommended: false, can_recommend: true })).toBe("act");
    expect(recommendView({ ...team, recommended: false, can_recommend: false })).toBeNull();
    expect(recommendView(team)).toBeNull();
    // 印が真なら、can_recommend が真で来ても札だけ（おすすめの行に「おすすめにする」は出さない）
    expect(recommendView({ ...team, recommended: true, can_recommend: true })).toBe("mark");
    expect(recommendDone("ビジネス")).toBe(
      "ビジネスをおすすめにしました。顧客の「支払い方法を登録する」と「プランを変える」に札が出ます",
    );
    const item = historyItem({
      id: "h1",
      at: "2026-11-09T01:00:00Z",
      actor_name: "高本 聖斗",
      action: "plan.recommend",
      plan_name: "ビジネス",
      to_version: null as unknown as number,
      reason: null,
      price: null,
      members: null,
    });
    expect([item.who, item.text]).toEqual(["高本", "が ビジネス をおすすめにした"]);
    expect("detail" in item).toBe(false);
  });
});
