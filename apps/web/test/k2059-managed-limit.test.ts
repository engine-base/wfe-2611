// K-2059「運営が用意する API の上限を、運営のプランの画面から付ける・変える・外す」の単体の試験（画面の外の、決まった形だけ）。
//   行 ID は 11_tickets/K-2059.md の表と 1 対 1。数はどれも試験の中だけの見本
import { describe, expect, it } from "vitest";
import {
  MANAGED_LABEL,
  QUOTA_MAX,
  addQuotaRow,
  managedLimitOf,
  managedQuota,
  setManaged,
  setQuotaRow,
  shapeBody,
  shapeChanges,
  shapeErrors,
  shapeFormOf,
  shapeSummary,
  type PlanQuota,
  type PlanShapeNow,
} from "../features/F12/ops2/plan-shape";
import { addFacts } from "../features/F12/ops2/plan-add-shape";
import { planBox, type PlanProposal } from "../features/F12/ops2/plans-shape";
import { costRows, permitRows } from "../features/V2/ops-llm/limits";
import { decided, formOf, changeProposal, quotasOf } from "../features/V2/ops-plans/shape";
import { PLAN_DEFS } from "../features/V2/plans-sample";
import { PLANS_A } from "../tests/k/ops-plans-mock";

const KEY = "llm_managed";
const FILES: PlanQuota = { key: "q0f1e2d3c", label: "ファイルの量", amount: 50, unit: "GB", note: "" };
const now = (quotas: PlanQuota[]): PlanShapeNow => ({ member_limit: 10, quotas, notify_percent: null });
const E_MANAGED = "1 〜 99,999 の整数で入れてください";

describe("K-2059 運営が用意する API の上限", () => {
  it("K2059-UT-001 付ける・変える・外す：体の quotas に本体の鍵の行が 1 つだけ入り、ほかの行はそのまま。外すとその行だけが消える。何も変えなければ鍵を送らない", () => {
    const none = now([FILES]);
    const opened = setManaged(shapeFormOf(none), true);
    const put = setQuotaRow(opened, 0, { amount: "300" });
    expect(shapeBody(put, none)).toEqual({ quotas: [managedQuota(300), FILES] });
    expect(managedQuota(300).key).toBe(KEY);
    const has = now([managedQuota(300), FILES]);
    expect(shapeBody(shapeFormOf(has), has)).toEqual({});
    expect(setManaged(shapeFormOf(has), true)).toEqual(shapeFormOf(has));
    expect(shapeBody(setQuotaRow(shapeFormOf(has), 0, { amount: "500" }), has)).toEqual({
      quotas: [managedQuota(500), FILES],
    });
    expect(shapeBody(setManaged(shapeFormOf(has), false), has)).toEqual({ quotas: [FILES] });
  });

  it("K2059-UT-002 誤り：空・0・100000・1.5・-1 は欄の数の誤り。1 と 99999 は通る。同じ名前の行の誤りはほかの行に出る。20 行で一杯なら付けられない", () => {
    const at = (amount: string) => shapeErrors(setQuotaRow(setManaged(shapeFormOf(now([])), true), 0, { amount }));
    for (const v of ["", "0", "100000", "1.5", "-1"]) expect(at(v).rows, v).toEqual({ 0: { amount: E_MANAGED } });
    for (const v of ["1", "99999"]) expect(at(v), v).toEqual({ rows: {} });
    const dup = shapeFormOf(now([{ ...FILES, label: MANAGED_LABEL }, managedQuota(5)]));
    expect(shapeErrors(dup).rows).toEqual({ 0: { label: "同じ名前の行がもうあります" } });
    let full = shapeFormOf(now([]));
    for (let i = 0; i < QUOTA_MAX; i += 1) full = addQuotaRow(full);
    expect(setManaged(full, true).quotas.some((q) => q.key === KEY)).toBe(false);
  });

  it("K2059-UT-003 字：升・箱・決める頁・足すプランの決める頁に、上限の数か「上限なし」が出る。鍵の字はどこにも出ない。範囲の外の数は「上限なし」と読む（DB と同じ）", () => {
    const has = now([managedQuota(1200), FILES]);
    expect(shapeSummary(shapeFormOf(has))).toBe(
      "上限の行 1 行 ・ 人数 上の欄の値 ・ 知らせ 決めていない ・ 運営が用意する API 1,200 万トークン相当",
    );
    const team = PLANS_A[1]!;
    const box = planBox({ ...team, quotas: has.quotas }).rows;
    expect(box).toContainEqual([MANAGED_LABEL, "1,200 万トークン相当"]);
    expect(planBox({ ...team, quotas: [] }).rows).toContainEqual([MANAGED_LABEL, "上限なし"]);
    const set = shapeChanges({ before: { quotas: [FILES] }, changes: { quotas: has.quotas } });
    expect(set).toEqual([{ label: MANAGED_LABEL, from: "上限なし", to: "1,200 万トークン相当" }]);
    const off = shapeChanges({ before: { quotas: has.quotas }, changes: { quotas: [] } });
    expect(off).toEqual([
      { label: MANAGED_LABEL, from: "1,200 万トークン相当", to: "上限なし" },
      { label: "上限の行", from: "ファイルの量 50 GB", to: "なし" },
    ]);
    const add = addFacts({
      plan_name: "スタート",
      before: {},
      changes: { quotas: has.quotas },
    } as unknown as PlanProposal);
    expect(add).toContainEqual([MANAGED_LABEL, "1,200 万トークン相当"]);
    expect(JSON.stringify([box, set, off, add])).not.toContain(KEY);
    const odd = (amount: number | null) => managedLimitOf([{ ...managedQuota(1), amount }]);
    expect([odd(null), odd(0), odd(100_000), odd(1), odd(99_999)]).toEqual([null, null, null, 1, 99_999]);
  });

  it("K2059-UT-004 下見も本体と同じ鍵：見本の上限は本体の鍵の行になり、案で変えて決めると見本の上限が替わる。外して決めると上限なしになる", () => {
    const d = PLAN_DEFS.find((p) => p.key === "team")!;
    expect(quotasOf(d)).toEqual([managedQuota(d.llmLimit!)]);
    const { form, extra } = formOf(d, undefined);
    const after = (shape: typeof extra.shape) => {
      const base = { d, form, state: "waiting" as const, prev: undefined, id: "x", at: "2026-12-29T00:00:00Z" };
      return decided([d], changeProposal({ ...base, extra: { ...extra, shape } }))[0]!.llmLimit;
    };
    expect(after(setQuotaRow(extra.shape, 0, { amount: "777" }))).toBe(777);
    expect(after(setManaged(extra.shape, false))).toBeUndefined();
  });

  it("K2059-UT-005 AI の動かし方と使用量：上限の無い会社は、許可の表に使った量と「上限なし」が出て、棒と費用の行は出ない。使っていない会社には出ない", () => {
    const c = {
      id: "a",
      company: "会社",
      planKey: "business",
      route: "",
      routeClosed: "",
      status: "allowed" as const,
      used: 3,
      toldBy: null,
    };
    const rows = permitRows([c, { ...c, id: "b", used: null }], [], {});
    expect(rows.map((r) => [r.usage, r.unlimited])).toEqual([
      [null, "3 万（上限なし）"],
      [null, undefined],
    ]);
    expect(costRows([c], [], {})).toEqual([]);
  });
});
