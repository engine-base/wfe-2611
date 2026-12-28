// K-2030「運営のプランを配るものの外に出す（左のメニューに独立した行・道 /ops/plans・古い道は送る）」の単体の試験（画面の外の、決まった形だけ）：
//   古い道 /ops/skills/plans とその下から、新しい道 /ops/plans の同じ下の道へ送る時の行き先（features/F12/ops2/plan-old-path.ts の planNewPath）。
//   問い合わせの字（?plan= ・ ?kind= など）は、鍵の並び・同じ鍵のくり返し・空の値をそのまま付ける。行き先はいつも /ops/plans の下。
//   ブラウザ・口は使わない。行 ID は 11_tickets/K-2030.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { PLANS_PATH } from "../features/F12/ops2/plan-crumbs-shape";
import { planNewPath, type OldQuery } from "../features/F12/ops2/plan-old-path";

const ID = "0193c5a0-0000-7000-8000-00000000aaaa";
const BASE = "https://kaname.example";
/** 行き先を URL として読む（同じ場所の中の道かを見る） */
const at = (path: string): URL => new URL(path, BASE);

describe("K-2030 古い道から新しい道への行き先", () => {
  it("K2030-UT-001 問い合わせの字が無い：下の道 5 つは /ops/plans の同じ下の道になり、? を付けない", () => {
    expect(PLANS_PATH).toBe("/ops/plans");
    expect(planNewPath("")).toBe("/ops/plans");
    expect(planNewPath("", {})).toBe("/ops/plans");
    expect(planNewPath("/history")).toBe("/ops/plans/history");
    expect(planNewPath("/mcp")).toBe("/ops/plans/mcp");
    expect(planNewPath("/new")).toBe("/ops/plans/new");
    expect(planNewPath(`/proposals/${ID}`)).toBe(`/ops/plans/proposals/${ID}`);
  });

  it("K2030-UT-002 問い合わせの字が在る：鍵と値をそのまま、渡した並びのまま付ける（?plan=team・?plan=team&kind=price・?kind=mcp&plan=team）", () => {
    expect(planNewPath("/new", { plan: "team" })).toBe("/ops/plans/new?plan=team");
    expect(planNewPath("/history", { plan: "team", kind: "price" })).toBe("/ops/plans/history?plan=team&kind=price");
    expect(planNewPath("/history", { kind: "mcp", plan: "team" })).toBe("/ops/plans/history?kind=mcp&plan=team");
    expect(planNewPath("", { from: "mail" })).toBe("/ops/plans?from=mail");
  });

  it("K2030-UT-003 同じ鍵のくり返し（並び）は同じ順で全部付け、値が無い鍵（undefined）は付けず、空の値は鍵だけ付ける", () => {
    expect(planNewPath("/history", { plan: ["team", "business"] })).toBe("/ops/plans/history?plan=team&plan=business");
    expect(planNewPath("/history", { plan: undefined, kind: "price" })).toBe("/ops/plans/history?kind=price");
    expect(planNewPath("/new", { plan: "" })).toBe("/ops/plans/new?plan=");
    expect(planNewPath("/new", { plan: [] })).toBe("/ops/plans/new");
    expect(planNewPath("/new", { plan: undefined })).toBe("/ops/plans/new");
  });

  it("K2030-UT-004 値に空白・&・=・/・#・?・日本語が在る：字として包んで付け、読み戻すと元の値と同じ。道と # は増えない", () => {
    const value = "a b&c=d/e#f?g 無料";
    const u = at(planNewPath("/new", { plan: value }));
    expect(u.pathname).toBe("/ops/plans/new");
    expect(u.hash).toBe("");
    expect(u.searchParams.getAll("plan")).toEqual([value]);
    expect([...u.searchParams.keys()]).toEqual(["plan"]);
    const key = "名前 &=";
    const k = at(planNewPath("", { [key]: "x" }));
    expect(k.pathname).toBe("/ops/plans");
    expect(k.searchParams.get(key)).toBe("x");
  });

  it("K2030-UT-005 守り：問い合わせの字に外の場所（https://…・//…）や ../ が在っても、行き先は同じ場所の /ops/plans の下のまま（値は字として付くだけ）", () => {
    const hostile: OldQuery[] = [
      { next: "https://evil.example/ops" },
      { next: "//evil.example" },
      { plan: "../../login" },
      { "//evil.example": "x" },
      { plan: ["javascript:alert(1)", "\\\\evil"] },
    ];
    for (const q of hostile) {
      const path = planNewPath("/new", q);
      expect(path.startsWith("/ops/plans/new?"), path).toBe(true);
      expect(path.startsWith("//"), path).toBe(false);
      const u = at(path);
      expect(u.origin, path).toBe(BASE);
      expect(u.pathname, path).toBe("/ops/plans/new");
    }
    // 案の id は呼ぶ側（古い道の頁）が encodeURIComponent で包んで渡す。包んだ字は道の区切りにならない
    const sneaky = planNewPath(`/proposals/${encodeURIComponent("../../login")}`);
    expect(sneaky).toBe("/ops/plans/proposals/..%2F..%2Flogin");
    expect(at(sneaky).pathname.startsWith("/ops/plans/proposals/")).toBe(true);
  });

  it("K2030-UT-006 渡した物を書き換えない（凍らせた物でも投げない）。同じ値で 2 回呼ぶと同じ字を返す", () => {
    const q = Object.freeze({ plan: Object.freeze(["team", "free"]) as unknown as string[], kind: "price" });
    const a = planNewPath("/history", q);
    const b = planNewPath("/history", q);
    expect(a).toBe("/ops/plans/history?plan=team&plan=free&kind=price");
    expect(b).toBe(a);
    expect(q).toEqual({ plan: ["team", "free"], kind: "price" });
  });
});
