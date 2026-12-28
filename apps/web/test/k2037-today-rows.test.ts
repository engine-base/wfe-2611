// K-2037「今日やること」の、口の答えを部品に渡す形へ直す関数と、前の道の送り先の単体の試験。
//   関数は apps/web/features/V2/today/（today-text・today-data・today-queue・old-link。口を呼ばない・React を描かない）。行 ID（K2037-UT-…）は 11_tickets/K-2037.md の行の表と 1 対 1。
//   今日は口の答えの today で決まる（自分の時計を読まない）。時刻の字は日本時間。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { oldLink } from "@/features/V2/today/old-link";
import { closeMovesOf, loadOf, modeOf, partsOf, rowsOf, screenOf, sectionsOf } from "@/features/V2/today/today-data";
import { digestOf, queueLinks, queueOf } from "@/features/V2/today/today-queue";
import { dueText, isYmd, minutesText, startTomorrow } from "@/features/V2/today/today-text";
import type { QueueRow, TodayDay, TodayItem, TodayNotes, TodayUi } from "@/features/V2/today/today-types";

const TODAY = "2026-12-28";
const AI = "高本のAI";
const TODO = { id: "st-todo", name: "未着手", key: "todo", color_key: "gray" };
const DONE = { id: "st-done", name: "完了", key: "done", color_key: "green" };
const NO_UI: TodayUi = { picked: [], moves: {} };

const item = (id: string, o: Partial<TodayItem> = {}): TodayItem => ({
  id,
  number: `EG-${id}`,
  title: `チケット ${id}`,
  stage: TODO,
  due_on: TODAY,
  start_on: null,
  estimate_minutes: 20,
  actual_minutes: null,
  done: false,
  overdue: false,
  delegated_to_clone: false,
  reason: "due",
  moved: null,
  next_move: null,
  ai_pick: false,
  proposal: null,
  children: [],
  ...o,
});
const kid = (id: string, done = false): TodayItem["children"][number] => ({
  id,
  number: `EG-${id}`,
  title: `子 ${id}`,
  stage: done ? DONE : TODO,
  due_on: TODAY,
  estimate_minutes: 10,
  actual_minutes: done ? 8 : null,
  done,
  delegated_to_clone: false,
});
const day = (o: Partial<TodayDay> = {}, plan: Partial<TodayDay["plan"]> = {}): TodayDay => ({
  date: TODAY,
  today: TODAY,
  view: "full",
  plan: {
    state: "open",
    capacity_minutes: null,
    committed_at: null,
    closed_at: null,
    estimate_minutes: 0,
    unestimated: 0,
    over: false,
    candidate_count: null,
    ...plan,
  },
  items: [],
  candidates: [],
  more: false,
  ...o,
});
const NONE = { state: "none", requested_at: null, done_at: null, body: null } as const;
const notes = (o: Partial<TodayNotes> = {}): TodayNotes => ({
  date: TODAY,
  pc: "live",
  backlog: { days: 0, conversations: 0 },
  letter: NONE,
  candidates: NONE,
  evening: NONE,
  digest: NONE,
  ...o,
});
const at = "2026-12-27T22:30:00.000Z";
const ready = <B>(body: B) => ({ state: "ready", requested_at: at, done_at: at, body }) as const;

describe("K-2037 今日やることの決まり", () => {
  it("K2037-UT-001 字：分は「59分」「1h00」「1h35」・期限は 今日・明日・「12/31」・無ければ出さない。在る日の YYYY-MM-DD だけを日とみなす。明日へ送る開始日は次の日で、期限がその前なら書かない", () => {
    expect([0, 59, 60, 95].map(minutesText)).toEqual(["0分", "59分", "1h00", "1h35"]);
    expect([TODAY, "2026-12-29", "2026-12-31", null].map((d) => dueText(d, TODAY))).toEqual([
      "今日",
      "明日",
      "12/31",
      undefined,
    ]);
    expect(["2026-12-28", "2026-02-30", "20261228", "", null, undefined].map(isYmd)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(startTomorrow({ due_on: null }, TODAY)).toBe("2026-12-29");
    expect(startTomorrow({ due_on: "2026-12-29" }, TODAY)).toBe("2026-12-29");
    expect(startTomorrow({ due_on: TODAY }, TODAY)).toBeNull();
  });

  it("K2037-UT-002 どの形で出すか：確定していない今日と先の日は朝・確定した日は日中・直している間は朝・整理している間は夕方（先の日は日中のまま）。締めた日・過ぎた日・配られた分だけの人は日中", () => {
    const done = { state: "committed" } as const;
    expect(modeOf(day(), null)).toBe("morning");
    expect(modeOf(day({ date: "2026-12-29" }), null)).toBe("morning");
    expect(modeOf(day({ date: "2026-12-27" }), null)).toBe("day");
    expect(modeOf(day({}, done), null)).toBe("day");
    expect(modeOf(day({}, done), "pick")).toBe("morning");
    expect(modeOf(day({}, done), "close")).toBe("evening");
    expect(modeOf(day({ date: "2026-12-29" }, done), "close")).toBe("day");
    expect(modeOf(day({}, { state: "closed" }), "close")).toBe("day");
    expect(modeOf(day({ view: "member" }), "pick")).toBe("day");
  });

  it("K2037-UT-003 行：子の在る物は親の行（子 1/2）のすぐ下に子の行。期限切れの印は終えていない物だけ・終えた物の時間は「実 8分」・次の一手は題名の下・見込みと期限の無い物は升を出さない", () => {
    const rows = rowsOf(
      [
        item("1", { next_move: "電話する", children: [kid("1a"), kid("1b", true)] }),
        item("2", { due_on: "2026-12-20", overdue: true, estimate_minutes: null }),
        item("3", { done: true, overdue: true, stage: DONE, due_on: null }),
      ],
      { today: TODAY },
    );
    expect(rows.map((r) => [r.id, r.level, r.progress ?? null, r.late])).toEqual([
      ["1", "parent", "1/2", false],
      ["1a", "child", null, false],
      ["1b", "child", null, false],
      ["2", "single", null, true],
      ["3", "single", null, false],
    ]);
    expect(rows[0]).toMatchObject({ number: "EG-1", due: "今日", time: "20分", note: "次の一手：電話する" });
    expect(rows[2]).toMatchObject({ done: true, time: "実 8分" });
    expect([rows[3]!.time, rows[4]!.due]).toEqual([undefined, undefined]);
  });

  it("K2037-UT-004 朝の表：直している間は、選んである終えていない物 → 候補 の順。AI が選んだ物に「高本のAIの案」・持ち越しに「持ち越し」の札。別の日は題に日が入る", () => {
    const d = day(
      {
        items: [item("i1"), item("i2", { done: true })],
        candidates: [item("c1", { reason: "carry" }), item("c2", { ai_pick: true })],
      },
      { state: "committed" },
    );
    const [s, ...rest] = sectionsOf(d, "morning", { picked: ["i1"], moves: {} }, AI);
    expect(rest).toEqual([]);
    expect([s!.key, s!.title, s!.lead, s!.act]).toEqual(["pick", "今日やるチケットを選ぶ", "pick", undefined]);
    expect(s!.rows.map((r) => [r.id, r.tags.map((t) => t.label)])).toEqual([
      ["i1", []],
      ["c1", ["持ち越し"]],
      ["c2", ["高本のAIの案"]],
    ]);
    const next = sectionsOf(day({ date: "2026-12-30" }), "morning", NO_UI, AI);
    expect(next[0]!.title).toBe("12月30日（水）にやるチケットを選ぶ");
  });

  it("K2037-UT-005 日中の表：今日やること → 高本のAIが進めている → 完了（AI と完了は在る時だけ）。AI に任せた物は今日やることに重ねない。締めた後は完了だけ・別の日はその日の分だけ・配られた分だけの人は候補を出して［明日へ］が無い", () => {
    const items = [item("a", { done: true, stage: DONE }), item("b"), item("x", { delegated_to_clone: true })];
    const of = (d: TodayDay) =>
      sectionsOf(d, "day", NO_UI, AI).map((s) => [s.title, s.rows.map((r) => r.id).join(","), s.act ?? null]);
    expect(of(day({ items }, { state: "committed" }))).toEqual([
      ["今日やること", "b", "tomorrow"],
      ["高本のAIが進めている", "x", null],
      ["完了", "a", null],
    ]);
    expect(of(day({ items: [item("b")] }, { state: "committed" }))).toEqual([["今日やること", "b", "tomorrow"]]);
    expect(of(day({ items }, { state: "closed" }))).toEqual([["完了", "a", null]]);
    expect(of(day({ date: "2026-12-27", items: [item("z")] }))).toEqual([["12月27日（日）にやること", "z", null]]);
    expect(of(day({ view: "member", candidates: [item("m")] }))).toEqual([["今日やること", "m", null]]);
  });

  it("K2037-UT-006 残りの行き先：自分で選んだ行き先 → AI の案（今日から外す）→ ほかは明日へ。引き継ぐ案は札だけ出して、行き先は明日へ。終えた物・もう動かした物は送らない", () => {
    const items = [
      item("a", { done: true }),
      item("b", { proposal: "drop" }),
      item("c", { proposal: "handover" }),
      item("d", { proposal: "drop" }),
      item("e", { moved: "tomorrow" }),
    ];
    const d = day({ items }, { state: "committed" });
    const ui: TodayUi = { picked: [], moves: { d: "tomorrow" } };
    expect(closeMovesOf(d, ui)).toEqual([
      { ticket_id: "b", to: "drop" },
      { ticket_id: "c", to: "tomorrow" },
      { ticket_id: "d", to: "tomorrow" },
    ]);
    const [s] = sectionsOf(d, "evening", ui, AI);
    expect([s!.title, s!.count, s!.act]).toEqual(["残ったチケット", 3, "move"]);
    expect(s!.rows.map((r) => r.tags[0]?.label)).toEqual([
      "高本のAIの案：今日から外す",
      "高本のAIの案：引き継ぐ",
      "高本のAIの案：今日から外す",
    ]);
  });

  it("K2037-UT-007 見込みと使える時間：1 行の字・超えた時と見込みの無い物の知らせ・AI の一言。AI のおすすめは、もう選んでいれば出さない", () => {
    const d = day(
      { candidates: [item("1", { estimate_minutes: 90 }), item("2", { estimate_minutes: null }), item("3")] },
      { capacity_minutes: 60 },
    );
    const ai = { ticket_ids: [], text: "明日でも間に合います。", suggest_ticket_id: "3", suggest_label: "3 も入れる" };
    expect(loadOf(d, ["1", "2"], ai)).toEqual({
      text: "選んだ 2 件 · 見込み 1h30 / 使える時間 1h00",
      notes: [
        "見込みが使える時間を 30分 超えています。このまま確定もできます。",
        "見込みの無いチケットが 1 件あります（合計に入っていません）。",
        "明日でも間に合います。",
      ],
      suggest: { label: "3 も入れる", ticketId: "3" },
    });
    expect(loadOf(d, ["3"], ai).suggest).toBeUndefined();
    expect(loadOf(day(), [], null)).toEqual({
      text: "選んだ 0 件 · 見込み 0分 / 使える時間 まだ決めていません",
      notes: [],
    });
  });

  it("K2037-UT-008 添える物：申し送りは出来ている今日だけ（日本時間の時刻つき）・整理の間は夕方の文。確定した今日は朝の計画の 1 行・［直す］・［残りを整理する］。残りが無ければ整理を出さない。締めた後は「今日のまとめ」。何も無い日は何も足さない", () => {
    const letter = ready({ lead: "まず見積もり。", text: "おはようございます。" });
    const evening = ready({ lead: "残り 1 件です。", text: "明日へ。", moves: [] });
    const n = notes({ backlog: { days: 2, conversations: 7 }, letter, evening });
    const plan = { state: "committed", committed_at: "2026-12-27T22:42:00.000Z", candidate_count: 5 } as const;
    const d = day({ items: [item("a"), item("b", { done: true, actual_minutes: 21, estimate_minutes: 25 })] }, plan);
    const p = partsOf(d, n, "day", NO_UI);
    expect(p).toEqual({
      fixable: true,
      tidy: true,
      letter: { at: "12/28（月）7:30", lead: "まず見積もり。", text: "おはようございます。" },
      plan: "朝の計画 7:42 に確定（候補 5 → 2）",
      digest: "2 日分・会話 7（記憶に使わない会話は読みません）",
    });
    const eve = partsOf(d, n, "evening", NO_UI);
    expect([eve.letter?.lead, eve.digest, eve.tidy]).toEqual(["残り 1 件です。", undefined, false]);
    expect(partsOf(day({ items: [d.items[1]!] }, plan), n, "day", NO_UI).tidy).toBe(false);
    const closed = partsOf(day({ items: d.items }, { ...plan, state: "closed" }), notes(), "day", NO_UI);
    expect(closed.summary).toMatch(/^終えたのは 1 件 · 実時間 21分（見込み 25分）。/);
    expect([closed.fixable, closed.tidy]).toEqual([false, false]);
    expect(partsOf(day({ date: "2026-12-27" }), n, "day", NO_UI)).toEqual({ fixable: false, tidy: false });
    expect(partsOf(day(), null, "day", NO_UI)).toEqual({ fixable: false, tidy: false });
  });

  it("K2037-UT-009 例外の見え方：リンクは 1 件以上の物だけ（読めなければ無し）。詰まっているは理由の札 4 種と、承認待ちだけ［承認待ちを開く］。引き継げる仕事は人の分だけ［引き継ぐ］・目標の無い物は［目標を選ぶ］", () => {
    expect(queueLinks({ blocked: 2, pool: 0, orphan: 1 }).map((l) => l.label)).toEqual([
      "詰まっている 2",
      "目標が決まっていないチケット 1",
    ]);
    expect(queueLinks(null)).toEqual([]);
    const row = (id: string, o: Partial<QueueRow> = {}): QueueRow => ({
      id,
      number: `EG-${id}`,
      title: `チケット ${id}`,
      stage: TODO,
      owner: { member_id: "m1", name: "佐藤", ai: false },
      due_on: null,
      estimate_minutes: null,
      overdue: false,
      next_move: null,
      reason: null,
      since: "2026-12-16T03:00:00.000Z",
      goal: null,
      ...o,
    });
    const counts = { blocked: 4, pool: 2, orphan: 1 };
    const x = { today: TODAY, now: "2026-12-28T03:00:00.000Z", aside: null };
    const kinds = ["hold", "approval", "stopped", "pc"];
    const b = queueOf(
      "blocked",
      { view: "blocked", counts, more: true, rows: kinds.map((kind) => row(kind, { reason: { kind, text: "訳" } })) },
      x,
    );
    expect(b.rows.map((r) => [r.why?.tag.label, r.why?.text, r.since, r.act ?? null])).toEqual([
      ["保留", "訳", "12日", null],
      ["承認待ち", "あなたの承認で止まっている", "12日", "approvals"],
      ["スキルが止まった", "運営が直しています", "12日", null],
      ["PC が閉じている", "あなたの PC が起きたら続きから", "12日", null],
    ]);
    expect(b.more).toBe("多いので、先の 50 件だけ出しています。");
    const ai = { member_id: "m2", name: AI, ai: true };
    const pool = queueOf("pool", { view: "pool", counts, more: false, rows: [row("5"), row("6", { owner: ai })] }, x);
    expect(pool.rows.map((r) => r.act ?? null)).toEqual(["take", null]);
    const orphan = queueOf(
      "orphan",
      { view: "orphan", counts, more: false, rows: [row("7")] },
      { ...x, aside: "一言" },
    );
    expect([orphan.title, orphan.rows[0]!.act, orphan.aside]).toEqual(["目標が決まっていないチケット", "goal", "一言"]);
  });

  it("K2037-UT-010 会話のまとめ：範囲の 1 行と、行の在る区画だけ。消した・送った行は出さない（捨てた行は出す）。押す物は区画ごと", () => {
    const line = (id: string, group: string, state: string) => ({
      id,
      group,
      title: `題 ${id}`,
      note: "",
      state,
      raise_group_id: null,
    });
    const items = [
      line("l1", "learned", "kept"),
      line("l2", "learned", "removed"),
      line("r1", "raise", "sent"),
      line("d1", "dropped", "removed"),
    ];
    const got = digestOf({ from_on: "2026-12-27", to_on: TODAY, conversations: 7, decisions: 5, items }, at);
    expect(got.range).toBe("12/27〜12/28 · 会話 7 · 承認・差し戻し 5 · 7:30 にまとめた（あなたの PC で読みました）");
    expect(got.groups.map((g) => [g.key, g.items.map((i) => i.id), g.acts])).toEqual([
      ["learned", ["l1"], ["fix", "remove"]],
      ["dropped", ["d1"], ["keep"]],
    ]);
  });

  it("K2037-UT-011 空と設定前：チケットが 1 件でも在ればいつもの形・1 件も無くて設定が残っていれば設定前・残っていなければ空", () => {
    expect(screenOf({ setupLeft: 3, any: true })).toBe("full");
    expect(screenOf({ setupLeft: 3, any: false })).toBe("setup");
    expect(screenOf({ setupLeft: 0, any: false })).toBe("empty");
  });

  it("K2037-UT-012 前の道の送り先：日と見え方を引き継ぐ・形の違う値は落とす・1 件を開く道は uuid の時だけチケットの頁・足す道は作る面", () => {
    const id = "0193c5a0-0000-7000-8000-000000000002";
    expect(oldLink({})).toBe("/tickets?view=today");
    expect(oldLink({ date: "2026-12-29", view: "pool" })).toBe("/tickets?view=today&date=2026-12-29&part=pool");
    expect(oldLink({ date: "x", view: "gantt", from: "today" })).toBe("/tickets?view=today");
    expect(oldLink({ view: ["digest", "pool"] })).toBe("/tickets?view=today&part=digest");
    expect(oldLink({ open: id })).toBe(`/tickets/${id}`);
    expect(oldLink({ open: "//example.com" })).toBe("/tickets?view=today");
    expect(oldLink({ add: "1" })).toBe("/tickets?new=1");
  });
});
