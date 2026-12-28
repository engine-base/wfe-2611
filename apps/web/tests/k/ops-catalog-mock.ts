// 運営：配るもの（/ops/skills・K-2032）の試験の道具と答えの見本（ブラウザの試験と、画面の外の試験の両方が読む）。
//   ops-mock.ts（運営のログインと外枠）の後ろに、配るものの口 6 本の差し替えを足す（後に足した route が先に効く）。
//   答えの形は features/V2/ops-catalog/catalog-data.ts（どの口も一覧の全部を返す）
import type { Page, Request, Route } from "@playwright/test";
import type { CatalogItem, OpsCatalog } from "../../features/V2/ops-catalog/catalog-data";
import { uid } from "./ops-answers";

export const CAT_PATH = "/ops/skills";
export const MAIL = uid(203201);
export const DRAFTED = uid(203202);
export const HOOK = uid(203203);
export const LETTER = uid(203204);
export const PLAN_FREE = uid(203211);
export const PLAN_TEAM = uid(203212);
export const TAG_GOAL = uid(203221);
export const TAG_SALES = uid(203222);
export const WS_ONE = uid(203231);
export const WS_TWO = uid(203232);

const FOLDER = {
  slug: "write-mail",
  description: "メールを書く時に使う",
  refs: [],
  scripts: [],
  tries: [],
  tried: false,
};
export const MAIL_CONTENT = {
  summary: "チケットの中身からメールを書く",
  does: "相手へのメールを書く",
  out: "approval",
  service: { name: "Gmail", credential_name: "GMAIL" },
  body: { what: "相手へのメールを書く", steps: ["読む", "書く"], checks: ["宛先が合っている"], done: "下書きが在る" },
  folder: FOLDER,
  templates: [LETTER],
};
const BASE = { tag_ids: [], stopped_at: null, created_at: "2026-12-01T00:00:00Z", draft: null, versions: [] };
export const MAIL_ROW: CatalogItem = {
  ...BASE,
  id: MAIL,
  kind: "skill",
  name: "メールを送る",
  state: "live",
  version: 2,
  plan_ids: [PLAN_FREE, PLAN_TEAM],
  tag_ids: [TAG_GOAL, TAG_SALES],
  using: 2,
  rev: 4,
  versions: [
    { version: 2, at: "2026-12-20T03:00:00Z", note: "件名の決まりを足した", content: MAIL_CONTENT },
    // 日本の暦では 12/11（UTC の日ではない）
    { version: 1, at: "2026-12-10T16:00:00Z", note: "最初に配った", content: { ...MAIL_CONTENT, summary: "前の説明" } },
  ],
};
export const DRAFTED_ROW: CatalogItem = {
  ...BASE,
  id: DRAFTED,
  kind: "skill",
  name: "日報を書く",
  state: "draft",
  version: 0,
  plan_ids: [],
  using: 0,
  rev: 1,
  draft: {
    name: "日報を書く",
    plan_ids: [PLAN_TEAM],
    content: { ...MAIL_CONTENT, out: "none", templates: [] },
    note: "作り始めた",
    at: "2026-12-27T03:00:00Z",
  },
};
export const HOOK_ROW: CatalogItem = {
  ...BASE,
  id: HOOK,
  kind: "hook",
  name: "メールは夜に出さない",
  state: "live",
  version: 1,
  plan_ids: [],
  using: 0,
  rev: 2,
  versions: [
    {
      version: 1,
      at: "2026-12-15T03:00:00Z",
      note: "最初にかけた",
      content: {
        action: "quiet",
        scope: "skill",
        target_id: MAIL,
        message: "朝に続きを実行します",
        why: "夜に届くと困る相手がいる",
        cond: "22:00〜7:00 の間",
        from: "22:00",
        to: "07:00",
      },
    },
  ],
};
export const LETTER_ROW: CatalogItem = {
  ...BASE,
  id: LETTER,
  kind: "template",
  name: "お礼のメール",
  state: "live",
  version: 1,
  plan_ids: [PLAN_TEAM],
  using: 1,
  rev: 2,
  versions: [
    {
      version: 1,
      at: "2026-12-15T03:00:00Z",
      note: "最初に配った",
      content: { base: "thanks", design: { kind: "mail", subject: "お礼", paragraphs: ["ありがとうございました"] } },
    },
  ],
};
export const CATALOG_A: OpsCatalog = {
  items: [MAIL_ROW, DRAFTED_ROW, HOOK_ROW, LETTER_ROW],
  tags: [
    { id: TAG_GOAL, mark: "goal", name: "目標", color_key: "blue" },
    { id: TAG_SALES, mark: null, name: "営業", color_key: "green" },
  ],
  plans: [
    { id: PLAN_FREE, name: "無料" },
    { id: PLAN_TEAM, name: "チーム" },
  ],
  workspaces: [
    { id: WS_ONE, name: "ミナト企画", plan_id: PLAN_FREE },
    { id: WS_TWO, name: "ハル工房", plan_id: PLAN_TEAM },
  ],
  changed_id: null,
};
/** 1 行だけ替えた一覧 */
export const withRow = (c: OpsCatalog, row: CatalogItem): OpsCatalog => ({
  ...c,
  items: c.items.map((i) => (i.id === row.id ? row : i)),
  changed_id: row.id,
});

type Reply = { status: number; body: unknown };
export interface CatalogMock {
  /** 呼ばれた口（「PATCH /api/v1/ops/catalog/…」）と、その体 */
  calls: { call: string; body: unknown }[];
  /** 今の一覧。直すと rev が 1 上がり、渡した欄が下書きに入る */
  now: OpsCatalog;
  /** 書く口の答えを差し替える（null なら今の一覧から作る） */
  reply: ((req: Request) => Reply | null) | null;
}
const next = (now: OpsCatalog, req: Request): OpsCatalog => {
  const id = /\/ops\/catalog\/([0-9a-f-]{36})/.exec(req.url())?.[1];
  const row = now.items.find((i) => i.id === id);
  if (!row) return now;
  const at = "2026-12-28T03:00:00Z";
  const body = req.postDataJSON() as Record<string, unknown>;
  const content = row.draft?.content ?? row.versions[0]?.content ?? {};
  if (req.method() === "PATCH")
    return withRow(now, {
      ...row,
      rev: row.rev + 1,
      draft: {
        name: String(body["name"] ?? row.draft?.name ?? row.name),
        plan_ids: (body["plan_ids"] as string[] | undefined) ?? row.draft?.plan_ids ?? row.plan_ids,
        content: { ...content, ...((body["content"] as object | undefined) ?? {}) },
        note: "",
        at,
      },
    });
  const version = row.version + 1;
  return withRow(now, {
    ...row,
    rev: row.rev + 1,
    version,
    draft: null,
    versions: [{ version, at, note: "直した中身を出した", content }, ...row.versions],
  });
};

/** mockOps（ops-mock.ts）を呼んだ後に呼ぶ */
export async function mockCatalog(page: Page): Promise<CatalogMock> {
  const m: CatalogMock = { calls: [], now: CATALOG_A, reply: null };
  await page.route(/\/api\/v1\/ops\/catalog/, async (route: Route, req: Request) => {
    if (req.method() === "OPTIONS") return route.fallback();
    const u = new URL(req.url());
    const read = req.method() === "GET";
    m.calls.push({ call: `${req.method()} ${u.pathname}`, body: read ? null : (req.postDataJSON() as unknown) });
    const special = read ? null : (m.reply?.(req) ?? null);
    if (!read && !special) m.now = next(m.now, req);
    const r = special ?? { status: 200, body: { data: m.now } };
    await route.fulfill({
      status: r.status,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify(r.body),
    });
  });
  return m;
}
/** 書く口が呼ばれた記録（読む口を除く） */
export const writes = (m: CatalogMock): { call: string; body: unknown }[] =>
  m.calls.filter((c) => !c.call.startsWith("GET "));
