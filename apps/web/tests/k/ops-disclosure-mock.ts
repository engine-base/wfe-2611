// 運営：開示資料（/ops/disclosure・K-2026）の試験の道具と答えの見本（K-2026 が持ち込む・ブラウザの試験と画面の外の試験の両方が読む）。
//   ops-mock.ts（K-965：運営のログインと外枠）の後ろに、開示資料の口 4 本の差し替えを足す（後に足した route が先に効く）。
//   答えの形は 11_tickets/K-2026.md の「口」の表（OpsDisclosure 6 欄）。字・数は下絵（apps/web/features/V2/ops-disclosure/sample.ts）と同じになる値。
//   下書きの行は DB に無い行（設計から作り直した中身が公開中と違う時に、読む口が先頭に足す・id は null）。
//   今は 2026-12-27 12:00（日本時間）に止める。固定の待ちは使わない
import type { Page, Request, Route } from "@playwright/test";
import { uid } from "./ops-answers";

export const DISC_NOW = new Date("2026-12-27T03:00:00Z");
export const DISC_PATH = "/ops/disclosure";
export const TODAY = "2026-12-27";
/** 運営が決めた「何日前に知らせるか」（見本の値） */
export const NOTICE_DAYS = 30;
/** 今日＋NOTICE_DAYS（足す小窓の日の欄の min） */
export const MIN_EFFECTIVE = "2027-01-26";
/** 今日＋10 日（notice_days を 10 にした時の min） */
export const MIN_EFFECTIVE_10 = "2027-01-06";

export const V7 = uid(20267);
export const V6 = uid(20266);
export const V9 = uid(20269);
export const HASH_8 = "8".repeat(64);
export const HASH_7 = "7".repeat(64);
export const HASH_6 = "6".repeat(64);
export const HASH_1 = "1".repeat(64);

export interface VersionA {
  id: string | null;
  version: number;
  state: "draft" | "live" | "old";
  summary: string;
  content_hash: string;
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
  has_diff: boolean;
  can_edit: boolean;
  subprocessors: SubA[];
  notice_days: number;
  today: string;
}

export const DRAFT_ROW: VersionA = {
  id: null,
  version: 8,
  state: "draft",
  summary: "できる操作に 2 件を追加",
  content_hash: HASH_8,
  generated_at: "2026-12-26T02:40:00Z",
  released_at: null,
  noticed_at: null,
  released_by_name: null,
  reverted_from: null,
};
export const LIVE_ROW: VersionA = {
  id: V7,
  version: 7,
  state: "live",
  summary: "サブプロセッサに Stripe を追加",
  content_hash: HASH_7,
  generated_at: "2026-12-16T01:00:00Z",
  released_at: "2026-12-16T02:00:00Z",
  noticed_at: "2026-12-16T02:00:00Z",
  released_by_name: "高本 聖斗",
  reverted_from: null,
};
export const OLD_ROW: VersionA = {
  id: V6,
  version: 6,
  state: "old",
  summary: "覚えた操作の再生を追加",
  content_hash: HASH_6,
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
  announced_at: string,
): SubA => ({ id: uid(202600 + n), name, purpose, region, data_kinds: [data], effective_from, announced_at });
const FIRST = "2026-07-01T00:00:00Z";
const DEC16 = "2026-12-16T02:00:00Z";
/** 下絵と同じ 6 社（足した順） */
export const SUBS_A: SubA[] = [
  s(1, "Supabase", "DB・認証・ストレージ", "東京", "会社モデル・台帳・証跡（暗号化）", "2026-07-01", FIRST),
  s(2, "Railway", "サーバーでの実行", "東京", "実行中の一時データ", "2026-07-01", FIRST),
  s(3, "Vercel", "画面の配信", "東京", "画面の静的ファイル", "2026-07-01", FIRST),
  s(4, "Anthropic／OpenAI／Google", "運営のキーで動かす AI", "米国", "会話の断片（名前や番号は送らない）", "2027-01-15", DEC16),
  s(5, "Stripe", "カード決済", "米国", "請求先・カードの参照（番号は Stripe）", "2027-01-15", DEC16),
  s(6, "Resend", "メールの送出", "米国", "メールアドレス・件名", "2026-07-01", FIRST),
];

const BASE = { can_edit: true, notice_days: NOTICE_DAYS, today: TODAY };
/** 下書きの第 8 版が在り、出せる（公開中は第 7 版） */
export const DISC_A: DisclosureA = {
  ...BASE,
  versions: [DRAFT_ROW, LIVE_ROW, OLD_ROW],
  has_diff: true,
  subprocessors: SUBS_A,
};
/** 差分が無い（出せない） */
export const DISC_NO_DIFF: DisclosureA = { ...DISC_A, versions: [LIVE_ROW, OLD_ROW], has_diff: false };
/** まだ何も出していない（設計から作った第 1 版の下書きだけ・サブプロセッサ 0） */
export const DISC_EMPTY: DisclosureA = {
  ...BASE,
  versions: [
    { ...DRAFT_ROW, version: 1, summary: "設計から作った最初の版", content_hash: HASH_1, generated_at: "2026-12-27T01:00:00Z" },
  ],
  has_diff: true,
  subprocessors: [],
};
/** 読むだけの運営の人 */
export const DISC_READONLY: DisclosureA = { ...DISC_A, can_edit: false };
/** 何日前に知らせるかを運営が 10 日にしている */
export const DISC_DAYS_10: DisclosureA = { ...DISC_A, notice_days: 10 };
const NOW_ISO = DISC_NOW.toISOString();
/** 第 8 版を出した後 */
export const DISC_PUBLISHED: DisclosureA = {
  ...DISC_A,
  versions: [
    { ...DRAFT_ROW, id: uid(20268), state: "live", released_at: NOW_ISO, noticed_at: NOW_ISO, released_by_name: "高本 聖斗" },
    { ...LIVE_ROW, state: "old" },
    OLD_ROW,
  ],
  has_diff: false,
};
/** 第 1 版を出した後 */
export const DISC_FIRST_PUBLISHED: DisclosureA = {
  ...DISC_EMPTY,
  versions: [
    { ...DISC_EMPTY.versions[0]!, id: uid(20261), state: "live", released_at: NOW_ISO, noticed_at: NOW_ISO, released_by_name: "高本 聖斗" },
  ],
  has_diff: false,
};
/** 差分が無い時に第 6 版へ戻した後（第 8 版が公開中。設計とは違う中身になるので、第 9 版の下書きが先頭に出る） */
export const DISC_REVERTED: DisclosureA = {
  ...DISC_NO_DIFF,
  versions: [
    { ...DRAFT_ROW, version: 9, summary: "サブプロセッサに 2 件を追加", content_hash: "9".repeat(64), generated_at: "2026-12-16T01:00:00Z" },
    {
      id: V9,
      version: 8,
      state: "live",
      summary: "第 6 版の中身に戻した",
      content_hash: HASH_6,
      generated_at: NOW_ISO,
      released_at: NOW_ISO,
      noticed_at: NOW_ISO,
      released_by_name: "高本 聖斗",
      reverted_from: 6,
    },
    { ...LIVE_ROW, state: "old" },
    OLD_ROW,
  ],
  has_diff: true,
};
export const NEW_SUB = {
  name: "Cloudflare",
  purpose: "画面の配信の守り",
  region: "米国",
  data_kinds: ["接続元の IP アドレス"],
  effective_from: "2027-02-01",
};
/** 差分が無い所にサブプロセッサを足した後（まだ知らせていない行と、第 8 版の下書きが出る） */
export const DISC_SUB_ADDED: DisclosureA = {
  ...DISC_NO_DIFF,
  versions: [
    { ...DRAFT_ROW, summary: "サブプロセッサに Cloudflare を追加", content_hash: "a".repeat(64), generated_at: NOW_ISO },
    LIVE_ROW,
    OLD_ROW,
  ],
  has_diff: true,
  subprocessors: [...SUBS_A, { id: uid(202607), ...NEW_SUB, announced_at: null }],
};

export const FORBIDDEN_A = { error: "forbidden", code: "FORBIDDEN" };
export const DOWN = { error: "unavailable", code: "E-PAGE-003" };
export const NOT_FOUND_A = { error: "not_found", code: "NOT_FOUND" };
export const conflict = (code: string, detail?: Record<string, unknown>) => ({
  error: "conflict",
  code,
  ...(detail ? { detail } : {}),
});

export type Reply = { status: number; body: unknown } | "abort";
export type DiscKey = "read" | "publish" | "revert" | "sub";
export interface DiscMock {
  calls: string[];
  bodies: Partial<Record<DiscKey, unknown[]>>;
  /** 答え（Promise を返すと、その間は答えを止める＝読み込み中・送っている間） */
  on: Record<DiscKey, (req: Request) => Reply | Promise<Reply>>;
}
const ROUTES: readonly [DiscKey, string, RegExp][] = [
  ["read", "GET", /^\/api\/v1\/ops\/disclosure$/],
  ["publish", "POST", /^\/api\/v1\/ops\/disclosure\/versions$/],
  ["revert", "POST", /^\/api\/v1\/ops\/disclosure\/versions\/[0-9a-f-]{36}\/revert$/],
  ["sub", "POST", /^\/api\/v1\/ops\/disclosure\/subprocessors$/],
];

/** mockOps（ops-mock.ts）を呼んだ後に呼ぶ */
export async function mockDisclosure(page: Page): Promise<DiscMock> {
  const m: DiscMock = {
    calls: [],
    bodies: {},
    on: {
      read: () => ({ status: 200, body: { data: DISC_A } }),
      publish: () => ({ status: 200, body: { data: DISC_PUBLISHED } }),
      revert: () => ({ status: 200, body: { data: DISC_REVERTED } }),
      sub: () => ({ status: 200, body: { data: DISC_SUB_ADDED } }),
    },
  };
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
