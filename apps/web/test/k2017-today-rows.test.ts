// K-2017「今日」の単体の試験（K2017-UT-001〜007）。行 ID は 11_tickets/K-2017.md の行の表と 1 対 1。
//   読むのは決まりの関数 apps/web/features/V2/today/today-rows.ts だけ（React を描かない・口を呼ばない）。
//   口 getMyToday の答え（Today）を、見た目の部品（features/V2/today/views.tsx の TodayView）に渡す値に直す所。
//   時刻は日本時間で書く（UTC 22:42 → 7:42）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { capacityOf, closedText, groupsOf, minutesText, modeOf, planText, rowOf } from "@/features/V2/today/today-rows";
import type { TodayData, TodayItem } from "@/features/V2/today/today-rows";

const TODAY = "2026-12-28";
const STAGE = { id: "st-todo", name: "未着手", key: "todo", color_key: null };
const DONE = { id: "st-done", name: "完了", key: "done", color_key: null };
const item = (id: string, o: Partial<TodayItem> = {}): TodayItem => ({
  id,
  number: `EG-${id}`,
  title: `チケット ${id}`,
  stage: STAGE,
  due_on: TODAY,
  start_on: null,
  estimate_minutes: 20,
  actual_minutes: null,
  done: false,
  overdue: false,
  delegated_to_clone: false,
  reason: "due",
  moved: null,
  ...o,
});
const data = (o: Partial<TodayData> = {}, plan: Partial<TodayData["plan"]> = {}): TodayData => ({
  date: TODAY,
  today: TODAY,
  plan: {
    state: "open",
    capacity_minutes: null,
    committed_at: null,
    closed_at: null,
    estimate_minutes: 0,
    unestimated: 0,
    over: false,
    ...plan,
  },
  items: [],
  candidates: [],
  more: false,
  ...o,
});
const NO_UI = { picked: [], moves: {}, open: null } as const;

describe("K-2017 今日の画面に渡す値", () => {
  it("K2017-UT-001 時間の字：60 分より短ければ「20分」・60 分からは「1h35」「4h00」・0 は「0分」", () => {
    expect(minutesText(0)).toBe("0分");
    expect(minutesText(20)).toBe("20分");
    expect(minutesText(59)).toBe("59分");
    expect(minutesText(60)).toBe("1h00");
    expect(minutesText(95)).toBe("1h35");
    expect(minutesText(240)).toBe("4h00");
  });

  it("K2017-UT-002 画面の形：確定の前で今日か先の日は morning・確定の前で過ぎた日は past・確定の後は day・締めた後は closed。直すを押している間は morning・締めるを押している間は evening（先の日は締める形にしない）", () => {
    expect(modeOf(data(), null)).toBe("morning");
    expect(modeOf(data({ date: "2026-12-29" }), null)).toBe("morning");
    expect(modeOf(data({ date: "2026-12-27" }), null)).toBe("past");
    expect(modeOf(data({}, { state: "committed" }), null)).toBe("day");
    expect(modeOf(data({}, { state: "committed" }), "pick")).toBe("morning");
    expect(modeOf(data({}, { state: "committed" }), "close")).toBe("evening");
    expect(modeOf(data({ date: "2026-12-29" }, { state: "committed" }), "close")).toBe("day");
    expect(modeOf(data({ date: "2026-12-27" }, { state: "committed" }), "pick")).toBe("day");
    expect(modeOf(data({}, { state: "closed" }), "pick")).toBe("closed");
  });

  it("K2017-UT-003 行：番号・題名・状態・期限「12/28」・見込み「20分」。期限切れは赤（終えた物は赤にしない）・見込みの無い物は見込みを出さない・AI に任せた物は ai・選んだ行に selected と行き先", () => {
    expect(rowOf(item("1"), {})).toMatchObject({
      id: "1",
      number: "EG-1",
      title: "チケット 1",
      level: "single",
      stage: { id: "st-todo", name: "未着手" },
      due: "12/28",
      time: "20分",
      done: false,
    });
    const late = rowOf(item("2", { due_on: "2026-12-20", overdue: true, estimate_minutes: null }), {});
    expect(late.tone).toBe("danger");
    expect(late.due).toBe("12/20");
    expect(late.time).toBeUndefined();
    const finished = rowOf(item("3", { done: true, overdue: true, stage: DONE }), {});
    expect(finished.done).toBe(true);
    expect(finished.tone).toBeUndefined();
    expect(rowOf(item("4", { due_on: null }), {}).due).toBeUndefined();
    expect(rowOf(item("5", { delegated_to_clone: true }), {}).ai).toBe(true);
    const open = rowOf(item("6"), { selected: true, href: "/today?open=6" });
    expect(open.selected).toBe(true);
    expect(open.href).toBe("/today?open=6");
  });

  it("K2017-UT-004 区画（朝）：1 つの区画「今日の候補」に、選んだ物は「今日の分」・選んでいない持ち越しは「持ち越し」の札。直している間は、もう選んである終えていない物も同じ表に並ぶ", () => {
    const d = data({
      candidates: [item("c1", { reason: "carry" }), item("c2", { reason: "overdue", overdue: true }), item("c3")],
    });
    const g = groupsOf(d, "morning", { picked: ["c2"], moves: {}, open: "c2" });
    expect(g.map((x) => [x.key, x.title, x.count])).toEqual([["cand", "今日の候補", 3]]);
    expect(g[0]?.rows.map((r) => [r.id, r.tag?.label ?? null, r.selected ?? false])).toEqual([
      ["c1", "持ち越し", false],
      ["c2", "今日の分", true],
      ["c3", null, false],
    ]);
    const fixing = data(
      { items: [item("i1", { reason: "picked" }), item("i2", { reason: "picked", done: true })], candidates: [item("c1")] },
      { state: "committed" },
    );
    const again = groupsOf(fixing, "morning", { picked: ["i1"], moves: {}, open: null });
    expect(again[0]?.rows.map((r) => [r.id, r.tag?.label ?? null])).toEqual([
      ["i1", "今日の分"],
      ["c1", null],
    ]);
  });

  it("K2017-UT-005 区画（日中・夕方・締めた後・過ぎた日）：日中は「今日やる事」と「終わった」／夕方は「残ったもの」に行き先の札（渡していない物は「明日へ」）／締めた後は「終わった」「明日へ回した」「今日から外した」／確定していない過ぎた日は区画なし", () => {
    const items = [
      item("a", { reason: "picked", done: true }),
      item("b", { reason: "picked" }),
      item("c", { reason: "picked" }),
    ];
    const d = data({ items }, { state: "committed" });
    expect(groupsOf(d, "day", NO_UI).map((x) => [x.key, x.title, x.count, x.rows.map((r) => r.id)])).toEqual([
      ["today", "今日やる事", 2, ["b", "c"]],
      ["done", "終わった", 1, ["a"]],
    ]);
    const eve = groupsOf(d, "evening", { picked: [], moves: { b: "drop" }, open: null });
    expect(eve.map((x) => [x.key, x.title, x.count])).toEqual([["left", "残ったもの", 2]]);
    expect(eve[0]?.rows.map((r) => [r.id, r.tag?.label])).toEqual([
      ["b", "今日から外す"],
      ["c", "明日へ"],
    ]);
    const closed = data(
      { items: [items[0]!, { ...items[1]!, moved: "drop" }, { ...items[2]!, moved: "tomorrow" }] },
      { state: "closed" },
    );
    expect(groupsOf(closed, "closed", NO_UI).map((x) => [x.key, x.title, x.rows.map((r) => r.id)])).toEqual([
      ["done", "終わった", ["a"]],
      ["tomorrow", "明日へ回した", ["c"]],
      ["dropped", "今日から外した", ["b"]],
    ]);
    expect(groupsOf(data({ date: "2026-12-27" }), "past", NO_UI)).toEqual([]);
  });

  it("K2017-UT-006 見込みと使える時間：数は 見込み・使える時間・空き。使える時間が無ければ「—」と入れる案内／収まれば「まだ 2h25 空いています。」／超えたら「見込みが使える時間を 15分 超えています。」と over。見込みの無い物の数を補足に出す", () => {
    const none = capacityOf(95, 0, null);
    expect(none.stats).toEqual([
      { label: "見込み", value: "1h35" },
      { label: "使える時間", value: "—" },
      { label: "空き", value: "—" },
    ]);
    expect(none.ai).toBe("使える時間を入れると、見込みと比べられます。");
    expect(none.act).toBe("使える時間を変える");
    expect(none.over).toBe(false);
    const fit = capacityOf(95, 0, 240);
    expect(fit.stats).toEqual([
      { label: "見込み", value: "1h35" },
      { label: "使える時間", value: "4h00" },
      { label: "空き", value: "2h25" },
    ]);
    expect(fit.ai).toBe("まだ 2h25 空いています。");
    expect(fit.over).toBe(false);
    const over = capacityOf(75, 2, 60);
    expect(over.ai).toBe("見込みが使える時間を 15分 超えています。");
    expect(over.over).toBe(true);
    expect(over.stats[2]).toEqual({ label: "空き", value: "0分" });
    expect(over.note).toContain("見込みの無いチケットが 2 件あります");
    expect(fit.note).not.toContain("見込みの無いチケット");
  });

  it("K2017-UT-007 頭の 1 行と締めた後のまとめ：確定の時刻は日本時間で「朝の計画 7:42 に確定（3 件）」・確定の前は出さない／締めた後は「終えたのは 1 件 ・ 明日へ 1 件 ・ 今日から外した 1 件」", () => {
    const three = [item("a"), item("b"), item("c")];
    expect(planText(data({ items: three }, { state: "committed", committed_at: "2026-12-27T22:42:10.000Z" }))).toBe(
      "朝の計画 7:42 に確定（3 件）",
    );
    expect(planText(data())).toBeUndefined();
    const closed = data(
      {
        items: [item("a", { done: true }), item("b", { moved: "drop" }), item("c", { moved: "tomorrow" })],
      },
      { state: "closed" },
    );
    expect(closedText(closed)).toBe("終えたのは 1 件 ・ 明日へ 1 件 ・ 今日から外した 1 件");
  });
});
