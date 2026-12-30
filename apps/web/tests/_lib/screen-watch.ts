// 本物の口で画面を 1 つずつ開いて確かめる手つき（K-2065）：見張り（ブラウザの誤り・5xx）と、1 画面の決まった確かめ。
//   見張りは画面ごとに空にして返すので、どの画面で出たかが赤の字に残る。固定の待ちは使わない
import { expect, type Page } from "@playwright/test";
import { dock, dockClose, dockTalk, dockTrigger } from "./dock";

/** 見ない物：口の 4xx のお知らせ（番号は下の 5xx の見張りで見る）・この PC の Bridge の口（台には居ない）・
 *  WebKit が頁を移る時に途中の頼みを切って出す字（本当に口を読めなければ、画面の側の確かめが赤になる）・知らない viewport の字 */
const QUIET = [
  /Failed to load resource/,
  /127\.0\.0\.1:3861[78]/,
  /due to access control checks/,
  /^Viewport argument key/,
];

export interface Watch {
  /** 前に聞いてから出た誤り。聞くと空になる */
  take: () => string[];
}
export function watchPage(page: Page): Watch {
  let seen: string[] = [];
  const add = (s: string): void => void (seen = [...seen, s]);
  page.on("pageerror", (e) => add(`画面の中の誤り：${e.message}`));
  page.on("console", (m) => {
    const text = `${m.text()} ${m.location().url}`;
    if (m.type() === "error" && !QUIET.some((r) => r.test(text))) add(`ブラウザの誤り：${text.slice(0, 500)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) add(`口が ${r.status()}：${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  return {
    take: () => {
      const now = seen;
      seen = [];
      return now;
    },
  };
}

export interface Screen {
  path: string;
  /** 見出し 1。字で決まらない物は RegExp。null＝今は見出し 1 が無い（代わりに text を見る・訳は表の注） */
  h1: string | RegExp | null;
  text?: string;
  /** 右のパネルの引き金が無い画面（AI の部屋そのもの） */
  noDock?: true;
}

const LOADING = ':is(.k-page-loading-body, [data-state="loading"][aria-busy="true"]):visible';
const BROKEN = 'section.k-state:is([data-state="error"], [data-state="forbidden"]):visible';

export const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 開いて読み終わるまで：200・見出し 1・読み込みの棒が消える・断りの箱が無い・横にはみ出さない */
export async function openScreen(page: Page, s: Screen): Promise<void> {
  expect((await page.goto(s.path))?.status(), `${s.path} が開ける`).toBe(200);
  if (s.h1 === null) await expect(page.getByText(s.text ?? "").first(), `${s.path} の中身`).toBeVisible();
  else {
    const h1 = page.getByRole("heading", { level: 1, name: s.h1, exact: typeof s.h1 === "string" });
    await expect(h1.first(), `${s.path} に見出し 1 が在る`).toBeVisible();
  }
  await expect(page.locator(LOADING), `${s.path} が読み終わる`).toHaveCount(0);
  await expect(page.locator(BROKEN), `${s.path} に「読めない・権限なし」が出ない`).toHaveCount(0);
  await expect.poll(() => sideways(page), { message: `${s.path} が横にはみ出さない` }).toBeLessThanOrEqual(0);
}

/** サブヘッダーのボタンで右のパネルを開いて閉じる。開いた時に、自分の AI との会話の所が在る */
export async function toggleDock(page: Page, path: string): Promise<void> {
  await expect(dockTrigger(page), `${path} の引き金は 1 つ`).toHaveCount(1);
  await expect(dock(page), `${path} は閉じて始まる`).toBeHidden();
  await dockTrigger(page).click();
  await expect(dock(page), `${path} でパネルが開く`).toBeVisible();
  await expect(dockTalk(page), `${path} のパネルに会話の所が在る`).toBeVisible();
  await expect.poll(() => sideways(page), { message: `${path} は開いても横にはみ出さない` }).toBeLessThanOrEqual(0);
  await dockClose(page).click();
  await expect(dock(page), `${path} でパネルが閉じる`).toBeHidden();
  await expect(dockTrigger(page), `${path} の引き金が戻る`).toBeVisible();
}

/** 1 画面の全部の確かめ */
export async function checkScreen(page: Page, watch: Watch, s: Screen): Promise<void> {
  await openScreen(page, s);
  if (!s.noDock) await toggleDock(page, s.path);
  expect(watch.take(), `${s.path} でブラウザの誤りと 5xx が 0`).toEqual([]);
}
