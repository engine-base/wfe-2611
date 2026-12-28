// K-2035 左のメニューの「台帳」の中の、決まりだけを見る単体の試験（ブラウザなし）。行 ID（K2035-UT-…）は 11_tickets/K-2035.md の行の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { ledgerOf, type LedgerA } from "@/features/V2/records/answer";
import { ledgerHere, ledgerRowName } from "@/features/F4/create-ticket/ledger-nav";

const def = (id: string, name: string, group: string | null): LedgerA =>
  ledgerOf({
    id,
    name,
    version: 1,
    group: group ? { id: `g-${group}`, name: group, color: "teal" } : null,
    count: 0,
    can_edit: true,
    stages: [],
    fields: [],
    fills: [],
  });
const DEFS = [def("a", "案件", "営業"), def("b", "請求", "経理"), def("c", "案件", null)];

describe("K-2035 左のメニューの台帳の中", () => {
  it("K2035-UT-001 いま見ている台帳：台帳の頁は ?ledger（無ければ先頭・知らない id は無し）、台帳の形の頁は知らない id も先頭、ほかの頁と 1 件の頁は無し", () => {
    expect(ledgerHere("/records", null, DEFS)).toBe("a");
    expect(ledgerHere("/records", "b", DEFS)).toBe("b");
    expect(ledgerHere("/records", "x", DEFS)).toBeUndefined();
    expect(ledgerHere("/settings/ledgers", null, DEFS)).toBe("a");
    expect(ledgerHere("/settings/ledgers", "x", DEFS)).toBe("a");
    expect(ledgerHere("/records/r1", "b", DEFS)).toBeUndefined();
    expect(ledgerHere("/tickets", null, DEFS)).toBeUndefined();
    expect(ledgerHere("/records", null, [])).toBeUndefined();
  });
  it("K2035-UT-002 行の字：台帳の名前だけ。同じ名前が 2 つ以上在る時だけ（グループの名前）を添え、グループの無い台帳は（会社の全部）", () => {
    expect(DEFS.map((d) => ledgerRowName(d, DEFS))).toEqual(["案件（営業）", "請求", "案件（会社の全部）"]);
    expect(ledgerRowName(DEFS[0]!, DEFS.slice(0, 2))).toBe("案件");
  });
});
