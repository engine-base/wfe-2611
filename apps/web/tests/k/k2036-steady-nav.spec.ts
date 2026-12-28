// K-2036「ワークスペースの管理と自分の設定で、行を押して移る間も、左のメニューと中のメニューが消えない・行が増減しない」の画面の試験（実 Chrome）。
//   見張り：左のメニューの要素に印を置き（作り直すと消える）、描きの回ごとに「左のメニューが在るか」「中のメニューが在るか」「行の並びが同じか」を数える（K-1341 と同じ形）。
//   ログイン・外枠・役・口の答えは本物。口は答えを少し遅らせて渡すだけ（読み込み中の形を必ず通す）。画面の側で固定の待ちは使わない。
//   行 ID は 11_tickets/K-2036.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { setupDone, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { openAt } from "./f10-kit";
import { afterPaints } from "./kit";

const WS = 'aside[aria-label="ワークスペースの管理の中"]';
const ME = 'aside[aria-label="自分の設定の中"]';
const LEFT = 'nav[aria-label="メニュー"]';
/** 口の答えを遅らせる間（読み込み中の形が何回か描かれる長さ） */
const SLOW_PAINTS = 15;

const WS_ROWS = [
  ["チケットの設定", "/workspace/ticket-settings"],
  ["記録", "/audit"],
  ["つないだ AI", "/workspace/ai"],
  ["設定", "/settings/company"],
  ["会社モデル", "/company-model"],
  ["AI の動かし方", "/settings/llm"],
  ["退会する", "/settings/close"],
  ["メンバー", "/members"],
] as const;
const ME_ROWS = [
  ["ログインと安全", "/mfa-setup"],
  ["つないだ AI", "/account/ai"],
  ["アプリと通知", "/settings/app"],
  ["AI との連携", "/account/ai-link"],
  ["PC と使った量", "/setup/bridge"],
  ["預けたログイン情報", "/settings/credentials"],
  ["お知らせ", "/notifications"],
  ["プロフィール", "/account"],
] as const;

interface Seen {
  frames: number;
  left: number;
  sub: number;
  rows: string[];
}
type Watched = Window & { __k2036?: Seen };

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeEach(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
  await setupDone(owner);
});

/** 口の答えを遅らせる（中身は変えない）。この PC の Bridge には届かせない */
async function slow(page: Page): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\//, async (r) => {
    if (r.request().method() === "GET") await afterPaints(page, SLOW_PAINTS);
    await r.fallback();
  });
}

/** 今の形を正として、描きの回ごとに見張る。start の後に変わった物だけを残す */
async function watch(page: Page, sub: string): Promise<void> {
  await page.evaluate(
    ([leftSel, subSel]) => {
      const w = window as Watched;
      const rowsOf = () => [...document.querySelectorAll(`${subSel} .k-me-sub-t`)].map((e) => e.textContent).join("／");
      const shown = (el: Element | null) => (el?.getBoundingClientRect().width ?? 0) > 0;
      const left = document.querySelector(leftSel!);
      const first = rowsOf();
      const seen: Seen = { frames: 0, left: 0, sub: 0, rows: [] };
      w.__k2036 = seen;
      const tick = () => {
        seen.frames += 1;
        if (document.querySelector(leftSel!) !== left || !shown(left)) seen.left += 1;
        if (!shown(document.querySelector(subSel!))) seen.sub += 1;
        else if (rowsOf() !== first && !seen.rows.includes(rowsOf())) seen.rows.push(rowsOf());
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    [LEFT, sub] as const,
  );
}
const seenOf = (page: Page) => page.evaluate(() => (window as Watched).__k2036 ?? null);

/** 行を順に押して移り、その間に消えた回・作り直した回・行の並びが変わった回が 0 */
async function walk(page: Page, sub: string, rows: readonly (readonly [string, string])[]): Promise<void> {
  await watch(page, sub);
  for (const [name, path] of rows) {
    await page.locator(`${sub} a[href="${path}"]`).click();
    await expectArrived(page, (u) => u.pathname === path, { message: `［${name}］→ ${path}` });
    await expect(page.locator(`${sub} a[aria-current="page"]`)).toHaveText(new RegExp(`^${name}`));
    const seen = await seenOf(page);
    expect(seen, `［${name}］：頁を読み直していない`).not.toBeNull();
    expect(seen!.frames, `［${name}］：見張りが回っている`).toBeGreaterThan(0);
    expect(seen, `［${name}］へ移る間`).toMatchObject({ left: 0, sub: 0, rows: [] });
  }
}

test("K2036-UI-001 ワークスペースの管理：メンバーから 8 つの行を順に押して移る間、左のメニューは同じ要素のまま・中のメニューは一度も消えず・行の並びも変わらない", async ({
  page,
}) => {
  await slow(page);
  await openAt(page, owner.token, "/members");
  await expect(page.locator(`${WS} .k-me-sub-t`)).toHaveCount(WS_ROWS.length);
  await walk(page, WS, WS_ROWS);
});

test("K2036-UI-002 自分の設定：プロフィールから 8 つの行を順に押して移る間、左のメニューは同じ要素のまま・中のメニューは一度も消えず・行の並びも変わらない（「アプリと通知」はどの頁にも在る）", async ({
  page,
}) => {
  await slow(page);
  await openAt(page, owner.token, "/account");
  await expect(page.locator(`${ME} .k-me-sub-t`)).toHaveText([
    "プロフィール",
    "ログインと安全",
    "つないだ AI",
    "アプリと通知",
    "AI との連携",
    "PC と使った量",
    "預けたログイン情報",
    "お知らせ",
  ]);
  await walk(page, ME, ME_ROWS);
});

test("K2036-UI-003 管理者と分かっている人には、頁の答えが失敗でも中のメニューを出したまま（AI の動かし方・退会する）", async ({
  page,
}) => {
  await page.route(/\/api\/v1\/(llm-routes|workspace\/closure)(\?.*)?$/, (r) =>
    r.fulfill({ status: 503, json: { error: "server_error", code: "E-PAGE-003" } }),
  );
  for (const path of ["/settings/llm", "/settings/close"]) {
    await openAt(page, owner.token, path);
    await expect(page.locator('[data-state="error"]').first()).toBeVisible();
    await expect(page.locator(`${WS} .k-me-sub-t`)).toHaveCount(WS_ROWS.length);
  }
});

test("K2036-UI-004 メンバーの数の札は、メンバーを開いた後はどのタブでも出たまま", async ({ page }) => {
  await openAt(page, owner.token, "/members");
  const count = page.locator(`${WS} .k-inv-sub-count`);
  await expect(count).toHaveText("1");
  for (const [name, path] of [WS_ROWS[1], WS_ROWS[3], WS_ROWS[4], WS_ROWS[5]]) {
    await page.locator(`${WS} a[href="${path}"]`).click();
    await expectArrived(page, (u) => u.pathname === path);
    await expect(count, `［${name}］`).toHaveText("1");
  }
});
