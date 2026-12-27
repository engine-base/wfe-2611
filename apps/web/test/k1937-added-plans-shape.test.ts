// K-1937 の単体の試験：会社の一覧の形（features/F12/ops/ws-list-shape.ts）が、足したプランの鍵を受ける。
//   外枠の数（by_plan）から足したプランを拾う・URL の plan は受ける鍵に在る物だけ。行 ID は 11_tickets/K-1937.md の表
import { describe, expect, it } from "vitest";
import { extraPlans, listQuery, PLANS, type OpsShellAnswer } from "../features/F12/ops/ws-list-shape";

const shell = (by_plan: Record<string, unknown>): OpsShellAnswer =>
  ({
    invoices: null,
    workspaces: { total: 0, active: 0, stopped: 0, closing: 0, attention: 0, by_plan },
    runs_month: { count: 0, prev_ratio: null },
  }) as unknown as OpsShellAnswer;

describe("K-1937 会社の一覧の、足したプラン", () => {
  it("K1937-UN-001 足したプラン：by_plan の free・team・business の外の鍵を、答えの並びのまま鍵と数で拾う。3 つだけなら空。数でない値は拾わない", () => {
    expect(extraPlans(shell({ free: 1, team: 2, business: 3 }))).toEqual([]);
    expect(extraPlans(shell({ free: 1, pbbbbbbbb: 4, team: 2, business: 3, paaaaaaaa: 0 }))).toEqual([
      { key: "pbbbbbbbb", count: 4 },
      { key: "paaaaaaaa", count: 0 },
    ]);
    expect(extraPlans(shell({ free: 1, team: 2, business: 3, pcccccccc: "4" }))).toEqual([]);
  });

  it("K1937-UN-002 URL の plan：渡した鍵に在る物だけ受ける（足したプランの鍵を渡せば受ける）。渡さなければ決まった 3 つだけで、ほかは plan なしに戻す", () => {
    const sp = new URLSearchParams("plan=pbbbbbbbb");
    expect(listQuery(sp).plan).toBeNull();
    expect(listQuery(sp, [...PLANS, "pbbbbbbbb"]).plan).toBe("pbbbbbbbb");
    expect(listQuery(sp, [...PLANS, "paaaaaaaa"]).plan).toBeNull();
    expect(listQuery(new URLSearchParams("plan=team"), [...PLANS, "pbbbbbbbb"]).plan).toBe("team");
  });
});
