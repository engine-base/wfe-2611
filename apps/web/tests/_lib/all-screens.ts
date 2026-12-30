// 外枠の中の画面の一覧と、そのうち id が要る画面の中身の用意（K-2065）。道の正は apps/web/lib/built-routes.ts（外枠の中の物）。
//   中身は本物の口で作る（画面で作る道はそれぞれの試験が持つ）。お知らせだけは運営が出す物なので、その会社だけに出る 1 件を DB に置く
import type { Browser, Page } from "@playwright/test";
import { admin, uniq } from "./api";
import { groupBySql, guestBySql, requestOnScreen } from "./f11-flow";
import { makeTicket } from "./f4-flow";
import type { Newcomer } from "./newcomer";
import { asPerson } from "./prep";
import type { Screen } from "./screen-watch";

/** 口で 1 つ作り、id を返す（断られたら、どの口の何番かを出して止める） */
export async function made(page: Page, me: Newcomer, path: string, body: Record<string, unknown>): Promise<string> {
  const r = await asPerson(page, me.token, "POST", path, body);
  const id = r.data?.["id"] ?? (r.data?.["record"] as Record<string, unknown> | undefined)?.["id"];
  if (r.status !== 201 || typeof id !== "string") throw new Error(`準備の口 ${path} が ${r.status}（${r.code ?? ""}）`);
  return id;
}

/** その人の会社だけに出る、公開済みのお知らせを 1 件 */
export async function noticeFor(me: Newcomer, title: string): Promise<string> {
  const [n] = await admin<{ id: string }>(
    `insert into notices (tenant_id, kind_id, title, body, state, publish_at, placements, target_tenant_id, affects, admins_only)
     select app.ops_tenant_id(), 'release', $2::text, '試験のお知らせの本文', 'published', now() - interval '1 minute', $3::text[],
            m.tenant_id, '{}'::jsonb, false
       from members m where m.id = $1
     returning id`,
    [me.memberId, title, ["list"]],
  );
  return n!.id;
}

/** チケット・AI・目標 */
export async function workScreens(page: Page, me: Newcomer): Promise<Screen[]> {
  const ticket = `画面を一通り開く ${uniq()}`;
  const t = await makeTicket(page, me, ticket);
  const [m] = await admin<{ s: string }>("select scope_id as s from members where id = $1", [me.memberId]);
  const goal = await made(page, me, "/goals", {
    title: "試験の目標",
    owner_kind: "scope",
    owner_scope_id: m!.s,
    target_value: 100,
  });
  return [
    { path: "/tickets", h1: "チケット" },
    { path: "/tickets?view=today", h1: /./ },
    { path: `/tickets/${t}`, h1: ticket },
    { path: `/tickets/${t}/versions`, h1: /./ },
    { path: `/tickets/${t}/repeat`, h1: /./ },
    { path: "/approvals", h1: "承認待ち" },
    { path: "/ai", h1: /./ },
    { path: "/ai/done", h1: /./ },
    { path: "/ai/talk", h1: /./, noDock: true },
    { path: "/ai/thread", h1: /./, noDock: true },
    { path: "/ai/skills", h1: "スキル" },
    { path: "/goals", h1: "目標" },
    { path: `/goals/${goal}/allocation`, h1: "目標の配分" },
    { path: `/goals/${goal}/edit`, h1: "目標を改訂する" },
    { path: "/hypotheses", h1: "仮説と施策" },
    { path: "/review", h1: "ふりかえり" },
    { path: "/my-progress", h1: "自分の目標" },
  ];
}

/** ナレッジ・依頼・台帳・人・記録・困ったとき */
export async function storeScreens(browser: Browser, page: Page, me: Newcomer): Promise<Screen[]> {
  const know = `試験のナレッジ ${uniq()}`;
  const k = await made(page, me, "/knowledge_pages", { shelf: "me", title: know, desc: "画面を一通り開く試験" });
  const out = await asPerson(page, me.token, "POST", `/knowledge_pages/${k}/publish`, {});
  if (out.status !== 200) throw new Error(`準備の口 publishKnowledgePage が ${out.status}（${out.code ?? ""}）`);
  const ledger = await made(page, me, "/ledger-defs", {
    name: "試験の台帳",
    stages: [{ name: "引き合い", color_key: "gray" }],
  });
  const record = await made(page, me, "/records", { ledger_id: ledger, title: "試験の 1 件" });
  const asked = await made(page, me, "/inquiries", {
    topic: "usage",
    title: "試験の問い合わせ",
    body: "使い方を知りたい",
  });
  const notice = await noticeFor(me, `試験のお知らせ ${uniq()}`);
  const guest = await guestBySql(browser, me, await groupBySql(me, `先方 ${uniq()}`), "先方の人");
  const wish = await requestOnScreen(guest.page, "見積をお願いします").finally(() => guest.ctx.close());
  if (!wish.id) throw new Error(`依頼を出す口が ${wish.status}`);
  return [
    // 不具合：ページを選んでいない /knowledge には見出し 1 が無い（空の案内は h2）。直ったら h1 を見る形に替える
    { path: "/knowledge", h1: null, text: "左の木からページを選んでください" },
    { path: `/knowledge/${k}`, h1: know },
    { path: "/requests", h1: /./ },
    { path: `/requests/${wish.id}`, h1: /./ },
    { path: "/records", h1: "台帳" },
    { path: `/records/${record}`, h1: /./ },
    { path: "/settings/ledgers", h1: /./ },
    { path: "/members", h1: "メンバー" },
    { path: `/members/${me.memberId}`, h1: /./ },
    { path: "/audit", h1: "記録" },
    { path: "/notices", h1: /./ },
    { path: `/notices/${notice}`, h1: /./ },
    { path: "/inquiry", h1: "困ったとき・お知らせ", dialog: { name: "問い合わせる", close: "やめる", to: "/notices" } },
    { path: `/inquiry/${asked}`, h1: /./ },
  ];
}

/** 会社の設定・自分の設定 */
export const settingScreens = (): Screen[] => [
  { path: "/settings/company", h1: "設定" },
  { path: "/settings/llm", h1: "AI の動かし方" },
  { path: "/settings/app", h1: "アプリと通知" },
  { path: "/settings/credentials", h1: "預けたログイン情報" },
  { path: "/settings/template-updates", h1: /./ },
  { path: "/settings/close", h1: /./ },
  { path: "/billing", h1: "請求書" },
  { path: "/company-model", h1: "会社モデル" },
  { path: "/workspace/ai", h1: "つないだ AI" },
  { path: "/workspace/ticket-settings", h1: "チケットの設定" },
  { path: "/account", h1: "プロフィール" },
  { path: "/account/ai", h1: "つないだ AI" },
  { path: "/account/ai-link", h1: /./ },
  { path: "/mfa-setup", h1: "ログインと安全" },
  // PC が 1 台も無い人には、最初の 1 回だけ「PC をつなぐ」の小窓が先に開く
  { path: "/setup/bridge", h1: "PC と使った量", dialog: { name: "PC をつなぐ", close: "あとで" } },
  { path: "/notifications", h1: "お知らせ" },
];
