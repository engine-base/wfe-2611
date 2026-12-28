// 運営：開示資料（/ops/disclosure・K-2026）の試験の道具と答えの見本（K-2026 が持ち込む・ブラウザの試験と画面の外の試験の両方が読む）。
//   ops-mock.ts（K-965：運営のログインと外枠）の後ろに、開示資料の口 5 本と本人確認の取り直しの口の差し替えを足す（後に足した route が先に効く）。
//   答えの形は 11_tickets/K-2026.md の「口」の表（OpsDisclosure 5 欄）。字・数は下絵（apps/web/features/V2/ops-disclosure/sample.ts）と同じになる値。
//   今は 2026-12-27 12:00（日本時間）に止める。固定の待ちは使わない
import type { Page, Request, Route } from "@playwright/test";
import { uid } from "./ops-answers";

export const DISC_NOW = new Date("2026-12-27T03:00:00Z");
export const DISC_PATH = "/ops/disclosure";
export const TODAY = "2026-12-27";
/** 今日＋30 日（足す小窓の日の欄の min） */
export const MIN_EFFECTIVE = "2027-01-26";

export const V8 = uid(20268);
export const V7 = uid(20267);
export const V6 = uid(20266);
export const V9 = uid(20269);

export interface VersionA {
  id: string;
  version: number;
  state: "draft" | "live" | "old";
  summary: string;
  generated_at: string;
  released_at: string | null;
  noticed_at: string | null;
  released_by_name: string | null;
  reverted_from: number | null;
}
export interface SubA {
  id: string;
  name: string;
  purpose: string;
  region: string;
  data_kinds: string[];
  effective_from: string;
  announced_at: string | null;
}
export interface DisclosureA {
  versions: VersionA[];
  draft: { id: string; version: number; summary: string; body: string; rev: number } | null;
  can_edit: boolean;
  subprocessors: SubA[];
  today: string;
}

const DRAFT_ROW: VersionA = {
  id: V8,
  version: 8,
  state: "draft",
  summary: "できる操作に決済 2 件を追加",
  generated_at: "2026-12-26T02:40:00Z",
  released_at: null,
  noticed_at: null,
  released_by_name: null,
  reverted_from: null,
};
const LIVE_ROW: VersionA = {
  id: V7,
  version: 7,
  state: "live",
  summary: "サブプロセッサに Stripe を追加",
  generated_at: "2026-12-16T01:00:00Z",
  released_at: "2026-12-16T02:00:00Z",
  noticed_at: "2026-12-16T02:00:00Z",
  released_by_name: "高本 聖斗",
  reverted_from: null,
};
const OLD_ROW: VersionA = {
  id: V6,
  version: 6,
  state: "old",
  summary: "覚えた操作の再生を追加",
  generated_at: "2026-12-10T01:00:00Z",
  released_at: "2026-12-10T02:00:00Z",
  noticed_at: "2026-12-10T02:00:00Z",
  released_by_name: "高本 聖斗",
  reverted_from: null,
};
const s = (
  n: number,
  name: string,
  purpose: string,
  region: string,
  data: string,
  effective_from: string,
  announced_at: string | null = null,
): SubA => ({ id: uid(202600 + n), name, purpose, region, data_kinds: [data], effective_from, announced_at });
/** 下絵と同じ 6 社（有効になる日の古い順・同じ日は名前の順） */
export const SUBS_A: SubA[] = [
  s(1, "Railway", "サーバーでの実行", "東京", "実行中の一時データ", "2026-07-01"),
  s(2, "Resend", "メールの送出", "米国", "メールアドレス・件名", "2026-07-01"),
  s(3, "Supabase", "DB・認証・ストレージ", "東京", "会社モデル・台帳・証跡（暗号化）", "2026-07-01"),
  s(4, "Vercel", "画面の配信", "東京", "画面の静的ファイル", "2026-07-01"),
  s(5, "Anthropic／OpenAI／Google", "運営のキーで動かす AI", "米国", "会話の断片（名前や番号は送らない）", "2027-01-15", "2026-12-16T02:00:00Z"),
  s(6, "Stripe", "カード決済", "米国", "請求先・カードの参照（番号は Stripe）", "2027-01-15", "2026-12-16T02:00:00Z"),
];

export const DRAFT_BODY = "第 8 版の文\nできる操作：決済を始める・決済を取り消す を足した";
/** 下書きの第 8 版が在り、出せる（公開中は第 7 版） */
export const DISC_A: DisclosureA = {
  versions: [DRAFT_ROW, LIVE_ROW, OLD_ROW],
  draft: { id: V8, version: 8, summary: DRAFT_ROW.summary, body: DRAFT_BODY, rev: 2 },
  can_edit: true,
  subprocessors: SUBS_A,
  today: TODAY,
};
/** 下書きが無い（出せない） */
export const DISC_NO_DRAFT: DisclosureA = { ...DISC_A, versions: [LIVE_ROW, OLD_ROW], draft: null };
/** まだ何も無い */
export const DISC_EMPTY: DisclosureA = { versions: [], draft: null, can_edit: true, subprocessors: [], today: TODAY };
/** 読むだけの運営の人 */
export const DISC_READONLY: DisclosureA = { ...DISC_A, can_edit: false };
/** 第 8 版を出した後 */
export const DISC_PUBLISHED: DisclosureA = {
  ...DISC_A,
  versions: [
    { ...DRAFT_ROW, state: "live", released_at: DISC_NOW.toISOString(), noticed_at: DISC_NOW.toISOString(), released_by_name: "高本 聖斗" },
    { ...LIVE_ROW, state: "old" },
    OLD_ROW,
  ],
  draft: null,
};
/** 下書きが無い時に第 6 版へ戻した後（第 8 版が公開中） */
export const DISC_REVERTED: DisclosureA = {
  ...DISC_NO_DRAFT,
  versions: [
    {
      id: V9,
      version: 8,
      state: "live",
      summary: "第 6 版の中身に戻した",
      generated_at: DISC_NOW.toISOString(),
      released_at: DISC_NOW.toISOString(),
      noticed_at: DISC_NOW.toISOString(),
      released_by_name: "高本 聖斗",
      reverted_from: 6,
    },
    { ...LIVE_ROW, state: "old" },
    OLD_ROW,
  ],
};
export const NEW_DRAFT = { summary: "保持期間の書き方を直した", body: "第 8 版の文（新しく入れた下書き）" };
/** 下書きが無い所に下書きを入れた後 */
export const DISC_DRAFT_SAVED: DisclosureA = {
  ...DISC_NO_DRAFT,
  versions: [{ ...DRAFT_ROW, summary: NEW_DRAFT.summary, generated_at: DISC_NOW.toISOString() }, LIVE_ROW, OLD_ROW],
  draft: { id: V8, version: 8, ...NEW_DRAFT, rev: 1 },
};
export const NEW_SUB = {
  name: "Cloudflare",
  purpose: "画面の配信の守り",
  region: "米国",
  data_kinds: ["接続元の IP アドレス"],
  effective_from: "2027-02-01",
};
/** サブプロセッサを足した後 */
export const DISC_SUB_ADDED: DisclosureA = {
  ...DISC_A,
  subprocessors: [...SUBS_A, { id: uid(202607), ...NEW_SUB, announced_at: DISC_NOW.toISOString() }],
};

export const STEP_UP = { error: "step_up_required", code: "STEP_UP_REQUIRED" };
export const FORBIDDEN_A = { error: "forbidden", code: "FORBIDDEN" };
export const DOWN = { error: "unavailable", code: "E-PAGE-003" };
export const conflict = (code: string, detail?: Record<string, unknown>) => ({
  error: "conflict",
  code,
  ...(detail ? { detail } : {}),
});

export type Reply = { status: number; body: unknown } | "abort";
export type DiscKey = "read" | "draft" | "publish" | "revert" | "sub";
export interface DiscMock {
  calls: string[];
  bodies: Partial<Record<DiscKey, unknown[]>>;
  /** 答え（Promise を返すと、その間は答えを止める＝読み込み中・送っている間） */
  on: Record<DiscKey, (req: Request) => Reply | Promise<Reply>>;
}
const ROUTES: readonly [DiscKey, string, RegExp][] = [
  ["read", "GET", /^\/api\/v1\/ops\/disclosure$/],
  ["draft", "PUT", /^\/api\/v1\/ops\/disclosure\/draft$/],
  ["publish", "POST", /^\/api\/v1\/ops\/disclosure\/versions\/[0-9a-f-]{36}\/publish$/],
  ["revert", "POST", /^\/api\/v1\/ops\/disclosure\/versions\/[0-9a-f-]{36}\/revert$/],
  ["sub", "POST", /^\/api\/v1\/ops\/disclosure\/subprocessors$/],
];

/** mockOps（ops-mock.ts）を呼んだ後に呼ぶ。本人確認の取り直しの口もここで差し替える（ops-plan-mcp-mock.ts と同じ形） */
export async function mockDisclosure(page: Page): Promise<DiscMock> {
  const m: DiscMock = {
    calls: [],
    bodies: {},
    on: {
      read: () => ({ status: 200, body: { data: DISC_A } }),
      draft: () => ({ status: 200, body: { data: DISC_DRAFT_SAVED } }),
      publish: () => ({ status: 200, body: { data: DISC_PUBLISHED } }),
      revert: () => ({ status: 200, body: { data: DISC_REVERTED } }),
      sub: () => ({ status: 200, body: { data: DISC_SUB_ADDED } }),
    },
  };
  await page.route(/\/api\/v1\/(me\/security|auth\/step-up)$/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    m.calls.push(`${req.method()} ${p}`);
    const mine = p.endsWith("/me/security");
    await route.fulfill({
      status: mine ? 403 : 201,
      contentType: "application/json",
      body: JSON.stringify(mine ? FORBIDDEN_A : { data: { step_up_at: new Date().toISOString() } }),
    });
  });
  await page.route(/\/api\/v1\/ops\/disclosure/, async (route: Route, req: Request) => {
    const u = new URL(req.url());
    const hit = ROUTES.find(([, method, rx]) => method === req.method() && rx.test(u.pathname));
    if (!hit) return route.fallback();
    const [key] = hit;
    m.calls.push(`${req.method()} ${u.pathname}${u.search}`);
    if (req.method() !== "GET") (m.bodies[key] ??= []).push(req.postDataJSON() as unknown);
    const r = await m.on[key](req);
    if (r === "abort") return route.abort("failed");
    await route.fulfill({
      status: r.status,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}

/** 呼ばれた回数（「METHOD 道の頭」で数える） */
export const countDisc = (m: DiscMock, prefix: string): number => m.calls.filter((c) => c.startsWith(prefix)).length;
/** 答えを止める（返さない）。読み込み中・送っている間の形を見るため */
export const hold = (): Promise<Reply> => new Promise<Reply>(() => undefined);
