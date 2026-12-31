// 本物の口で画面を 1 つずつ開いて確かめる手つき（K-2065）：見張り（ブラウザの誤り・5xx）と、1 画面の決まった確かめ。
//   見張りは画面ごとに空にして返すので、どの画面で出たかが赤の字に残る。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "./arrive";
import { dock, dockClose, dockTalk, dockTrigger } from "./dock";
import { recordPage, type PageRecord } from "./page-record";

/** 見ない物：口の 4xx のお知らせ（番号は下の 5xx の見張りで見る）・この PC の Bridge の口（台には居ない）・
 *  WebKit が頁を移る時に途中の頼みを切って出す字（本当に口を読めなければ、画面の側の確かめが赤になる）・知らない viewport の字 */
const QUIET = [
  /Failed to load resource/,
  /127\.0\.0\.1:3861[78]/,
  /due to access control checks/,
  /^Viewport argument key/,
];

/** 頁を移る時に切られた、自分の頁の先読み（_rsc）を、WebKit が画面の誤りの側に出す字（K-2072）。同じ字はお知らせの側では上で見ない。
 *  先読みだけに限る：口への頼みが断られた時の同じ字は、誤りに数えたまま。本当に読めない時は Next が別の字（RSC_FAILED）を出すので、そちらで数える */
const CUT_PREFETCH = /^\/[^\s/]+\/[^\s?]*\?(?:\S*&)?_rsc=\S+ due to access control checks\.?$/;

/** 口への頼みが途中で終わった時に、WebKit が画面の誤りの側に出す字（K-2072）。頁を移る時に切られた物も、口に断られた物も同じ字になる。
 *  主の枠が別の文書へ移っている途中に出た時だけ「切られただけ」と見る。移っていない時の同じ字は、誤りに数えたまま */
const CUT_CALL = /^\/[^\s/]+\/api\/\S+ due to access control checks\.?$/;

/** 会話の流れの口（GET /conversations/:id/stream） */
const STREAM = /^\/api\/v1\/conversations\/[^/]+\/stream$/;
/** 流す材料（知らせの接続）が無い台の、決めどおりの断り。画面は一定の間に見に行く形に替わる（features/F5/room/talk-stream.ts） */
const NO_STREAM = "E-TALK-020";
/** Next が画面の中身を読めなかった時の字。読めなかった道を取り出す */
const RSC_FAILED = /Failed to fetch RSC payload for (\S+?)\. Falling back/;

/** 主の枠が今、別の文書へ移っている途中なら、その行き先の道。
 *  頁を移ると、前の頁のリンクの先読み（RSC）は途中で切られる。Chromium は黙るが、WebKit は「Load failed」と誤りを出す。
 *  移りが始まっていて、読めなかった道がその行き先と違う時だけ「切られただけ」と見る。本当に読めない時は、移りが始まる前に字が出るか、
 *  Next が同じ道を文書で開き直す（行き先と同じ道）ので、どちらも誤りに数えたまま */
function leavingTo(page: Page): () => string | null {
  let to: string | null = null;
  page.on("request", (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) to = new URL(r.url()).pathname;
  });
  page.on("domcontentloaded", () => (to = null));
  return () => to;
}
const cutByLeaving = (text: string, to: string | null): boolean => {
  const failed = RSC_FAILED.exec(text)?.[1];
  return failed !== undefined && to !== null && new URL(failed).pathname !== to;
};

export interface Watch {
  /** 前に聞いてから出た誤り。聞くと空になる */
  take: () => string[];
  /** 赤の時に残す記録（endWatch が書く） */
  record: PageRecord;
}
export function watchPage(page: Page): Watch {
  const record = recordPage(page);
  let seen: string[] = [];
  const add = (s: string): void => void (seen = [...seen, s]);
  const leaving = leavingTo(page);
  page.on("pageerror", (e) => {
    const cut = CUT_PREFETCH.test(e.message) || (CUT_CALL.test(e.message) && leaving() !== null);
    if (!cut) add(`画面の中の誤り：${e.message}`);
  });
  page.on("console", (m) => {
    const text = `${m.text()} ${m.location().url}`;
    if (m.type() !== "error" || QUIET.some((r) => r.test(text)) || cutByLeaving(text, leaving())) return;
    add(`ブラウザの誤り：${text.slice(0, 500)}`);
  });
  page.on("response", (r) => {
    if (r.status() < 500) return;
    const path = new URL(r.url()).pathname;
    const what = `口が ${r.status()}：${r.request().method()} ${path}`;
    if (r.status() !== 503 || !STREAM.test(path)) return add(what);
    // 流れの口の 503 は訳を読み、材料が無い断りだけを通す。頁が移って体を読めなくなった時は訳が分からないので数えない
    r.text().then(
      (body) => void (body.includes(`"${NO_STREAM}"`) || add(`${what}（${body.slice(0, 200)}）`)),
      () => undefined,
    );
  });
  return {
    record,
    take: () => {
      const now = seen;
      seen = [];
      return now;
    },
  };
}

/** 試験ごとの終わり（afterEach）：通った試験は誤りと 5xx が 0。落ちた・誤りが出た時は、行き来と画面を記録に残す */
export async function endWatch(watch: Watch): Promise<void> {
  const info = test.info();
  const passed = info.status === "passed";
  const seen = watch.take();
  if (!passed || seen.length > 0) await watch.record.keep(info);
  if (passed) expect(seen, "ブラウザの誤りと 5xx が 0").toEqual([]);
}

export interface Screen {
  path: string;
  /** 見出し 1。字で決まらない物は RegExp。null＝今は見出し 1 が無い（代わりに text を見る・訳は表の注） */
  h1: string | RegExp | null;
  text?: string;
  /** 右のパネルの引き金が無い画面（AI の部屋そのもの） */
  noDock?: true;
  /** 開くと先に出る小窓（決めどおりの物）。出る・はみ出さないを見て close で閉じ、下の画面を見る。to＝閉じると移る先 */
  dialog?: { name: string; close: string; to?: string };
}

const LOADING = ':is(.k-page-loading-body, [data-state="loading"][aria-busy="true"]):visible';
const BROKEN = 'section.k-state:is([data-state="error"], [data-state="forbidden"]):visible';

export const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function closeFirst(page: Page, path: string, w: NonNullable<Screen["dialog"]>): Promise<void> {
  const d = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: w.name, exact: true }) });
  await expect(d, `${path} で小窓「${w.name}」が開く`).toBeVisible();
  await expect.poll(() => sideways(page), { message: `${path} の小窓が横にはみ出さない` }).toBeLessThanOrEqual(0);
  await d.getByRole("button", { name: w.close, exact: true }).click();
  if (w.to) await expectArrived(page, (u) => u.pathname === w.to, { message: `閉じると ${w.to} に着く` });
  await expect(d, `${path} の小窓が閉じる`).toHaveCount(0);
}

/** 開いて読み終わるまで：200・見出し 1・読み込みの棒が消える・断りの箱が無い・横にはみ出さない */
export async function openScreen(page: Page, s: Screen): Promise<void> {
  expect((await page.goto(s.path))?.status(), `${s.path} が開ける`).toBe(200);
  if (s.dialog) await closeFirst(page, s.path, s.dialog);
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
