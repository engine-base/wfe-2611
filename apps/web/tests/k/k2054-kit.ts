// K-2054 の画面の試験（k2054-goals-work.spec.ts）が読む道具：口の答えの見本・網の手前の差し替え・開く。
//   ログイン・外枠・役は本物。頁が呼ぶ口だけを page.route で差し替える。本人の Bridge（127.0.0.1:38617）には届かせない
import type { Page, Route } from "@playwright/test";
import { openAt } from "./f10-kit";

export const WAIT = { timeout: 15_000 };
export type Reply = { status: number; body: unknown };
export const ok = (data: unknown, meta?: unknown, code = 200): Reply => ({
  status: code,
  body: meta === undefined ? { data } : { data, meta },
});
export const fail = (status: number, error: string, code: string): Reply => ({ status, body: { error, code } });

const u = (n: number) => `0193c5a0-0000-7000-8000-0000000054${String(n).padStart(2, "0")}`;
export const GOAL = u(1);
export const HYP = u(2);
const SATO = { id: u(3), name: "佐藤 花子", ai: false };
const TODAY = "2026-12-15";
const goal = (o: Record<string, unknown> = {}) => ({
  id: GOAL,
  parent_id: null,
  depth: 0,
  owner_kind: "scope",
  owner_scope_id: u(4),
  owner_member_id: null,
  owner_name: "営業",
  layer: "グループ",
  title: "受注を 10 件にする",
  why: null,
  unit: "件",
  decimals: 0,
  target_value: 10,
  actual_value: 4,
  pct: 40,
  period_start: "2026-12-01",
  period_end: "2026-12-31",
  ended_at: null,
  version: 1,
  revised_at: null,
  rollup_kind: null,
  rollup_spec: null,
  actual_from: "manual",
  allocated: null,
  unallocated: null,
  agreement: null,
  mine: false,
  can_edit: true,
  entry_mode: "add",
  ...o,
});
export const TITLE = "一覧を最初に見せると返信が増える";
export const hyp = (o: Record<string, unknown> = {}) => ({
  id: HYP,
  goal_id: GOAL,
  need: "提案の返信が遅い",
  title: TITLE,
  reason: "返信のあった 3 件は一覧が先だった",
  status: "candidate",
  source: "person",
  created_by: SATO,
  created_at: "2026-12-10T03:00:00.000Z",
  owner: SATO,
  mine: true,
  can_edit: true,
  version: 1,
  metric: "返信率",
  unit: "%",
  baseline: 10,
  target: 20,
  judge_on: "2026-12-31",
  judged_at: null,
  adopted_at: null,
  learned: null,
  results: [],
  measures: [
    {
      id: u(5),
      title: "提案の 1 枚目を替える",
      owner: SATO,
      budget_yen: 50_000,
      cost_yen: null,
      starts_on: "2026-12-10",
      ends_on: "2026-12-25",
      draft_steps: ["1 枚目を作る"],
      version: 1,
      minutes: null,
      tickets: [],
    },
  ],
  ...o,
});
export const RUNNING = hyp({ status: "running", version: 2, adopted_at: "2026-12-15T01:00:00.000Z" });
export const BOARD = { today: TODAY, goals: [goal()], items: [hyp()], people: [SATO], ideas: [] };
export const NO_HYP = { ...BOARD, items: [] };
export const PROGRESS = {
  today: TODAY,
  view: "own",
  goals: [
    goal({ owner_kind: "member", owner_scope_id: null, owner_member_id: SATO.id, owner_name: SATO.name, mine: true }),
  ],
  tickets: [
    { id: u(6), number: "EG-1", title: "提案を送る", goal_id: GOAL, stage: "進行中", done: false, due_on: TODAY },
  ],
  shared: [],
};
export const NO_GOAL = { ...PROGRESS, goals: [], tickets: [] };
export const SHARED = {
  ...NO_GOAL,
  view: "shared",
  shared: [{ id: u(7), title: "渡された案件", stage: "提案", occurred_on: "2026-12-20" }],
};
const none = { factors: [], carry: [], reading: null };
export const REVIEW = {
  today: TODAY,
  goals: [goal({ period_start: "2026-11-01", period_end: "2026-11-30" })],
  lead: true,
  periods: [
    {
      ...none,
      key: "monthly",
      label: "月次",
      form: "period",
      from: "2026-11-01",
      to: "2026-11-30",
      rows: [{ goal_id: GOAL, parent_id: null, judged: true, actual: 7, target: 10, diff: -3, pct: 70, met: false }],
      tally: { met: 0, missed: 1, unrecorded: 0 },
    },
    {
      ...none,
      key: "carry",
      label: "繰り越し",
      form: "carry",
      from: "2026-12-01",
      to: "2026-12-31",
      rows: [],
      tally: { ok: 0, hard: 0, miss: 0 },
    },
  ],
  shares: {
    version: 3,
    items: [
      { key: "monthly", label: "月次", manager: true, member: false, viewer: false },
      { key: "carry", label: "繰り越し", manager: true, member: false, viewer: false },
    ],
  },
};
const CLONE = { name: "高本", full_name: "高本 聖斗", since: "2026-12-01", pc: { state: "none", label: null } };
const NORMAL = {
  components: [{ key: "runs", label: "AI の実行", state: "normal" }],
  bands: [],
  maintenance_now: null,
};

const PATHS: readonly (readonly [string, RegExp, Key])[] = [
  ["GET", /^\/api\/v1\/hypotheses$/, "board"],
  ["POST", /^\/api\/v1\/hypotheses$/, "create"],
  ["POST", /^\/api\/v1\/hypotheses\/[^/]+\/status$/, "status"],
  ["POST", /^\/api\/v1\/hypotheses\/[^/]+\/results$/, "result"],
  ["GET", /^\/api\/v1\/my-progress$/, "progress"],
  ["GET", /^\/api\/v1\/review$/, "review"],
  ["PUT", /^\/api\/v1\/review\/shares$/, "shares"],
  ["GET", /^\/api\/v1\/clones\/me$/, "clone"],
  ["GET", /^\/api\/v1\/service-status$/, "service"],
];
type Key = "board" | "create" | "status" | "result" | "progress" | "review" | "shares" | "clone" | "service";
export interface Mock {
  reply: Record<Key, () => Reply>;
  /** 口ごとに届いた体（読む口は null） */
  sent: Record<Key, unknown[]>;
  /** その口の答えを止める（返した関数を呼ぶと流れる） */
  hold: (key: Key) => () => void;
}
export async function mock(page: Page, o: Partial<Record<Key, () => Reply>> = {}): Promise<Mock> {
  const gates = new Map<Key, Promise<void>>();
  const m: Mock = {
    reply: {
      board: () => ok(BOARD),
      create: () => ok(hyp(), undefined, 201),
      status: () => ok(RUNNING, { made: [HYP] }),
      result: () => ok(hyp({ status: "worked", version: 3 }), undefined, 201),
      progress: () => ok(PROGRESS),
      review: () => ok(REVIEW),
      shares: () => ok({ ...REVIEW.shares, version: 5 }),
      clone: () => ok(CLONE),
      service: () => ok(NORMAL),
      ...o,
    },
    sent: {
      board: [],
      create: [],
      status: [],
      result: [],
      progress: [],
      review: [],
      shares: [],
      clone: [],
      service: [],
    },
    hold: (key) => {
      let open = () => {};
      gates.set(key, new Promise<void>((r) => (open = r)));
      return () => open();
    },
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\//, async (route, req) => {
    const path = new URL(req.url()).pathname;
    const hit = PATHS.find(([method, re]) => method === req.method() && re.test(path));
    if (!hit) return route.fallback();
    const key = hit[2];
    m.sent[key].push(req.method() === "GET" ? null : req.postDataJSON());
    await gates.get(key);
    return send(route, m.reply[key]());
  });
  return m;
}
export const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
export const LEFT = 'nav[aria-label="メニュー"]';
export { openAt };
