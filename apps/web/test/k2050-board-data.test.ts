// K-2050「カンバン」の、一覧の口の行を列とカードに直す関数と、書いた後の古い印の単体の試験。
//   関数は apps/web/features/V2/ticket-board/board-data.ts（口を呼ばない・React を描かない・自分の時計を読まない）。行 ID（K2050-UT-…）は 11_tickets/K-2050.md の行の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { cardOf, lanesOf, type BoardStage } from "@/features/V2/ticket-board/board-data";
import { BOARD_KEY, rowsChanged } from "@/lib/api/master-keys";

const TODAY = "2026-12-28";
const TODO: BoardStage = { id: "s1", name: "これから", key: "todo", color_key: "gray", position: 1 };
const REVIEW: BoardStage = { id: "s2", name: "社内レビュー", key: null, color_key: "violet", position: 2 };
const DONE: BoardStage = { id: "s3", name: "終わり", key: "done", color_key: "green", position: 3 };

const row = (id: string, o: Partial<ListItem> = {}): ListItem => ({
  id,
  number: `EG-${id}`,
  title: `チケット ${id}`,
  kind: null,
  stage: { id: "s1", name: "これから", key: "todo", color_key: "gray" },
  assignee: null,
  delegated_to_clone: false,
  due_on: null,
  overdue: false,
  updated_at: "2026-12-28T00:00:00Z",
  ...o,
});

describe("K-2050 カンバン", () => {
  it("K2050-UT-001 列：マスタの position の順・色は color_key・完了だけ終わりの印。マスタに無い状態の行と、状態の無い行は、後ろに列を足して落とさない", () => {
    expect(lanesOf([DONE, TODO, REVIEW], [])).toEqual([
      { id: "s1", name: "これから", color: "gray" },
      { id: "s2", name: "社内レビュー", color: "violet" },
      { id: "s3", name: "終わり", color: "green", done: true },
    ]);
    const gone = { id: "s9", name: "前の状態", key: null, color_key: "teal" };
    const rows = [row("1"), row("2", { stage: gone }), row("3", { stage: gone }), row("4", { stage: null })];
    const lanes = lanesOf([TODO], rows);
    expect(lanes.map((l) => l.name)).toEqual(["これから", "前の状態", "状態なし"]);
    const ids = lanes.map((l) => l.id);
    expect(rows.every((r) => ids.includes(cardOf(r, TODAY, null).laneId))).toBe(true);
  });

  it("K2050-UT-002 カード：期限の字（今日・明日・12/31・時刻つき）、期限切れと今日の印、担当と AI の印、詰まりの訳と赤い枠、渡された印、窓に開いている印。無い値の欄は持たない", () => {
    expect(cardOf(row("1"), TODAY, null)).toEqual({
      id: "1",
      laneId: "s1",
      number: "EG-1",
      title: "チケット 1",
      href: "/tickets/1",
    });
    const due = (o: Partial<ListItem>) => cardOf(row("1", o), TODAY, null).due;
    expect(due({ due_on: TODAY, due_time: "17:00" })).toEqual({ label: "今日 17:00", today: true });
    expect(due({ due_on: "2026-12-29" })).toEqual({ label: "明日" });
    expect(due({ due_on: "2026-12-31", due_time: null })).toEqual({ label: "12/31" });
    expect(due({ due_on: "2026-12-20", overdue: true })).toEqual({ label: "12/20", late: true });

    const who = { id: "m1", display_name: "高本" };
    expect(cardOf(row("1", { assignee: who }), TODAY, null).owner).toEqual({ id: "m1", name: "高本" });
    expect(cardOf(row("1", { assignee: who, delegated_to_clone: true }), TODAY, null).owner).toEqual({
      id: "m1",
      name: "高本",
      ai: true,
    });

    const stuck = cardOf(row("1", { stuck: { by: "hold", reason: null, days: 7 } }), TODAY, null);
    expect(stuck).toMatchObject({
      alert: true,
      line: "保留が 7 日続いています",
      tags: [{ label: "詰まっています", tone: "danger" }],
    });
    const handed = { id: "h1", from: { id: "m2", display_name: "田中" } };
    expect(cardOf(row("1", { handed }), TODAY, null).tags).toEqual([{ label: "渡された：田中", tone: "progress" }]);
    expect(cardOf(row("1"), TODAY, "EG-1").selected).toBe(true);
    expect(cardOf(row("1"), TODAY, "EG-2").selected).toBeUndefined();
  });

  it("K2050-UT-003 書いた後の印：rowsChanged でカンバンの読みにも古い印が付く", async () => {
    const qc = new QueryClient();
    const key = [...BOARD_KEY, null, "", ""];
    qc.setQueryData(key, { pages: [], pageParams: [] });
    await rowsChanged(qc);
    expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    qc.clear();
  });
});
