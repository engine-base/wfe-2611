// 会話（スレッド）の頁 /ai/thread の試験の道具（K-2015 が持つ）。
//   部屋の頭・外枠は room-mock.ts（K-755）・会話の口は talk-mock.ts（K-762）の mockTalk をそのまま使う（読むだけ・替えない）。
//   その上に、次の口だけを網の手前で重ねる（後から足した route が先に当たる）：
//     GET  /api/v1/tickets/:id                         … getTicket（番号と題だけ読む）{ data: { ticket: { id, number, title } } }
//     POST /api/v1/tickets/:id/agent-session/messages  … sendTicketAgentMessage ← { text } → 201 { data: { id, conversation_id, job_id } }
//     GET  /api/v1/shell                               … getShell（いつも数える。答えを差し替えるのは稼働状況の「分身の実行」runs を渡した時だけ）
//   固定の待ちは使わない（答えは hold() で止めて見る）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page } from "@playwright/test";
import { cloneMe, ok, type PcState, type Reply } from "./room-mock";
import { shellData } from "./shell-answer";
import { C1, JOB, ROWS, at, mockTalk, msgOf, view, type TalkMock } from "./talk-mock";

/** チケットから始まった会話（talk_kind ticket）と、そのチケット */
export const TCONV = "0193c5a0-0000-7000-8000-0000000c0152";
export const TICKET_T = "0193c5a0-0000-7000-8000-00000000c152";
/** 作る画面の会話（talk_kind draft） */
export const DCONV = "0193c5a0-0000-7000-8000-0000000c0160";
/** もう無い会話 */
export const GONE = "0193c5a0-0000-7000-8000-0000000c0999";

export const T_NUMBER = "EG-152";
export const T_TITLE = "あおば商店 請求書の作成";
/** 会話の題（チケットが読めない時に行の題になる） */
export const CONV_TITLE = "請求書の下書き";
export const ROW_TITLE = `${T_NUMBER} ${T_TITLE}`;
export const ROW_SUB = "スレッド ・ 今日 09:42";
export const START = `チケット ${T_NUMBER}「${T_TITLE}」から始まったスレッド`;
export const START_BARE = "チケットから始まったスレッド";

/** 下絵 default（EG-152）の吹き出し 5 つ */
export const THREAD_MSGS = () => [
  msgOf({
    who: "ai",
    at: at(0, "09:31"),
    text: "あおば商店の請求書を下書きしました。金額は 税抜 1,660,000 円、期日は 請求日から 30 日 です。確かめてください。",
  }),
  msgOf({ who: "me", at: at(0, "09:33"), text: "契約は 税込 1,826,000 円。税込の表示に直して。" }),
  msgOf({
    who: "ai",
    at: at(0, "09:35"),
    text: "直しました。税込 1,826,000 円（内 消費税 166,000 円）。内訳の行も足しました。",
  }),
  msgOf({ who: "me", at: at(0, "09:36"), text: "期日は 月末締め翌月末払い。1/31 にして。" }),
  msgOf({ who: "ai", at: at(0, "09:38"), text: "期日を 2027-01-31 にしました。承認待ちに上げます。" }),
];
/** 口が返した時だけ出る知らせの行（who note） */
export const NOTE_WAIT = "承認待ちへ ・ 09:42";
export const NOTE_LEARN = "高本のAI が覚えました：あおば商店は「税込を先に書く」「月末締め翌月末払い」";

/** チケットの会話の答え（getConversation） */
export const threadView = (o: Record<string, unknown> = {}, conv: Record<string, unknown> = {}) =>
  view(
    { messages: THREAD_MSGS(), ...o },
    { id: TCONV, title: CONV_TITLE, talk_kind: "ticket", ticket_id: TICKET_T, updated_at: at(0, "09:42"), ...conv },
  );
/** 作る画面の会話の答え */
export const draftView = () =>
  view({}, { id: DCONV, title: "新しいチケットの相談", talk_kind: "draft", ticket_id: null });

export type RunsState = "normal" | "degraded" | "down";
/** 稼働状況（getShell の service_status）。runs＝分身の実行 */
export const statusOf = (runs: RunsState) => ({
  components: [
    { key: "web", label: "画面", state: "normal" },
    { key: "runs", label: "分身の実行", state: runs },
    { key: "pc", label: "PC とのつながり", state: "normal" },
  ],
  bands: [],
  maintenance_now: null,
});

export interface ThreadMock {
  talk: TalkMock;
  /** getTicket を読んだ数 */
  tickets: number;
  /** チケットの言う口の体（飛んだ順） */
  ticketSays: Record<string, unknown>[];
  /** 一覧の口の問い合わせ（飛んだ順） */
  listQueries: Record<string, string>[];
  /** 外枠の口（getShell）を読んだ数 */
  shells: number;
  on: {
    ticket: () => Reply;
    ticketSay: (body: Record<string, unknown>) => Reply;
  };
  /** チケットの言う口の答えを止めておく。返した関数を呼ぶと答える */
  hold: () => () => void;
}

export interface ThreadOptions {
  pc?: PcState;
  rows?: Record<string, unknown>[];
  /** 稼働状況の runs（渡さなければ外枠の答えは room-mock のまま） */
  runs?: RunsState;
  /** getMyClone の name（メンバーの見え方） */
  name?: string;
  fullName?: string;
}

const json = (r: Reply) => ({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });

/** 会話の口（talk-mock）の上に、チケットの口と稼働状況を重ねる。会話の答えは id で出し分ける（TCONV＝スレッド・DCONV＝作る画面・GONE＝404） */
export async function mockThread(page: Page, o: ThreadOptions = {}): Promise<ThreadMock> {
  const talk = await mockTalk(page, { ...(o.pc ? { pc: o.pc } : {}), ...(o.rows ? { rows: o.rows } : {}) });
  const rows = o.rows ?? ROWS();
  let gate: Promise<void> = Promise.resolve();
  const m: ThreadMock = {
    talk,
    tickets: 0,
    ticketSays: [],
    listQueries: [],
    shells: 0,
    on: {
      ticket: () => ok({ ticket: { id: TICKET_T, number: T_NUMBER, title: T_TITLE } }),
      ticketSay: () => ({
        status: 201,
        body: { data: { id: "0193c5a0-0000-7000-8000-0000000d0152", conversation_id: TCONV, job_id: JOB } },
      }),
    },
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  talk.on.view = (id) => {
    if (id === TCONV) return { status: 200, body: { data: threadView() } };
    if (id === DCONV) return { status: 200, body: { data: draftView() } };
    if (id === GONE) return { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
    return {
      status: 200,
      body: { data: view({}, { id, title: rows.find((r) => r["id"] === id)?.["title"] ?? "新しい会話" }) },
    };
  };
  if (o.name)
    talk.room.on.me = () =>
      ok({ ...cloneMe(o.pc ?? "live"), name: o.name, full_name: o.fullName ?? `${o.name} 花子` });
  // 一覧の口の問い合わせを覚える（答えは talk-mock のまま）
  await page.route(/\/api\/v1\/conversations(\?.*)?$/, async (route, req) => {
    if (req.method() === "GET")
      m.listQueries.push(Object.fromEntries(new URL(req.url()).searchParams.entries()));
    await route.fallback();
  });
  await page.route(new RegExp(`/api/v1/tickets/${TICKET_T}$`), async (route, req) => {
    if (req.method() !== "GET") return route.fallback();
    m.tickets++;
    await route.fulfill(json(m.on.ticket()));
  });
  await page.route(new RegExp(`/api/v1/tickets/${TICKET_T}/agent-session/messages$`), async (route, req) => {
    if (req.method() !== "POST") return route.fallback();
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
    m.ticketSays.push(body);
    await gate;
    await route.fulfill(json(m.on.ticketSay(body)));
  });
  // 外枠の口は数えてから、runs を渡した時だけ稼働状況を差し替える（渡さなければ room-mock の答えのまま）
  const runs = o.runs;
  await page.route(/\/api\/v1\/shell$/, async (route, req) => {
    if (req.method() !== "GET") return route.fallback();
    m.shells++;
    if (!runs) return route.fallback();
    await route.fulfill(
      json({ status: 200, body: { data: { ...shellData(), service_status: statusOf(runs) }, meta: {} } }),
    );
  });
  return m;
}

/** /ai/thread を開き、頭の見出しが出て読み込みが終わるまで待つ */
export async function openThread(page: Page, path = "/ai/thread", width = 1440, name = "高本のAI"): Promise<void> {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  await expect(page.locator('#k-main [aria-busy="true"]')).toHaveCount(0);
}

export const threadPath = (id: string = TCONV): string => `/ai/thread?c=${id}`;
export const composerOf = (p: Page, name = "高本のAI") =>
  p.getByRole("textbox", { name: `${name} に話す`, exact: true });
export const sys = (p: Page) => p.getByRole("list", { name: "会話", exact: true }).locator(".k-room-sys");
export const rowsOf = (p: Page) =>
  p.getByRole("navigation", { name: "会話の一覧", exact: true }).locator(".k-room-conv");
export { C1 };
