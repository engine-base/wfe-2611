// K-2017 タスク /tasks の画面の試験（k2017-tasks.spec.ts・k2017-tasks-more.spec.ts）が使う、網の手前の差し替えと道具。
//   土台は一覧の試験の tests/k/list-mock.ts の mockList（外枠 getShell・承認待ちの一覧・グループ・種類・メンバー・チケットの一覧）。後から足した道が先に当たる。
//   この葉が足す口：
//     GET   /api/v1/me/task-day[?date=]                 getMyTaskDay      → 200 { data: TaskDay }
//     PUT   /api/v1/me/task-day                         commitMyTaskDay   ← { date, ticket_ids, capacity_minutes? }
//     POST  /api/v1/me/task-day/close                   closeMyTaskDay    ← { date, moves }
//     GET   /api/v1/me/task-day/notes[?date=]           getMyTaskNotes    → 200 { data: TaskNotes }
//     POST  /api/v1/me/task-day/notes                   requestMyTaskNote ← { date, kind } → 201
//     GET   /api/v1/me/task-queue?view=                 listMyTaskQueue   → 200 { data: { view, counts, rows, more } }
//     PUT   /api/v1/tickets/:id/task-mark               setTicketTaskMark ← { next_move?, goal_state?, goal_id? }
//     PATCH /api/v1/me/talk-digest-items/:id            updateTalkDigestItem
//   前から在る口（この画面が呼ぶ物）：getMyClone・listTicketStages・listTicketTimeline・listTicketRuns・completeTicket・updateTicket・
//     createTicket・delegateTicket・createTicketHandover・approveApproval。書く口は届いた体を calls.wrote に残す。
//   今日の日付は口の答えの today（2026-12-28）で決まる（画面は自分の時計で今日を決めない）。作り物の期限が日が進んで「N 日過ぎ」に替わらないよう、spec の側で時計を NOW に止める。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { type Page } from "@playwright/test";
import { DEFAULT_STAGES } from "./create-mock";
import { idOf } from "./list-mock";
import { cloneMe } from "./room-mock";
import { shellReply, type ShellOpts } from "./shell-answer";

export const TODAY = "2026-12-28";
/** 止める時計（日本時間 2026-12-28 09:00） */
export const NOW = new Date("2026-12-28T00:00:00.000Z");
export const TOMORROW = "2026-12-29";
export const YESTERDAY = "2026-12-27";
export const AI = "高本のAI";
export const MSG_DOWN = "Kaname の調子が悪くなっています。運営が直しています。あなたの操作や PC の問題ではありません";
export const MSG_002 = "選んだチケットに、今日の分に入れられない物があります。読み直してから、もう一度お試しください";
export const MSG_012 = "あなたの PC がつながっていません。PC で Kaname Bridge を開いてから、もう一度お試しください";
export const tid = idOf;

export type Row = Record<string, unknown>;
export type Reply = { status: number; body: unknown };
export const ok = (data: unknown, status = 200): Reply => ({ status, body: { data } });
export const fail = (status: number, code: string): Reply => ({ status, body: { error: "conflict", code } });
export const TODO = { id: DEFAULT_STAGES[0]!.id, name: "未着手", key: "todo", color_key: "teal-light" };
export const DONE = { id: DEFAULT_STAGES[6]!.id, name: "完了", key: "done", color_key: "sage" };

export const item = (n: number, o: Row = {}): Row => ({
  id: tid(n),
  number: `EG-${100 + n}`,
  title: `チケット ${n}`,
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
export const day = (o: Row = {}, plan: Row = {}): Row => ({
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
export const COMMITTED = { state: "committed", committed_at: "2026-12-27T22:42:00.000Z", candidate_count: 4 };
const NONE = { state: "none", requested_at: null, done_at: null, body: null };
export const note = (
  state: string,
  body: unknown = null,
  done_at: string | null = "2026-12-27T22:30:00.000Z",
): Row => ({
  state,
  requested_at: "2026-12-27T22:29:00.000Z",
  done_at: state === "pending" ? null : done_at,
  body,
});
export const notes = (o: Row = {}): Row => ({
  date: TODAY,
  pc: "live",
  backlog: { days: 0, conversations: 0 },
  letter: NONE,
  candidates: NONE,
  evening: NONE,
  digest: NONE,
  ...o,
});
/** 朝の見本：持ち越し 1・期限切れ 1・今日が期限 1・開始日が来た 1（見込みは 20 分ずつ）。AI が選んだのは 2 本目と 3 本目 */
export const MORNING = day({
  candidates: [
    item(1, { reason: "carry", due_on: null }),
    item(2, { reason: "overdue", overdue: true, due_on: "2026-12-20", ai_pick: true }),
    item(3, { reason: "due", ai_pick: true }),
    item(4, { reason: "start", start_on: YESTERDAY, due_on: "2027-01-10" }),
  ],
});
/** 日中の見本：選んだ 3 本（1 本は終えた）と、候補 1 本 */
export const DAY = day(
  {
    items: [
      item(1, { reason: "picked", done: true, stage: DONE, actual_minutes: 12 }),
      item(2, { reason: "picked" }),
      item(3, { reason: "picked", due_on: "2027-01-10" }),
    ],
    candidates: [item(4, { reason: "start" })],
  },
  { ...COMMITTED, capacity_minutes: 240, estimate_minutes: 40 },
);
export const queue = (view: string, rows: Row[] = [], counts: Row = { blocked: 0, pool: 0, orphan: 0 }): Row => ({
  view,
  counts,
  rows,
  more: false,
});
export const queueRow = (n: number, o: Row = {}): Row => ({
  id: tid(n),
  number: `EG-${100 + n}`,
  title: `チケット ${n}`,
  stage: TODO,
  owner: { member_id: "33333333-0000-4000-8000-000000000001", name: "佐藤", ai: false },
  due_on: null,
  estimate_minutes: null,
  overdue: false,
  next_move: null,
  reason: null,
  since: "2026-12-16T03:00:00.000Z",
  goal: null,
  ...o,
});

export interface Wrote {
  method: string;
  path: string;
  body: Row | null;
}
export interface Calls {
  /** 読む口 getMyTaskDay に届いた問い合わせの字（"" か "?date=…"） */
  get: string[];
  put: Row[];
  close: Row[];
  notes: number;
  ask: Row[];
  queue: string[];
  mark: { id: string; body: Row }[];
  digest: { id: string; body: Row }[];
  /** 前から在る書く口に届いた物（完了・直す・作る・任せる・引き継ぎ・承認） */
  wrote: Wrote[];
}
export interface Handlers {
  day: (date: string | null, n: number) => Reply;
  put?: (body: Row, n: number) => Reply;
  close?: (body: Row) => Reply;
  notes?: (n: number) => Reply;
  ask?: (body: Row, n: number) => Reply;
  queue?: (view: string | null, n: number) => Reply;
  mark?: (id: string, body: Row) => Reply;
  digest?: (id: string, body: Row) => Reply;
  runs?: (id: string) => Reply;
  /** 前から在る書く口の答え（渡さなければ 200・作る口は 201 で id は tid(900)） */
  write?: (w: Wrote) => Reply | null;
  shell?: ShellOpts;
}
const json = (r: Reply) => ({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
const WRITES: readonly [string, RegExp][] = [
  ["POST", /^\/api\/v1\/tickets$/],
  ["PATCH", /^\/api\/v1\/tickets\/[^/]+$/],
  ["POST", /^\/api\/v1\/tickets\/[^/]+\/(complete|delegate|handovers)$/],
  ["POST", /^\/api\/v1\/approvals\/[^/]+\/approve$/],
];

/** タスクの口と、この画面が呼ぶ前からの口を差し替える（mockList の後に呼ぶ）。届いた要求を残す */
export async function taskApi(page: Page, h: Handlers): Promise<Calls> {
  const calls: Calls = { get: [], put: [], close: [], notes: 0, ask: [], queue: [], mark: [], digest: [], wrote: [] };
  if (h.shell) await page.route(/\/api\/v1\/shell(\?.*)?$/, (route) => route.fulfill(json(shellReply(h.shell))));
  await page.route(/\/api\/v1\/(clones\/me|ticket_stages)(\?.*)?$/, (route, req) => {
    const p = new URL(req.url()).pathname;
    return route.fulfill(json(p.endsWith("/clones/me") ? ok(cloneMe("live")) : ok(DEFAULT_STAGES)));
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/(timeline|runs)(\?.*)?$/, (route, req) => {
    const m = /\/tickets\/([^/]+)\/(timeline|runs)$/.exec(new URL(req.url()).pathname)!;
    return route.fulfill(json(m[2] === "runs" && h.runs ? h.runs(m[1]!) : ok([])));
  });
  await page.route(/\/api\/v1\/(tickets|approvals)(\/[^?]*)?(\?.*)?$/, async (route, req) => {
    const p = new URL(req.url()).pathname;
    const hit = WRITES.some(([m, re]) => m === req.method() && re.test(p));
    if (!hit) return route.fallback();
    const w: Wrote = { method: req.method(), path: p.replace("/api/v1", ""), body: req.postDataJSON() as Row | null };
    calls.wrote.push(w);
    const r = h.write?.(w) ?? (w.method === "POST" && w.path === "/tickets" ? ok({ id: tid(900) }, 201) : ok({}));
    return route.fulfill(json(r));
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/task-mark$/, (route, req) => {
    const id = /\/tickets\/([^/]+)\/task-mark$/.exec(new URL(req.url()).pathname)![1]!;
    const body = req.postDataJSON() as Row;
    calls.mark.push({ id, body });
    return route.fulfill(
      json(h.mark?.(id, body) ?? ok({ ticket_id: id, next_move: null, goal_state: "own", goal: null })),
    );
  });
  await page.route(/\/api\/v1\/me\/talk-digest-items\/[^/?]+$/, (route, req) => {
    const id = new URL(req.url()).pathname.split("/").pop()!;
    const body = req.postDataJSON() as Row;
    calls.digest.push({ id, body });
    return route.fulfill(json(h.digest?.(id, body) ?? ok({ id, ...body })));
  });
  await page.route(/\/api\/v1\/me\/task-queue(\?.*)?$/, (route, req) => {
    const view = new URL(req.url()).searchParams.get("view");
    calls.queue.push(String(view));
    return route.fulfill(json(h.queue?.(view, calls.queue.length) ?? ok(queue(String(view)))));
  });
  await page.route(/\/api\/v1\/me\/task-day(\/close|\/notes)?(\?.*)?$/, (route, req) => {
    const u = new URL(req.url());
    const tail = u.pathname.replace("/api/v1/me/task-day", "");
    let r: Reply = fail(404, "NOT_FOUND");
    if (req.method() === "GET" && tail === "") {
      calls.get.push(u.search);
      r = h.day(u.searchParams.get("date"), calls.get.length);
    } else if (req.method() === "GET" && tail === "/notes") {
      calls.notes += 1;
      r = h.notes?.(calls.notes) ?? ok(notes());
    } else if (req.method() === "PUT" && tail === "" && h.put) {
      calls.put.push(req.postDataJSON() as Row);
      r = h.put(req.postDataJSON() as Row, calls.put.length);
    } else if (req.method() === "POST" && tail === "/close" && h.close) {
      calls.close.push(req.postDataJSON() as Row);
      r = h.close(req.postDataJSON() as Row);
    } else if (req.method() === "POST" && tail === "/notes") {
      const body = req.postDataJSON() as Row;
      calls.ask.push(body);
      r = h.ask?.(body, calls.ask.length) ?? ok({ job_id: tid(800), kind: body["kind"], state: "pending" }, 201);
    }
    return route.fulfill(json(r));
  });
  return calls;
}

export const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
/** 区画のタブ（名前と件数。例「今日のタスク 2」） */
export const tab = (page: Page, name: string | RegExp) => page.getByRole("tab", { name });
export const table = (page: Page, name: string) => page.getByRole("table", { name });
export const rows = (page: Page, name: string) => table(page, name).locator("tbody tr");
export const rowOf = (page: Page, name: string, title: string) => rows(page, name).filter({ hasText: title });
export const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
/** 行の題名を押して、右（狭い幅は中身）に 1 件を開く */
export const openRow = (page: Page, name: string, title: string) =>
  rowOf(page, name, title).getByRole("link", { name: title, exact: true }).click();
export const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 画面の字から、行の頭に入る見えない字（U+2060）を外す */
export const plain = (s: string | null) => (s ?? "").replaceAll("⁠", "").trim();
