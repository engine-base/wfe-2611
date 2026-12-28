// 外枠の並べ方（K-25）：flow.json の生成物（lib/nav.ts）から、役割ごとに左のバー・自分のメニュー・下のタブを決める
import { describe, expect, it } from "vitest";
import { navFor } from "../components/k/nav-model";
import { goalRowsOf } from "../features/V2/goals/goals-nav";
import { NAV } from "../lib/nav";

const ALL = Object.values(NAV.screens).map((s) => s.route);
const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

describe("外枠の並べ方（K-25）", () => {
  it("代表（R1）：主ナビはチケット・承認待ち・AI・ナレッジ・届いた依頼・台帳・目標（目標は K-2053／取引先は持たない・answer=4961f0280e9a／「タスク」の行は無い・K-2037／会社モデルはワークスペースの管理の中・K-2048）。ワークスペースの管理は下、自分のメニューは右上", () => {
    const n = navFor("R1", { memberName: "高本", built: ALL, screen: "tickets" });
    expect(keys(n.main)).toEqual(["tickets", "approvals", "ai", "knowledge", "requests", "records", "goals"]);
    expect(keys(n.bottom)).toEqual(["company"]);
    expect(n.main.find((x) => x.key === "ai")!.label).toBe("高本のAI");
    expect(n.main.filter((x) => x.current).map((x) => x.key)).toEqual(["tickets"]);
    expect(keys(n.me)).toEqual(expect.arrayContaining(["account", "notices"]));
    expect(keys(n.tabs)).toEqual(["tickets", "approvals", "ai"]);
  });
  it("どの役にも取引先が無い。担当者（R3）は届いた依頼が無い。ゲスト（R4）はクライアントの場所だけ。運営（R6）は運営だけ", () => {
    for (const r of ["R1", "R2", "R3"] as const)
      expect(keys(navFor(r, { memberName: "a", built: ALL }).main), r).not.toContain("clients");
    expect(keys(navFor("R3", { memberName: "a", built: ALL }).main)).not.toContain("requests");
    const r4 = navFor("R4", { memberName: "a", built: ALL });
    expect(keys(r4.main)).toEqual(["portal"]);
    expect(r4.bottom).toEqual([]);
    expect(keys(navFor("R6", { memberName: "a", built: ALL }).main)).toEqual(["admin"]);
  });
  it("行き先は、その役割が入れる画面のうち、まとまりの先頭（入れない画面へは連れて行かない）", () => {
    const r1 = navFor("R1", { memberName: "a", built: ALL });
    const company = r1.bottom[0]!;
    const allowed = NAV.byRole["R1"]!;
    const target = Object.values(NAV.screens).find((s) => s.route === company.href)!;
    expect(allowed).toContain(target.id);
    for (const it of [...r1.main, ...r1.bottom, ...r1.me])
      expect(
        Object.values(NAV.screens).some((s) => s.route === it.href),
        it.key,
      ).toBe(true);
  });
  it("台帳はまとまりが 1 行（中の行は会社の台帳の名前で、口の答えから出すのでここには無い・K-2035）。台帳・1 件・台帳の形のどれを見ていても、その行がいまの場所", () => {
    const records = (role: "R1" | "R3", screen: string) =>
      navFor(role, { memberName: "a", built: ALL, screen }).main.find((x) => x.key === "records")!;
    for (const screen of ["records", "record-detail", "ledger-def"])
      expect(records("R1", screen).current, screen).toBe(true);
    expect(records("R1", "tickets").current).toBe(false);
    for (const role of ["R1", "R3"] as const) expect(records(role, "records").href).toBe("/records");
  });
  it("K2053-UT-001 目標はまとまりが 1 行：どの役でも行き先は /goals。目標・配分・改訂・仮説・ふりかえり・自分の目標のどれを見ていても、その行がいまの場所。ゲストには出ない", () => {
    const goals = (role: "R1" | "R2" | "R3" | "R4", screen: string) =>
      navFor(role, { memberName: "a", built: ALL, screen }).main.find((x) => x.key === "goals");
    for (const role of ["R1", "R2", "R3"] as const) {
      expect([goals(role, "goals")?.href, goals(role, "goals")?.pending], role).toEqual(["/goals", false]);
      for (const screen of ["goals", "goal-allocation", "goal-edit", "hypotheses", "review", "my-progress"])
        expect(goals(role, screen)?.current, `${role} ${screen}`).toBe(true);
      expect(goals(role, "records")?.current, role).toBe(false);
    }
    expect(goals("R4", "goals")).toBeUndefined();
  });
  it("K2053-UT-002 「目標」の中の行：役が入れて、作ってある画面だけを、下見と同じ並びで出す。道に id が要る配分・改訂は出さない。いま見ている道の行に印", () => {
    const all = goalRowsOf("R1", "/goals", () => true);
    const order = ["hypotheses", "goals", "review", "my-progress"];
    expect(all.map((r) => r.key)).toEqual(order.filter((k) => (NAV.byRole["R1"] ?? []).includes(k)));
    expect(all.filter((r) => r.current).map((r) => r.href)).toEqual(["/goals"]);
    expect(goalRowsOf("R1", "/goals", (r) => r === "/goals").map((r) => r.key)).toEqual(["goals"]);
    expect(goalRowsOf("R1", "/goals/x/edit", () => true).some((r) => r.current)).toBe(false);
    expect(goalRowsOf("R4", "/goals", () => true).map((r) => r.key)).not.toContain("goals");
  });
  it("K2048-UT-001 会社モデルは左のメニューに行を持たず、見ている間は「ワークスペースの管理」がいまの場所。行き先はメンバーのまま", () => {
    for (const role of ["R1", "R2", "R3"] as const) {
      const n = navFor(role, { memberName: "a", built: ALL, screen: "company-model" });
      expect(
        [...n.main, ...n.bottom, ...n.me, ...n.tabs].map((x) => x.label),
        role,
      ).not.toContain("会社モデル");
      expect(
        n.main.filter((x) => x.current).map((x) => x.key),
        role,
      ).toEqual([]);
      expect(
        n.bottom.map((x) => [x.key, x.current, x.href]),
        role,
      ).toEqual([["company", true, "/members"]]);
    }
  });
  it("行き先の差し替え（下見だけ）：差し替えた画面はその道へ行き、押せる。ほかは道のまま", () => {
    const n = navFor("R1", {
      memberName: "a",
      built: ["/tickets"],
      hrefs: { records: "/dev/mock/v2/v2-records" },
    });
    const records = n.main.find((x) => x.key === "records")!;
    expect([records.href, records.pending]).toEqual(["/dev/mock/v2/v2-records", false]);
    expect(n.main.find((x) => x.key === "tickets")!.href).toBe("/tickets");
  });
  it("まだ作っていない画面は「準備中」（押させない）。数は渡したものだけ出る", () => {
    const n = navFor("R1", { memberName: "a", built: ["/tickets"], badges: { approvals: 2 } });
    expect(n.main.find((x) => x.key === "tickets")!.pending).toBe(false);
    expect(n.main.find((x) => x.key === "approvals")!.pending).toBe(true);
    expect(n.main.find((x) => x.key === "approvals")!.badge).toBe(2);
    expect(n.main.find((x) => x.key === "tickets")!.badge).toBeUndefined();
  });
});
