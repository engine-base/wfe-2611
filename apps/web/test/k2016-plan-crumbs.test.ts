// K-2016「運営のプランの頁を 配るもの の外に出す（いまの場所は プラン › その頁の題）」の単体の試験（画面の外の、決まった形だけ）：
//   頁の題 → いまの場所の並び（features/F12/ops2/plan-crumbs-shape.ts の planCrumbs）と、案の頁の題（editTitle・reviewTitle・proposalTitle）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-plans（features/V2/ops-plans の usePlanCrumb：中の頁は「プラン › その頁の題」・題とパンくずの終わりは同じ字）。
//   ブラウザ・口は使わない。行 ID は 11_tickets/K-2016.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  PLANS_PATH,
  editTitle,
  planCrumbs,
  proposalTitle,
  reviewTitle,
} from "../features/F12/ops2/plan-crumbs-shape";
import { addTitle } from "../features/F12/ops2/plan-add-shape";
import type { PlanProposal } from "../features/F12/ops2/plans-shape";
import { proposalOf } from "../tests/k/ops-plans-mock";

const TOP = [{ label: "プラン" }];
const p = (o: Record<string, unknown> = {}): PlanProposal => proposalOf(o) as unknown as PlanProposal;
/** 新しいプランの案（前の版が無い・K-1935） */
const added = p({ plan_key: "p1a2b3c4d", plan_name: "スタート", from_version: null, to_version: 1, before: {} });

describe("K-2016 いまの場所の並び", () => {
  it("K2016-UT-001 題が無い（null・undefined・空・空白だけ）：「プラン」の 1 つだけで、行き先（href）を持たない", () => {
    expect(planCrumbs(null)).toEqual(TOP);
    expect(planCrumbs(undefined)).toEqual(TOP);
    expect(planCrumbs("")).toEqual(TOP);
    expect(planCrumbs(" 　\n")).toEqual(TOP);
    expect(Object.keys(planCrumbs(null)[0] ?? {})).toEqual(["label"]);
  });

  it("K2016-UT-002 題が在る：「プラン」（行き先 /ops/skills/plans）と、題（行き先なし）の 2 つ。題の前後の空白は落とす", () => {
    expect(PLANS_PATH).toBe("/ops/skills/plans");
    expect(planCrumbs("プランの記録")).toEqual([{ label: "プラン", href: "/ops/skills/plans" }, { label: "プランの記録" }]);
    expect(planCrumbs("  Claude から使える物　")).toEqual([
      { label: "プラン", href: "/ops/skills/plans" },
      { label: "Claude から使える物" },
    ]);
    expect(Object.keys(planCrumbs("プランの記録")[1] ?? {})).toEqual(["label"]);
  });

  it("K2016-UT-003 呼ぶたびに新しい並びを返し、前に返した並びを書き換えても次の答えは変わらない", () => {
    const a = planCrumbs("プランの記録");
    const b = planCrumbs("プランの記録");
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a[0]).not.toBe(b[0]);
    a.push({ label: "足した" });
    (a[0] as { label: string }).label = "書き換えた";
    expect(planCrumbs("プランの記録")).toEqual([{ label: "プラン", href: "/ops/skills/plans" }, { label: "プランの記録" }]);
    expect(planCrumbs(null)).not.toBe(planCrumbs(null));
  });

  it("K2016-UT-004 題の字はそのまま持つ（HTML の字・長い字を変えない・切らない）", () => {
    const evil = "<img src=x onerror=alert(1)>の値段を変える案";
    expect(planCrumbs(evil)[1]).toEqual({ label: evil });
    const long = `${"あ".repeat(40)}の値段を変える案`;
    expect(planCrumbs(long)[1]).toEqual({ label: long });
  });
});

describe("K-2016 案の頁の題", () => {
  it("K2016-UT-005 案を作る頁の題・決める頁の題：今あるプランを変える案は「<名前> v<前> → v<後> の案」、新しいプランの案は addTitle と同じ字", () => {
    expect(editTitle("チーム")).toBe("チームの値段を変える案");
    expect(reviewTitle(p())).toBe("チーム v1 → v2 の案");
    expect(reviewTitle(p({ plan_name: "ビジネス", from_version: 3, to_version: 4 }))).toBe("ビジネス v3 → v4 の案");
    expect(reviewTitle(added)).toBe("新しいプラン「スタート」の案");
    expect(reviewTitle(added)).toBe(addTitle(added));
  });

  it("K2016-UT-006 proposalTitle（プランの行・案）：案が無ければプランの名前で作る頁の題・プランも無ければ null・直せる案（下書き・差し戻された）は作る頁の題・直せない案（待っている・決めた）は決める頁の題", () => {
    const team = { name: "チーム" };
    // 新しい案を作る頁（/new?plan=team）
    expect(proposalTitle(team, null)).toBe("チームの値段を変える案");
    // 無い鍵（/new?plan=zzz）・まだ読めていない
    expect(proposalTitle(undefined, null)).toBeNull();
    // 下書き・差し戻された案：作る形（題は案の plan_name から。プランの行が無くても出る）
    expect(proposalTitle(team, p({ state: "draft", can_edit: true, can_decide: false }))).toBe("チームの値段を変える案");
    expect(proposalTitle(undefined, p({ state: "returned", can_edit: true, can_decide: false }))).toBe(
      "チームの値段を変える案",
    );
    // 待っている・決めた・自分の案（押せない形）：決める人の形
    expect(proposalTitle(team, p())).toBe("チーム v1 → v2 の案");
    expect(proposalTitle(team, p({ state: "decided", can_decide: false }))).toBe("チーム v1 → v2 の案");
    expect(proposalTitle(team, p({ can_decide: false }))).toBe("チーム v1 → v2 の案");
    // 新しいプランの案（プランの行はまだ無い）
    expect(proposalTitle(undefined, added)).toBe("新しいプラン「スタート」の案");
  });
});
