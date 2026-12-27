// チケットのくり返しの頁 /tickets/<id>/repeat（K-2022）の画面の試験の道具。口は網の手前で差し替える：
//   GET  /api/v1/tickets/:id/repeat        → { data: TicketRepeat }（鍵 24）
//   PUT  /api/v1/tickets/:id/repeat        ← TicketRepeatInput → 200 { data: TicketRepeat }
//   POST /api/v1/tickets/:id/repeat/pause  ← { paused, version } → 200 { data: TicketRepeat }
//   口の振る舞いそのもの（版・権限・回を作る）は口の試験（apps/api/test/features/F4/ticket-repeat*.test.ts）が持つ。
//   ここの差し替えは「画面が口の答えをどう出し、何を送るか」を見るための最小の作り：送った欄を持っている答えに重ねて version を 1 上げる。
//   外枠（shell・me）とチケットの詳細の口は、本物の詳細の頁の道具 notion-detail-mock.ts の mockNotion に任せる（同じチケット TID）。
//   「今」は答えの now_ymd・now_time（2026-12-27 日曜 10:00）で、画面は時計を読まない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { NUMBER, TID, TITLE, mockNotion } from "./notion-detail-mock";

export { NUMBER, TID, TITLE };
export const HERE = `/tickets/${TID}/repeat`;
export type Json = Record<string, unknown>;
export interface Reply {
  status: number;
  body: unknown;
}
export interface RunApi {
  id: string;
  slot_at: string;
  state: "started" | "not_started";
  reason: string | null;
  run_ticket: { id: string; number: string; stage_key: string; stage_name: string } | null;
  created_at: string;
}

/** 決めた事が無いチケットの答え（くり返さない・毎日 09:00・明日から） */
export const blank = (o: Json = {}): Json => ({
  ticket_id: TID,
  number: NUMBER,
  title: TITLE,
  on: false,
  paused: false,
  unit: "daily",
  weekdays: [1],
  month_day: "1",
  interval_n: 3,
  interval_unit: "day",
  time: "09:00",
  from_on: "2026-12-28",
  until_on: null,
  holiday: "run",
  next_kind: "off",
  next_run_at: null,
  runner_name: null,
  version: 0,
  can_edit: true,
  origin: null,
  runs: [],
  rest_days: [],
  now_ymd: "2026-12-27",
  now_time: "10:00",
  ...o,
});
/** くり返している答え（毎週 月 9:00・12/1 から・動かす人は高本・version 3） */
export const weekly = (o: Json = {}): Json =>
  blank({
    on: true,
    unit: "weekly",
    from_on: "2026-12-01",
    next_kind: "at",
    next_run_at: "2026-12-28T00:00:00.000Z",
    runner_name: "高本",
    version: 3,
    ...o,
  });
export const RUN_TICKET = "0193c5a0-0000-7000-8000-00000000c149";
export const twoRuns = (): RunApi[] => [
  {
    id: "5a000000-0000-4000-8000-000000000002",
    slot_at: "2026-12-26T21:00:00.000Z",
    state: "started",
    reason: null,
    run_ticket: { id: RUN_TICKET, number: "EG-149", stage_key: "done", stage_name: "完了" },
    created_at: "2026-12-26T21:00:04.000Z",
  },
  {
    id: "5a000000-0000-4000-8000-000000000001",
    slot_at: "2026-12-25T21:00:00.000Z",
    state: "not_started",
    reason: "NO_PC",
    run_ticket: { id: "0193c5a0-0000-7000-8000-00000000c146", number: "EG-146", stage_key: "todo", stage_name: "未着手" },
    created_at: "2026-12-25T21:00:03.000Z",
  },
];

export interface RepeatMock {
  /** 今の答え（書く口が通るたびに替わる） */
  rep: Json;
  /** GET が来た数 */
  reads: number;
  /** 届いた PUT・POST pause の体（届いた順） */
  puts: Json[];
  pauses: Json[];
  /** GET の答えの差し替え（無ければ 200 と rep） */
  readReply: (() => Reply) | null;
  /** 書く口の答えの差し替え（無ければ通す） */
  writeReply: ((body: Json) => Reply) | null;
  /** 次の書く口の答えを止める（返した関数で答える） */
  hold: () => () => void;
}

const fail = (status: number, code: string, message = code): Reply => ({
  status,
  body: {
    error: status === 409 ? "conflict" : status === 404 ? "not_found" : status === 403 ? "forbidden" : "server_error",
    code,
    message,
  },
});
export const conflict = (code: string, message: string): Reply => fail(409, code, message);
export const down = (): Reply => fail(503, "E-PAGE-003");
export const denied = (): Reply => fail(403, "FORBIDDEN");
export const missing = (): Reply => fail(404, "E-PAGE-001");

/** 口を差し替える。start は最初の答え */
export async function mockRepeat(page: Page, start: Json = blank()): Promise<RepeatMock> {
  await mockNotion(page);
  let gate: Promise<void> | null = null;
  const m: RepeatMock = {
    rep: start,
    reads: 0,
    puts: [],
    pauses: [],
    readReply: null,
    writeReply: null,
    hold: () => {
      let open = (): void => undefined;
      gate = new Promise<void>((done) => (open = done));
      return () => {
        gate = null;
        open();
      };
    },
  };
  const send = (route: Route, r: Reply) =>
    route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  const bump = (patch: Json): Reply => {
    m.rep = { ...m.rep, ...patch, version: Number(m.rep["version"]) + 1 };
    return { status: 200, body: { data: m.rep } };
  };
  await page.route(new RegExp(`/api/v1/tickets/${TID}/repeat$`), async (route, req) => {
    if (req.method() === "GET") {
      m.reads += 1;
      return send(route, m.readReply ? m.readReply() : { status: 200, body: { data: m.rep } });
    }
    const body = (req.postDataJSON() ?? {}) as Json;
    m.puts.push(body);
    if (gate) await gate;
    if (m.writeReply) return send(route, m.writeReply(body));
    const { version: _sent, ...fields } = body;
    return send(
      route,
      bump(
        body["on"] === false
          ? { on: false, paused: false, next_kind: "off", next_run_at: null }
          : { ...fields, paused: false, next_kind: "at", next_run_at: "2026-12-28T00:00:00.000Z", runner_name: "高本" },
      ),
    );
  });
  await page.route(new RegExp(`/api/v1/tickets/${TID}/repeat/pause$`), async (route, req) => {
    const body = (req.postDataJSON() ?? {}) as Json;
    m.pauses.push(body);
    if (gate) await gate;
    if (m.writeReply) return send(route, m.writeReply(body));
    const paused = body["paused"] === true;
    return send(
      route,
      bump({
        paused,
        next_kind: paused ? "paused" : "at",
        next_run_at: paused ? null : "2026-12-28T00:00:00.000Z",
      }),
    );
  });
  return m;
}

/** 頁を開く（h1 の題名が見えるまで） */
export async function openRepeat(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  const res = await page.goto(HERE);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
}

// ---------------------------------------------------------------- 当て所
/** 属性の並びの行（PropRow の propKey：repeat・repeat-unit・repeat-weekdays・repeat-time・repeat-next・repeat-acts・repeat-origin） */
export const rowOf = (page: Page, key: string): Locator => page.locator(`.k-prop-row[data-prop="${key}"]`);
export const toggle = (page: Page): Locator => page.getByRole("switch", { name: /^このチケットをくり返す/ });
export const pick = (page: Page, name: string): Locator => page.getByRole("combobox", { name, exact: true });
export const timeBox = (page: Page): Locator => page.getByRole("textbox", { name: "動く時刻", exact: true });
export const btn = (page: Page, name: string): Locator => page.getByRole("button", { name, exact: true });
export const nextLine = (page: Page): Locator => rowOf(page, "repeat-next");
export const runsBox = (page: Page): Locator => page.getByRole("region", { name: "これまで動いた回", exact: true });
export const toast = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text);
export const stopDialog = (page: Page): Locator => page.getByRole("alertdialog", { name: "くり返しをやめますか" });
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
