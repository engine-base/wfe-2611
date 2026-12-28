// チケットのくり返しの頁 /tickets/<id>/repeat（K-2022）の画面の試験の道具。口は網の手前で差し替える：
//   GET  /api/v1/tickets/:id/repeat        → { data: TicketRepeat }（鍵 25。頁 /repeat と、断られた後の読み直しだけが呼ぶ）
//   GET  /api/v1/tickets/:id               → 本体の詳細の答えに repeat（TicketRepeat か null）が載る（mockRepeat が mockNotion の答えに足す）
//   PUT  /api/v1/tickets/:id/repeat        ← TicketRepeatInput → 200 { data: TicketRepeat }
//   POST /api/v1/tickets/:id/repeat/pause  ← { paused, version } → 200 { data: TicketRepeat }
//   PUT  /api/v1/tickets/:id/skill         ← { skill_id } → 200 { data: TicketRepeat }
//   GET  /api/v1/ticket-repeats            → { data: TicketRepeatRow[], meta: { count, limit } }（一覧の印）
//   GET  /api/v1/me/skills                 → { data: SkillItem[] }（K-2021 の口。ここで使うのは id・name・workspace_off）
//   頁の試験は mockRepeat（本体の詳細の差し替え mockNotion ＋ 上の口）。本体の詳細・一覧・作る小窓の試験は、それぞれの差し替え
//   （mockNotion・mockMine・mockCreate）の後に routeRepeat を足す（後から足した道すじが先に当たる）。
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
  result: string | null;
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
  skill: null,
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
export const RESULT = "新着 3 件を台帳に入れた";
export const REPORT = "新着 3 件を台帳に入れた\n重なりは 0 件。出どころは全部 発注ナビ と入れた。";
/** 元のチケット（動いた回のチケットの origin が指す先） */
export const ORIGIN = "0193c5a0-0000-7000-8000-00000000c128";
export const originOf = (o: Json = {}): Json => ({
  ticket_id: ORIGIN,
  number: "EG-128",
  title: "発注ナビの新着を台帳に入れる",
  slot_at: "2026-12-26T21:00:00.000Z",
  result: RESULT,
  report: REPORT,
  ...o,
});
/** 自分が使えるスキル（K-2021 の listMySkills の行のうち、ここで使う鍵）。2 つ目は管理者が全員に使わせない設定にした物 */
export const SKILL_A = "5c000000-0000-4000-8000-000000000001";
export const SKILL_OFF = "5c000000-0000-4000-8000-000000000002";
export const SKILL_B = "5c000000-0000-4000-8000-000000000003";
export const SKILLS: Json[] = [
  { id: SKILL_A, name: "発注ナビを読む", workspace_off: false },
  { id: SKILL_OFF, name: "請求書を作る", workspace_off: true },
  { id: SKILL_B, name: "議事録をまとめる", workspace_off: false },
];
/** 一覧の印の 1 行（TicketRepeatRow・毎日 06:00） */
export const markRow = (ticketId: string, o: Json = {}): Json => ({
  ticket_id: ticketId,
  number: "EG-1",
  title: "くり返すチケット",
  paused: false,
  unit: "daily",
  weekdays: [1],
  month_day: "1",
  interval_n: 3,
  interval_unit: "day",
  time: "06:00",
  next_kind: "at",
  next_run_at: "2026-12-27T21:00:00.000Z",
  ...o,
});
export const twoRuns = (): RunApi[] => [
  {
    id: "5a000000-0000-4000-8000-000000000002",
    slot_at: "2026-12-26T21:00:00.000Z",
    state: "started",
    reason: null,
    run_ticket: { id: RUN_TICKET, number: "EG-149", stage_key: "done", stage_name: "完了" },
    result: RESULT,
    created_at: "2026-12-26T21:00:04.000Z",
  },
  {
    id: "5a000000-0000-4000-8000-000000000001",
    slot_at: "2026-12-25T21:00:00.000Z",
    state: "not_started",
    reason: "NO_PC",
    run_ticket: {
      id: "0193c5a0-0000-7000-8000-00000000c146",
      number: "EG-146",
      stage_key: "todo",
      stage_name: "未着手",
    },
    result: null,
    created_at: "2026-12-25T21:00:03.000Z",
  },
];

export interface RepeatMock {
  /** 今の答え（書く口が通るたびに替わる） */
  rep: Json;
  /** GET /tickets/:id/repeat が来た数 */
  reads: number;
  /** 本体の詳細の答えに repeat を載せた数（詳細の読む口が来た数） */
  carried: number;
  /** 届いた PUT・POST pause の体（届いた順） */
  puts: Json[];
  pauses: Json[];
  /** 届いた PUT skill の体（届いた順） */
  skillPuts: Json[];
  /** 書く口が届いた順（"<口> <チケットの id>"。口は repeat・pause・skill） */
  calls: string[];
  /** listMySkills の答えの行と、その差し替え（無ければ 200 と skills）。読んだ数 */
  skills: Json[];
  skillsReply: (() => Reply) | null;
  skillReads: number;
  /** listTicketRepeats の答えの行と、その差し替え（無ければ 200 と rows）。読んだ数 */
  rows: Json[];
  rowsReply: (() => Reply) | null;
  rowReads: number;
  /** GET の答えの差し替え（無ければ 200 と rep）。200 でない間は、本体の詳細の repeat は null（口の決まりと同じ） */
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

/** 頁の試験の差し替え：本体の詳細の口（mockNotion）と、くり返しの口。start は最初の答え */
export async function mockRepeat(page: Page, start: Json = blank()): Promise<RepeatMock> {
  const n = await mockNotion(page);
  const m = await routeRepeat(page, start);
  // 詳細の答えは読まれるたびに n.t の欄を広げて作る。repeat はその時の答え（m.rep）を載せる
  Object.defineProperty(n.t, "repeat", {
    enumerable: true,
    get: (): Json | null => {
      m.carried += 1;
      return m.readReply && m.readReply().status !== 200 ? null : m.rep;
    },
  });
  return m;
}

/** くり返しの口だけを差し替える（外枠とチケットの口は、先に置いた差し替えに任せる）。チケットの id は何でも受ける */
export async function routeRepeat(page: Page, start: Json = blank()): Promise<RepeatMock> {
  let gate: Promise<void> | null = null;
  const m: RepeatMock = {
    rep: start,
    reads: 0,
    carried: 0,
    puts: [],
    pauses: [],
    skillPuts: [],
    calls: [],
    skills: SKILLS,
    skillsReply: null,
    skillReads: 0,
    rows: [],
    rowsReply: null,
    rowReads: 0,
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
  const idOf = (url: string): string => new URL(url).pathname.split("/")[4] ?? "";
  await page.route(/\/api\/v1\/ticket-repeats(\?|$)/, (route) => {
    m.rowReads += 1;
    return send(
      route,
      m.rowsReply ? m.rowsReply() : { status: 200, body: { data: m.rows, meta: { count: m.rows.length, limit: 200 } } },
    );
  });
  await page.route(/\/api\/v1\/me\/skills(\?|$)/, (route) => {
    m.skillReads += 1;
    return send(route, m.skillsReply ? m.skillsReply() : { status: 200, body: { data: m.skills } });
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/skill$/, async (route, req) => {
    const body = (req.postDataJSON() ?? {}) as Json;
    m.skillPuts.push(body);
    m.calls.push(`skill ${idOf(req.url())}`);
    if (gate) await gate;
    if (m.writeReply) return send(route, m.writeReply(body));
    const hit = m.skills.find((x) => x["id"] === body["skill_id"]);
    m.rep = { ...m.rep, skill: hit ? { id: hit["id"], name: hit["name"] } : null };
    return send(route, { status: 200, body: { data: m.rep } });
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/repeat$/, async (route, req) => {
    if (req.method() === "GET") {
      m.reads += 1;
      return send(route, m.readReply ? m.readReply() : { status: 200, body: { data: m.rep } });
    }
    const body = (req.postDataJSON() ?? {}) as Json;
    m.puts.push(body);
    m.calls.push(`repeat ${idOf(req.url())}`);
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
  await page.route(/\/api\/v1\/tickets\/[^/]+\/repeat\/pause$/, async (route, req) => {
    const body = (req.postDataJSON() ?? {}) as Json;
    m.pauses.push(body);
    m.calls.push(`pause ${idOf(req.url())}`);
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
export const resultBox = (page: Page): Locator => page.getByRole("region", { name: "この回の結果", exact: true });
/** 行「使うスキル」の選ぶ欄 */
export const skillPick = (page: Page): Locator => rowOf(page, "skill").getByRole("combobox");
export const toast = (page: Page, text: string): Locator =>
  page.getByRole("region", { name: "知らせ" }).getByText(text);
export const stopDialog = (page: Page): Locator => page.getByRole("alertdialog", { name: "くり返しをやめますか" });
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
