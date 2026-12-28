// K-2017 タスク /tasks の、口の答えを下絵の部品（features/V2/tasks の TasksView・TasksQueueView・TasksDigestView）に渡す形へ直す関数の単体の試験。
//   関数は apps/web/features/V2/tasks/task-data.ts（口を呼ばない・React を描かない）。行 ID（K2017-UT-…）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   今日は口の答えの today で決まる（自分の時計を読まない）。時刻の字は日本時間。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { capacityOf, detailOf, digestOf, dueText, groupsOf, minutesText, modeOf } from "@/features/V2/tasks/task-data";
import { navOf, partsOf, queueOf, rowsOf, screenOf, startTomorrow } from "@/features/V2/tasks/task-data";
import type { TaskDay, TaskDayItem, TaskNotes, TaskUi } from "@/features/V2/tasks/task-data";

const TODAY = "2026-12-28";
const AI = "高本のAI";
const TODO = { id: "st-todo", name: "未着手", key: "todo", color_key: "gray" };
const DONE = { id: "st-done", name: "完了", key: "done", color_key: "green" };
const NO_UI: TaskUi = { picked: [], moves: {}, open: null };

const item = (id: string, o: Partial<TaskDayItem> = {}): TaskDayItem => ({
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
const kid = (id: string, done = false): TaskDayItem["children"][number] => ({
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
const day = (o: Partial<TaskDay> = {}, plan: Partial<TaskDay["plan"]> = {}): TaskDay => ({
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
const notes = (o: Partial<TaskNotes> = {}): TaskNotes => ({
  date: TODAY,
  pc: "live",
  backlog: { days: 0, conversations: 0 },
  letter: NONE,
  candidates: NONE,
  evening: NONE,
  digest: NONE,
  ...o,
});
const ready = <B>(body: B, done_at = "2026-12-27T22:30:00.000Z") => ({ state: "ready", requested_at: done_at, done_at, body }) as const;

describe("K-2017 タスクの画面の決まり（task-data.ts）", () => {
  it("K2017-UT-001 分と期限の字：0・20・59 分は「0分」「20分」「59分」・60・95・240 分は「1h00」「1h35」「4h00」。期限は 今日・明日・ほかは「12/31」・無ければ出さない", () => {
    expect([0, 20, 59, 60, 95, 240].map(minutesText)).toEqual(["0分", "20分", "59分", "1h00", "1h35", "4h00"]);
    expect(dueText(TODAY, TODAY)).toBe("今日");
    expect(dueText("2026-12-29", TODAY)).toBe("明日");
    expect(dueText("2026-12-31", TODAY)).toBe("12/31");
    expect(dueText("2027-01-04", TODAY)).toBe("1/4");
    expect(dueText(null, TODAY)).toBeUndefined();
  });

  it("K2017-UT-002 朝・日中・夕方：確定していない今日と先の日は morning・確定した日は day・直している間は morning・整理している間は evening（先の日は day のまま）。締めた日と、確定していない過ぎた日は day", () => {
    expect(modeOf(day(), null)).toBe("morning");
    expect(modeOf(day({ date: "2026-12-29" }), null)).toBe("morning");
    expect(modeOf(day({ date: "2026-12-27" }), null)).toBe("day");
    expect(modeOf(day({}, { state: "committed" }), null)).toBe("day");
    expect(modeOf(day({}, { state: "committed" }), "pick")).toBe("morning");
    expect(modeOf(day({}, { state: "committed" }), "close")).toBe("evening");
    expect(modeOf(day({ date: "2026-12-29" }, { state: "committed" }), "close")).toBe("day");
    expect(modeOf(day({}, { state: "closed" }), "pick")).toBe("day");
    expect(modeOf(day({}, { state: "closed" }), "close")).toBe("day");
  });

  it("K2017-UT-003 行：番号・題名・状態・期限・見込み。子の在る物は親の行（子 1/2）の下に子の行が並ぶ。期限切れは赤（終えた物は赤にしない）・終えた物の時間は「実 8分」・AI に任せた物は ai・次の一手は題名の下の補足・選んだ行に selected と行き先", () => {
    const rows = rowsOf(
      [item("1", { next_move: "山田様に電話する", children: [kid("1a"), kid("1b", true)] }), item("2", { due_on: "2026-12-20", overdue: true, estimate_minutes: null })],
      { today: TODAY, open: "2", hrefOf: (id) => `/tasks?open=${id}` },
    );
    expect(rows.map((r) => [r.id, r.level, r.progress ?? null])).toEqual([
      ["1", "parent", "1/2"],
      ["1a", "child", null],
      ["1b", "child", null],
      ["2", "single", null],
    ]);
    expect(rows[0]).toMatchObject({ number: "EG-1", title: "チケット 1", due: "今日", time: "20分", note: "次の一手：山田様に電話する" });
    expect(rows[0]!.stage).toMatchObject({ id: "st-todo", name: "未着手", color: "gray" });
    expect(rows[2]).toMatchObject({ done: true, time: "実 8分" });
    expect(rows[3]).toMatchObject({ tone: "danger", due: "12/20", selected: true, href: "/tasks?open=2" });
    expect(rows[3]!.time).toBeUndefined();
    const more = rowsOf([item("3", { done: true, overdue: true, stage: DONE }), item("4", { delegated_to_clone: true, due_on: null })], { today: TODAY });
    expect(more[0]!.tone).toBeUndefined();
    expect(more[1]).toMatchObject({ ai: true });
    expect(more[1]!.due).toBeUndefined();
  });

  it("K2017-UT-004 区画（朝）：「高本のAIの候補」と「承認待ち」。選んだ物に札「今日の分」・選んでいない持ち越しに「持ち越し」。直している間は、選んである終えていない物 → 候補 の順。AI の名前が無い時は「今日の候補」", () => {
    const d = day({ candidates: [item("c1", { reason: "carry" }), item("c2", { ai_pick: true }), item("c3")] });
    const g = groupsOf(d, "morning", { picked: ["c2"], moves: {}, open: "c2" }, { aiName: AI, wait: [], ai: [] });
    expect(g.map((x) => [x.key, x.title, x.count])).toEqual([
      ["cand", "高本のAIの候補", 3],
      ["wait", "承認待ち", 0],
    ]);
    expect(g[0]!.rows.map((r) => [r.id, r.tag?.label ?? null, r.tag?.tone ?? null, r.selected ?? false])).toEqual([
      ["c1", "持ち越し", "warning", false],
      ["c2", "今日の分", "progress", true],
      ["c3", null, null, false],
    ]);
    const fixing = day({ items: [item("i1"), item("i2", { done: true })], candidates: [item("c1")] }, { state: "committed" });
    const again = groupsOf(fixing, "morning", { picked: ["i1"], moves: {}, open: null }, { aiName: null, wait: [], ai: [] });
    expect(again[0]!.title).toBe("今日の候補");
    expect(again[0]!.rows.map((r) => [r.id, r.tag?.label ?? null])).toEqual([
      ["i1", "今日の分"],
      ["c1", null],
    ]);
  });

  it("K2017-UT-005 区画（日中・夕方・締めた後・別の日）：日中は 今日のタスク・承認待ち・高本のAIが進めている・完了 の順（件数は親と 1 件の数）。夕方は「残ったもの」だけで、AI の案は札「案：明日へ」「案：高本のAIに引き継ぐ」「案：消す」、自分で選んだ行き先は「明日へ」「消す」。締めた後の今日のタスクは 0 件。別の日は「12月30日（水）のタスク」の 1 区画", () => {
    const items = [item("a", { done: true, actual_minutes: 12 }), item("b", { proposal: "tomorrow" }), item("c", { proposal: "handover" }), item("d", { proposal: "drop" }), item("e")];
    const wait = [{ id: "w1", title: "追いメール", from_name: AI, due_on: "2026-12-30", kind: "approval", decide_inline: true, created_at: "2026-12-27T08:00:00.000Z" }];
    const ai = [{ id: "x1", number: "EG-9", title: "新着の確認", stage: TODO }];
    const d = day({ items }, { state: "committed" });
    const g = groupsOf(d, "day", NO_UI, { aiName: AI, wait, ai });
    expect(g.map((x) => [x.key, x.title, x.count])).toEqual([
      ["today", "今日のタスク", 4],
      ["wait", "承認待ち", 1],
      ["ai", "高本のAIが進めている", 1],
      ["done", "完了", 1],
    ]);
    expect(g[1]!.link).toEqual({ label: "承認待ちへ", href: "/approvals" });
    expect(g[1]!.rows[0]).toMatchObject({ id: "w1", title: "追いメール", owner: AI, acts: [{ label: "送る", variant: "outlined" }] });
    expect(g[2]!.link).toEqual({ label: "動きを見る", href: "/ai" });
    expect(g[3]!.rows[0]).toMatchObject({ id: "a", time: "実 12分", done: true });
    const eve = groupsOf(d, "evening", { picked: [], moves: { e: "drop", b: "tomorrow" }, open: null }, { aiName: AI, wait, ai });
    expect(eve.map((x) => [x.key, x.title, x.count])).toEqual([["left", "残ったもの", 4]]);
    expect(eve[0]!.rows.map((r) => [r.id, r.tag?.label, r.tag?.tone])).toEqual([
      ["b", "明日へ", "neutral"],
      ["c", "案：高本のAIに引き継ぐ", "ai"],
      ["d", "案：消す", "ai"],
      ["e", "消す", "neutral"],
    ]);
    const closed = day({ items: [items[0]!, { ...items[1]!, moved: "tomorrow" }, { ...items[4]!, moved: "drop" }] }, { state: "closed" });
    expect(groupsOf(closed, "day", NO_UI, { aiName: AI, wait: [], ai: [] }).map((x) => [x.key, x.count])).toEqual([
      ["today", 0],
      ["wait", 0],
      ["ai", 0],
      ["done", 1],
    ]);
    const other = day({ date: "2026-12-30", candidates: [item("z", { due_on: "2026-12-30" })] }, {});
    expect(groupsOf(other, "day", NO_UI, { aiName: AI, wait, ai }).map((x) => [x.key, x.title, x.count])).toEqual([
      ["day", "12月30日（水）のタスク", 1],
    ]);
  });

  it("K2017-UT-006 見込みと使える時間：数は 見込み・使える時間・空き。使える時間が無い時は「使える時間を入れると、見込みと比べられます。」／収まる時は「まだ 2h25 空いています。」／超える時は「見込みが使える時間を 15分 超えています。」で空きは「0分」。AI の候補の文が在ればその文を出し、押す物は AI が付けた字", () => {
    const none = capacityOf(95, 0, null, null);
    expect(none.stats).toEqual([
      { label: "見込み", value: "1h35" },
      { label: "使える時間", value: "—" },
      { label: "空き", value: "—" },
    ]);
    expect(none.ai).toBe("使える時間を入れると、見込みと比べられます。");
    expect(none.act).toBe("使える時間を変える");
    const fit = capacityOf(95, 0, 240, null);
    expect(fit.stats.map((s) => s.value)).toEqual(["1h35", "4h00", "2h25"]);
    expect(fit.ai).toBe("まだ 2h25 空いています。");
    const over = capacityOf(255, 2, 240, null);
    expect(over.stats[2]!.value).toBe("0分");
    expect(over.ai).toBe("見込みが使える時間を 15分 超えています。");
    expect(over.note).toContain("見込みの無いチケットが 2 件あります");
    const ai = capacityOf(95, 0, 240, { ticket_ids: [], text: "まだ 2 時間 25 分 空いています。", suggest_ticket_id: "n1", suggest_label: "SOICO も今日に入れる" });
    expect(ai.ai).toBe("まだ 2 時間 25 分 空いています。");
    expect(ai.act).toBe("SOICO も今日に入れる");
  });

  it("K2017-UT-007 一日の流れの部品：申し送りは出来ている時だけ（時刻は日本時間「12/28（月）7:30」・リンク「高本のAIの動きを見る」/ai）。確定の後は「朝の計画 7:42 に確定（候補 5 → 3）」。溜まった会話が在れば「溜まっている分：2 日分・会話 7（記憶に使わない会話は読みません）」。確定した今日は夕方の予告・締めた後は「今日のまとめ」の文。夕方は夕方の案の文が申し送りになる", () => {
    const d = day({ items: [item("a"), item("b"), item("c", { done: true, actual_minutes: 21, estimate_minutes: 25 })] }, { state: "committed", committed_at: "2026-12-27T22:42:00.000Z", candidate_count: 5 });
    const n = notes({ backlog: { days: 2, conversations: 7 }, letter: ready({ lead: "まず見積もりを今日中に。", text: "おはようございます。" }) });
    const p = partsOf(d, n, "day", NO_UI, AI);
    expect(p.letter).toEqual({ at: "12/28（月）7:30", lead: "まず見積もりを今日中に。", text: "おはようございます。", links: [{ label: "高本のAIの動きを見る", href: "/ai" }] });
    expect(p.plan).toBe("朝の計画 7:42 に確定（候補 5 → 3）");
    expect(p.digest).toBe("溜まっている分：2 日分・会話 7（記憶に使わない会話は読みません）");
    expect(p.evening).toEqual({ at: "", text: "高本のAIが残りの振り分け案（消す／明日へ／引き継いでもらう）を出します。" });
    expect(p.capacity).toBeUndefined();
    expect(p.summary).toBeUndefined();
    const none = partsOf(day(), notes(), "morning", NO_UI, AI);
    expect([none.letter, none.plan, none.digest, none.evening, none.summary]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(none.capacity?.stats[0]).toEqual({ label: "見込み", value: "0分" });
    const eve = partsOf(d, notes({ evening: ready({ lead: "残った 2 件の振り分け案です。", text: "2 件とも明日へ。", moves: [] }, "2026-12-28T09:00:00.000Z") }), "evening", NO_UI, AI);
    expect(eve.letter).toMatchObject({ at: "12/28（月）18:00", lead: "残った 2 件の振り分け案です。", links: [] });
    expect(eve.evening).toBeUndefined();
    const closed = partsOf(day({ items: d.items }, { state: "closed" }), notes(), "day", NO_UI, AI);
    expect(closed.summary).toBe("今日終えたのは 1 件 · 実時間 21 分（見込み 25 分）。明日の候補は朝に出し直します。");
    expect(closed.evening).toBeUndefined();
  });

  it("K2017-UT-008 選んだ 1 件の中身：札は「タスク」と形ごとの札（朝「今日の候補」・夕方「残った」・終えた物「完了」）。下の押す物は 日中＝終わりにする・引き継いでもらう・明日へ／朝＝今日に入れる・明日へ・今日はやらない／夕方＝明日へ・引き継いでもらう・消す／終えた物＝取り消す。見込みと実績は「実 12分 / 見込み 30分」。子タスクの表と「足す」「高本のAIに分けてもらう」。動きは新しい順の記録を古い順に", () => {
    const it0 = item("a", { estimate_minutes: 30, actual_minutes: 12, next_move: "電話する", children: [kid("a1"), kid("a2", true)] });
    const x = { aiName: AI, today: TODAY, me: "高本", timeline: [{ at: "2026-12-27T23:00:00.000Z", who: "高本", what: "状態を作業中に" }, { at: "2026-12-27T22:00:00.000Z", who: AI, what: "下書きを作った" }], run: null };
    const d = detailOf(it0, "day", NO_UI, x);
    expect(d.number).toBe("EG-a");
    expect(d.tags).toEqual([{ label: "タスク", tone: "neutral" }]);
    expect(d.ask).toBe("次の一手：電話する");
    expect(d.acts.map((a) => [a.label, a.variant])).toEqual([
      ["終わりにする", "primary"],
      ["引き継いでもらう", "outlined"],
      ["明日へ", "ghost"],
    ]);
    expect(d.facts.map((f) => [f.k, f.v])).toEqual([
      ["状態", "未着手"],
      ["担当", "高本"],
      ["期限", "今日"],
    ]);
    expect(d.time).toEqual({ value: 12, max: 30, text: "実 12分 / 見込み 30分" });
    expect(d.goal).toBeUndefined();
    expect(d.sub?.title).toBe("子タスク 1/2");
    expect(d.sub?.acts.map((a) => a.label)).toEqual(["足す", "高本のAIに分けてもらう"]);
    expect(d.log.map((l) => [l.at, l.who])).toEqual([
      ["7:00", AI],
      ["8:00", "高本"],
    ]);
    expect(detailOf(it0, "morning", NO_UI, x).tags[1]).toEqual({ label: "今日の候補", tone: "ai" });
    expect(detailOf(it0, "morning", NO_UI, x).acts.map((a) => a.label)).toEqual(["今日に入れる", "明日へ", "今日はやらない"]);
    expect(detailOf(it0, "evening", NO_UI, x).tags[1]).toEqual({ label: "残った", tone: "warning" });
    expect(detailOf(it0, "evening", NO_UI, x).acts.map((a) => a.label)).toEqual(["明日へ", "引き継いでもらう", "消す"]);
    const fin = detailOf(item("b", { done: true, stage: DONE }), "day", NO_UI, x);
    expect(fin.tags[1]).toEqual({ label: "完了", tone: "success" });
    expect(fin.acts.map((a) => a.label)).toEqual(["取り消す"]);
  });

  it("K2017-UT-009 止まっている 1 件：最新の実行が止まっていれば札「止まっている」と知らせ「運営が直しています。」・押す物は［高本のAIの動きを見る］（/ai）だけ。止まった訳の種類が運営の決まり（ops_hook）なら札「運営の決まりで待っている」と hooked（訳と、この後どうなるか）。止まっていなければどちらも出さない", () => {
    const base = { aiName: AI, today: TODAY, me: "高本", timeline: [] };
    const it0 = item("a", { delegated_to_clone: true });
    const stopped = detailOf(it0, "day", NO_UI, { ...base, run: { status: "stopped", reason_kind: "skill_stopped", stopped_reason: "スキルが止まった", hook: null } });
    expect(stopped.tags[1]).toEqual({ label: "止まっている", tone: "danger" });
    expect(stopped.stopped).toBe("運営が直しています。");
    expect(stopped.acts).toEqual([{ label: "高本のAIの動きを見る", variant: "outlined", href: "/ai" }]);
    const hooked = detailOf(it0, "day", NO_UI, { ...base, run: { status: "stopped", reason_kind: "ops_hook", stopped_reason: null, hook: { why: "22:00〜7:00 は外に出しません", next: "7:00 に続きを実行します。" } } });
    expect(hooked.tags[1]).toEqual({ label: "運営の決まりで待っている", tone: "warning" });
    expect(hooked.hooked).toEqual({ why: "22:00〜7:00 は外に出しません", next: "7:00 に続きを実行します。" });
    expect(hooked.stopped).toBeUndefined();
    const fine = detailOf(it0, "day", NO_UI, { ...base, run: { status: "running", reason_kind: null, stopped_reason: null, hook: null } });
    expect([fine.stopped, fine.hooked]).toEqual([undefined, undefined]);
  });

  it("K2017-UT-010 道しるべ・詰まっている・引き継げる仕事・行き先のないタスク：数は口の counts。詰まっているの列は やること・担当・理由・いつから・一手 で、理由の札は 保留・承認待ち・スキルが止まった・PC が閉じている。引き継げる仕事は行の中に［引き継ぐ］・行き先のないタスクは札「行き先がない」と［目標を選ぶ］。AI の文は在る時だけ", () => {
    const counts = { blocked: 4, pool: 3, orphan: 2 };
    expect(navOf(counts, "pool")).toEqual({ current: "pool", ...counts });
    const row = (id: string, o: Record<string, unknown> = {}) => ({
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
    const blocked = queueOf("blocked", { view: "blocked", counts, more: false, rows: [
      row("1", { reason: { kind: "hold", text: "先方の担当者が異動" } }),
      row("2", { reason: { kind: "approval", text: null }, owner: { member_id: "m2", name: AI, ai: true } }),
      row("3", { reason: { kind: "stopped", text: null } }),
      row("4", { reason: { kind: "pc", text: null } }),
    ] }, { aiName: AI, today: TODAY, now: "2026-12-28T03:00:00.000Z", aside: null });
    expect(blocked.title).toBe("詰まっている");
    expect(blocked.sub).toBe("詰まっている物には必ず理由が付き、理由ごとに次の一手が出ます");
    expect(blocked.cols.map((c) => c.label)).toEqual(["やること", "担当", "理由", "いつから", "一手"]);
    expect(blocked.rows.map((r) => [r.tag?.label, r.tag?.tone, r.note ?? null, r.since])).toEqual([
      ["保留", "warning", "先方の担当者が異動", "12日"],
      ["承認待ち", "warning", "あなたの承認で止まっている", "12日"],
      ["スキルが止まった", "danger", "運営が直しています", "12日"],
      ["PC が閉じている", "neutral", "あなたの PC が起きたら続きから", "12日"],
    ]);
    expect(blocked.rows[1]!.acts).toEqual([{ label: "承認待ちを開く", variant: "primary", href: "/approvals" }]);
    expect(blocked.rows[1]!.ai).toBe(true);
    expect(blocked.ai).toBeUndefined();
    const pool = queueOf("pool", { view: "pool", counts, more: false, rows: [row("5", { due_on: "2026-12-29", estimate_minutes: 120, next_move: "要件を確認する" })] }, { aiName: AI, today: TODAY, now: "2026-12-28T03:00:00.000Z", aside: "田中さんの提案書は明日期限です。" });
    expect(pool.title).toBe("引き継げる仕事");
    expect(pool.rows[0]).toMatchObject({ owner: "佐藤", due: "明日", time: "2h00", note: "次の一手：要件を確認する", acts: [{ label: "引き継ぐ", variant: "outlined" }] });
    expect(pool.ai?.text).toBe("田中さんの提案書は明日期限です。");
    const orphan = queueOf("orphan", { view: "orphan", counts, more: false, rows: [row("6", { overdue: true, due_on: "2026-12-20", reason: { kind: "no_goal", text: null } })] }, { aiName: AI, today: TODAY, now: "2026-12-28T03:00:00.000Z", aside: null });
    expect(orphan.title).toBe("行き先のないタスク");
    expect(orphan.rows[0]).toMatchObject({ tag: { label: "行き先がない", tone: "danger" }, tone: "danger", acts: [{ label: "目標を選ぶ", variant: "outlined" }] });
    expect(orphan.picks?.map((p) => p.label)).toEqual(["すべて", "期限切れ", "AIの分"]);
  });

  it("K2017-UT-011 昨日の会話をまとめた：範囲の 1 行は「12/27〜12/28 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた（あなたの PC で読みました）」。区画は 覚えた・まとめた・上げる候補・捨てた・上で変わったこと の順（行の無い区画は出さない）。押す物は 覚えた＝直す・消す／まとめた＝戻す／上げる候補＝上げ先を変える・送る／捨てた＝拾い直す。消した・戻した・送った行は出さない", () => {
    const body = {
      from_on: "2026-12-27",
      to_on: "2026-12-28",
      conversations: 7,
      decisions: 5,
      items: [
        { id: "l1", group: "learned", title: "請求書は税込を先に書く", note: "差し戻し 1 件から", state: "kept", raise_group_id: null },
        { id: "l2", group: "learned", title: "消した物", note: "", state: "removed", raise_group_id: null },
        { id: "m1", group: "merged", title: "単価の記憶を 1 つにまとめた", note: "前と後", state: "kept", raise_group_id: null },
        { id: "r1", group: "raise", title: "着手金は契約時に 3 割", note: "上げ先 会社全体", state: "kept", raise_group_id: "g1" },
        { id: "r2", group: "raise", title: "送った物", note: "", state: "sent", raise_group_id: "g1" },
        { id: "x1", group: "dropped", title: "明日の 10 時に電話する", note: "予定", state: "removed", raise_group_id: null },
      ],
    };
    const v = digestOf(body, "2026-12-27T22:48:00.000Z");
    expect(v.range).toBe("12/27〜12/28 · 会話 7 · 承認・差し戻し 5 · 7:48 にまとめた（あなたの PC で読みました）");
    expect(v.groups.map((g) => [g.key, g.title, g.items.map((i) => i.id)])).toEqual([
      ["learned", "覚えた（あなたの記憶）", ["l1"]],
      ["merged", "まとめた（前と後を残しています）", ["m1"]],
      ["raise", "上のグループに上げる候補（送るまで上がりません）", ["r1"]],
      ["dropped", "捨てた（今回だけの話）", ["x1"]],
    ]);
    expect(v.groups.map((g) => g.items[0]!.acts.map((a) => a.label))).toEqual([["直す", "消す"], ["戻す"], ["上げ先を変える", "送る"], ["拾い直す"]]);
  });

  it("K2017-UT-012 どの形で出すか：閲覧のみで読めない（403）は noaccess／はじめの設定が残っていてチケットが 1 本も無いは setup／設定は済んでいてチケットが 1 本も無いは empty／会社の役がメンバーは member／ほかは full", () => {
    expect(screenOf({ forbidden: true, view: null, setupLeft: 0, any: true })).toBe("noaccess");
    expect(screenOf({ forbidden: false, view: "full", setupLeft: 2, any: false })).toBe("setup");
    expect(screenOf({ forbidden: false, view: "full", setupLeft: 0, any: false })).toBe("empty");
    expect(screenOf({ forbidden: false, view: "full", setupLeft: 2, any: true })).toBe("full");
    expect(screenOf({ forbidden: false, view: "member", setupLeft: 0, any: true })).toBe("member");
    expect(screenOf({ forbidden: false, view: "full", setupLeft: 0, any: true })).toBe("full");
  });

  it("K2017-UT-013 ［明日へ］で書く開始日：期限なし・期限が明日・先の物は次の日／期限が今日・過ぎた物は null（開始日は期限より後に出来ない）／行が無ければ次の日", () => {
    for (const due of [null, "2026-12-29", "2027-01-10"])
      expect(startTomorrow({ due_on: due }, TODAY), String(due)).toBe("2026-12-29");
    for (const due of [TODAY, "2026-12-20"]) expect(startTomorrow({ due_on: due }, TODAY), due).toBeNull();
    expect(startTomorrow(undefined, "2026-12-31")).toBe("2027-01-01");
  });
});
