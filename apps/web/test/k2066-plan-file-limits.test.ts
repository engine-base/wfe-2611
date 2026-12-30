// K-2066 プランの「1 つのファイルの大きさ」と「ファイルの合計の量」の単体の試験（画面の外の、決まった形だけ）。
//   行 ID は 11_tickets/K-2066.md の表と 1 対 1。数はどれも試験の中だけの見本
import { describe, expect, it } from "vitest";
import {
  FILE_LIMITS,
  QUOTA_MAX,
  addQuotaRow,
  fileLimitOf,
  fileQuota,
  managedQuota,
  setFileLimit,
  setQuotaRow,
  shapeBody,
  shapeChanges,
  shapeErrors,
  shapeFormOf,
  shapeSummary,
  type PlanQuota,
  type PlanShapeNow,
} from "../features/F12/ops2/plan-shape";

const [MAX, TOTAL] = [FILE_LIMITS[0]!, FILE_LIMITS[1]!];
const OTHER: PlanQuota = { key: "q0f1e2d3c", label: "台帳の数", amount: 50, unit: "個", note: "" };
const now = (quotas: PlanQuota[]): PlanShapeNow => ({ member_limit: 10, quotas, notify_percent: null });

describe("K-2066 プランのファイルの上限", () => {
  it("K2066-UN-030 鍵と単位は口の約束と同じ。付ける・変える・外すで、その行だけが変わり、ほかの行は残る", () => {
    expect(FILE_LIMITS.map((x) => [x.key, x.unit])).toEqual([
      ["attachment_max", "MB"],
      ["attachment_total", "GB"],
    ]);
    const base = now([managedQuota(300), OTHER]);
    const put = setQuotaRow(setFileLimit(shapeFormOf(base), MAX, true), 1, { amount: "50" });
    expect(shapeBody(put, base)).toEqual({ quotas: [managedQuota(300), fileQuota(MAX, 50), OTHER] });
    const has = now([fileQuota(MAX, 50), fileQuota(TOTAL, 20), OTHER]);
    expect(shapeBody(shapeFormOf(has), has)).toEqual({});
    expect(setFileLimit(shapeFormOf(has), MAX, true)).toEqual(shapeFormOf(has));
    expect(shapeBody(setFileLimit(shapeFormOf(has), TOTAL, false), has)).toEqual({
      quotas: [fileQuota(MAX, 50), OTHER],
    });
  });

  it("K2066-UN-031 誤り：空・0・100000・1.5・-1 は数の誤り、1 と 99999 は通る。20 行で一杯なら付けられない。範囲の外の数は「決めていない」と読む", () => {
    const at = (amount: string) =>
      shapeErrors(setQuotaRow(setFileLimit(shapeFormOf(now([])), TOTAL, true), 0, { amount })).rows;
    for (const v of ["", "0", "100000", "1.5", "-1"])
      expect(at(v), v).toEqual({ 0: { amount: "1 〜 99,999 の整数で入れてください" } });
    for (const v of ["1", "99999"]) expect(at(v), v).toEqual({});
    let full = shapeFormOf(now([]));
    for (let i = 0; i < QUOTA_MAX; i += 1) full = addQuotaRow(full);
    expect(setFileLimit(full, MAX, true).quotas.some((q) => q.key === MAX.key)).toBe(false);
    const read = (amount: number | null) => fileLimitOf(MAX, [{ ...fileQuota(MAX, 1), amount }]);
    expect([read(null), read(0), read(100_000), read(1), read(99_999)]).toEqual([null, null, null, 1, 99_999]);
  });

  it("K2066-UN-032 字：升には決めた物だけが足され、決める頁には 1 行ずつ「前 → 後」が出る。鍵の字は出ない", () => {
    expect(shapeSummary(shapeFormOf(now([])))).not.toContain("ファイル");
    expect(shapeSummary(shapeFormOf(now([fileQuota(MAX, 50), fileQuota(TOTAL, 1200)])))).toContain(
      "1 つのファイルの大きさ 50 MB ・ ファイルの合計の量 1,200 GB",
    );
    const set = shapeChanges({
      before: { quotas: [OTHER] },
      changes: { quotas: [fileQuota(MAX, 50), fileQuota(TOTAL, 20), OTHER] },
    });
    expect(set).toEqual([
      { label: MAX.label, from: "全体の既定", to: "50 MB" },
      { label: TOTAL.label, from: "上限なし", to: "20 GB" },
    ]);
    expect(JSON.stringify(set)).not.toContain("attachment_");
  });
});
