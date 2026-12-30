// 統合テスト（staging）で画面を順に開く 1 歩（K-2068）：見張り（ブラウザの誤り・5xx）、1 画面の決まった確かめ、会社の人と運営の人の画面の一覧。
//   中身は CI の側（apps/web/tests/_lib の screen-watch.ts・all-screens.ts）と同じ。写しを置いた訳は steps.ts の頭と同じ（あちらは手元の DB と口の差し替えを前提にする）。
//   右のパネルの開け閉めは K2065-STG-01・02 が見るので、ここでは押さない。落ちた文に住所を出さない（道だけを書く）
import { expect, type Page, type Request } from "@playwright/test";
import { OPS_PLANS, OPS_SUPPORT, OPS_TENANT } from "./ops-steps";
import { pathOf, readAs } from "./steps";

// ---------------------------------------------------------------- 見張り
/** 見ない物：口の 4xx のお知らせ（5xx は下で数える）・この PC の Bridge の口（台には居ない）・知らない viewport の字 */
const QUIET = [/Failed to load resource/, /127\.0\.0\.1:3861[78]/, /^Viewport argument key/];
/** 会話の流れの口。材料の無い台は決めどおり 503（E-TALK-020）で断り、画面は一定の間に見に行く形に替わる */
const STREAM = /^\/api\/v1\/conversations\/[^/]+\/stream$/;
const NO_STREAM = '"E-TALK-020"';
/** Next が先読みを読めなかった時の字。別の頁へ移っている途中で切られた物だけを除く */
const RSC_FAILED = /Failed to fetch RSC payload for (\S+?)\. Falling back/;
const noHost = (text: string): string => text.replace(/\bhttps?:\/\/[^/\s"']+/g, "");

export interface Watch {
  /** 前に聞いてから出た誤り。聞くと空になる */
  take: () => string[];
}
export function watchPage(page: Page): Watch {
  let seen: string[] = [];
  let leaving: string | null = null;
  const add = (s: string): void => void (seen = [...seen, noHost(s).slice(0, 400)]);
  page.on("request", (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) leaving = new URL(r.url()).pathname;
  });
  page.on("domcontentloaded", () => (leaving = null));
  page.on("pageerror", (e) => add(`画面の中の誤り：${e.message}`));
  page.on("console", (m) => {
    const text = `${m.text()} ${m.location().url}`;
    if (m.type() !== "error" || QUIET.some((r) => r.test(text))) return;
    const cut = RSC_FAILED.exec(text)?.[1];
    if (cut !== undefined && leaving !== null && new URL(cut).pathname !== leaving) return;
    add(`ブラウザの誤り：${text}`);
  });
  page.on("response", (r) => {
    if (r.status() < 500) return;
    const path = new URL(r.url()).pathname;
    const what = `口が ${r.status()}：${r.request().method()} ${path}`;
    if (r.status() !== 503 || !STREAM.test(path)) return add(what);
    r.text().then(
      (body) => void (body.includes(NO_STREAM) || add(what)),
      () => undefined, // 頁が移って体を読めない：材料が無い断りかどうかが分からないので数えない
    );
  });
  return {
    take: () => {
      const now = seen;
      seen = [];
      return now;
    },
  };
}

const READS = ["GET", "HEAD", "OPTIONS"];
/** 今から後に、その頁が呼んだ書く口（読む口のほか全部）の並び */
export function noteWrites(page: Page): readonly string[] {
  const writes: string[] = [];
  page.on("request", (r: Request) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && !READS.includes(r.method())) writes.push(`${r.method()} ${path}`);
  });
  return writes;
}

// ---------------------------------------------------------------- 1 画面の確かめ
export interface Screen {
  path: string;
  /** 見出し 1。字で決まらない物は RegExp */
  h1: string | RegExp;
  /** 開くと先に出る小窓。close で閉じ、下の画面を見る。to＝閉じると移る先 */
  dialog?: { name: string; close: string; to?: string };
  /** 権限が無い形（E-PAGE-002 の箱）になる画面 */
  denied?: true;
}
const LOADING = ':is(.k-page-loading-body, [data-state="loading"][aria-busy="true"]):visible';
const BROKEN = 'section.k-state:is([data-state="error"], [data-state="forbidden"]):visible';
const DENIED = 'section.k-state[data-code="E-PAGE-002"]:visible';

async function fits(page: Page, where: string): Promise<void> {
  const wide = page.viewportSize()!.width;
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `${where}：横にはみ出さない` })
    .toBeLessThanOrEqual(wide);
}
async function closeFirst(page: Page, path: string, w: NonNullable<Screen["dialog"]>): Promise<void> {
  const d = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: w.name, exact: true }) });
  await expect(d, `${path}：小窓「${w.name}」が開く`).toBeVisible();
  await fits(page, `${path} の小窓`);
  await d.getByRole("button", { name: w.close, exact: true }).click();
  await expect(d, `${path}：小窓が閉じる`).toHaveCount(0);
  if (w.to) await expect.poll(() => pathOf(page), `${path}：小窓を閉じた先`).toBe(w.to);
}
async function checkScreen(page: Page, watch: Watch, s: Screen): Promise<void> {
  expect((await page.goto(s.path))?.status(), `${s.path}：開ける`).toBe(200);
  if (s.dialog) await closeFirst(page, s.path, s.dialog);
  const h1 = page.getByRole("heading", { level: 1, name: s.h1, exact: typeof s.h1 === "string" });
  await expect(h1.first(), `${s.path}：見出し 1`).toBeVisible();
  await expect(page.locator(LOADING), `${s.path}：読み終わる`).toHaveCount(0);
  if (s.denied) await expect(page.locator(DENIED), `${s.path}：権限が無いと分かる`).toHaveCount(1);
  await expect(page.locator(BROKEN), `${s.path}：断りの箱の数`).toHaveCount(s.denied ? 1 : 0);
  await fits(page, s.path);
  expect(watch.take(), `${s.path}：ブラウザの誤りと 5xx が 0`).toEqual([]);
}

/** ここまで赤が続いたら残りを開かない（試験の上限で切れると、赤の画面の名前が残らない） */
const ENOUGH = 5;
/** 順に開く。1 つが赤でも次を開き、赤の画面をまとめて出す */
export async function checkAll(page: Page, screens: readonly Screen[]): Promise<void> {
  const watch = watchPage(page);
  const bad: string[] = [];
  for (const s of screens) {
    if (bad.length >= ENOUGH) {
      bad.push(`${s.path} から後は開いていない`);
      break;
    }
    try {
      await checkScreen(page, watch, s);
    } catch (e) {
      const more = watch.take().join(" / ");
      bad.push(`${s.path}：${noHost(e instanceof Error ? e.message : String(e))}${more ? `（${more}）` : ""}`);
    }
  }
  expect(bad, "確かめを通らなかった画面").toEqual([]);
}

// ---------------------------------------------------------------- 会社の人の画面
export interface Contents {
  ticket: { id: string; title: string };
  goal: string;
  record: { id: string; title: string };
  page: { id: string; title: string };
  member: string;
}
/** 左のメニュー・設定・管理の中の頁。phone＝スマホの形（PC をつなぐ小窓は、つなげない端末では開かない） */
export function companyScreens(c: Contents, phone: boolean): Screen[] {
  const ticket = `/tickets/${c.ticket.id}`;
  return [
    { path: "/tickets", h1: "チケット" },
    { path: "/tickets?view=today", h1: /./ },
    { path: ticket, h1: c.ticket.title },
    { path: `${ticket}/versions`, h1: /./ },
    { path: `${ticket}/repeat`, h1: /./ },
    { path: "/approvals", h1: "承認待ち" },
    { path: "/ai", h1: /./ },
    { path: "/ai/done", h1: /./ },
    { path: "/ai/talk", h1: /./ },
    { path: "/ai/thread", h1: /./ },
    { path: "/ai/skills", h1: "スキル" },
    { path: "/goals", h1: "目標" },
    { path: `/goals/${c.goal}/allocation`, h1: "目標の配分" },
    { path: `/goals/${c.goal}/edit`, h1: "目標を改訂する" },
    { path: "/hypotheses", h1: "仮説と施策" },
    { path: "/review", h1: "ふりかえり" },
    { path: "/my-progress", h1: "自分の目標" },
    { path: "/knowledge", h1: "ナレッジ" },
    { path: `/knowledge/${c.page.id}`, h1: c.page.title },
    { path: "/requests", h1: /./ },
    { path: "/records", h1: "台帳" },
    { path: `/records/${c.record.id}`, h1: c.record.title },
    { path: "/settings/ledgers", h1: /./ },
    { path: "/members", h1: "メンバー" },
    { path: `/members/${c.member}`, h1: /./ },
    { path: "/audit", h1: "記録" },
    { path: "/notices", h1: "困ったとき・お知らせ" },
    { path: "/inquiry", h1: "困ったとき・お知らせ", dialog: { name: "問い合わせる", close: "やめる", to: "/notices" } },
    { path: "/notifications", h1: "お知らせ" },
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
    {
      path: "/setup/bridge",
      h1: "PC と使った量",
      ...(phone ? {} : { dialog: { name: "PC をつなぐ", close: "あとで" } }),
    },
  ];
}

// ---------------------------------------------------------------- 運営の人の画面
type Row = Record<string, unknown>;
async function rows(page: Page, path: string): Promise<Row[]> {
  const r = await readAs(page, path);
  expect(r.status, `運営の口 ${path.split("?")[0]} が読める`).toBe(200);
  return (r.data as Row[] | null) ?? [];
}
/** 運営の画面。id の要る画面は、今ある物の先頭を開く（何も作らない）。お知らせ・値段の案は、1 つも無ければその画面を開けない */
export async function opsScreens(page: Page): Promise<Screen[]> {
  const shell = await readAs(page, "/ops/shell");
  const caps = (shell.data as { operator?: { caps?: string[] } } | null)?.operator?.caps ?? [];
  for (const need of ["inquiry", "notice", "distribute", "plan_propose"])
    expect(caps, "試験だけの運営の人のできること（K-1101）").toContain(need);
  /** できることを持たない人には、権限が無い形で出る */
  const only = (cap: string): Pick<Screen, "denied"> => (caps.includes(cap) ? {} : { denied: true });
  const [tenant] = await rows(page, `/ops/workspaces?q=${encodeURIComponent("統合テスト")}`);
  const [template] = await rows(page, "/ops/templates");
  expect(tenant && template, "試験の会社とひな形が在る").toBeTruthy();
  const [notice] = await rows(page, "/ops/notices");
  const [proposal] = await rows(page, "/ops/plan_proposals");
  return [
    { path: "/ops", h1: "ワークスペース" },
    { path: OPS_TENANT(String(tenant!["id"])), h1: String(tenant!["name"]) },
    { path: OPS_SUPPORT, h1: "問い合わせ" },
    { path: "/ops/notices", h1: "お知らせ" },
    { path: "/ops/notices/new", h1: "お知らせを書く" },
    ...(notice
      ? [
          { path: `/ops/notices/${String(notice["id"])}`, h1: String(notice["title"]) },
          { path: `/ops/notices/${String(notice["id"])}/edit`, h1: "お知らせを書き直す" },
        ]
      : []),
    { path: "/ops/billing", h1: "請求", ...only("money") },
    { path: "/ops/billing/template", h1: "請求書の型", ...only("money") },
    { path: "/ops/skills", h1: "配るもの" },
    { path: "/ops/skills/templates", h1: "ひな形" },
    { path: `/ops/skills/templates/${String(template!["id"])}/new`, h1: /^ひな形「.+」の新しい版（v\d+）$/ },
    { path: "/ops/skills/operations", h1: "操作" },
    { path: OPS_PLANS, h1: "プラン" },
    { path: "/ops/plans/new?plan=team", h1: /の値段を変える案$/ },
    ...(proposal ? [{ path: `/ops/plans/proposals/${String(proposal["id"])}`, h1: /案$/ }] : []),
    { path: "/ops/plans/history", h1: "プランの記録" },
    { path: "/ops/plans/mcp", h1: "Claude から使える物" },
    { path: "/ops/audit", h1: "運営の記録" },
    { path: "/ops/llm", h1: "AI の動かし方と使用量" },
    { path: "/ops/disclosure", h1: "開示資料" },
    { path: "/ops/team", h1: "運営の人", ...only("ops_people") },
  ];
}
