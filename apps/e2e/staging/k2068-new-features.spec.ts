// K-2068 統合テスト（staging）：12/24 以降に足した機能。目標・台帳・今日やることとカンバンほかの見え方を 1 本ずつ通し、会社の人と運営の人の画面を順に開く。
//   細かい分岐は CI の試験（apps/web/tests/k/k2068-*.spec.ts・k2065-pc-screens.spec.ts）が持つ。ここで見るのは、staging の本物の口・別の住所の口と画面のつながりで、
//   どの画面も開けて、ブラウザの誤りと 5xx が 0 な事と、入れた物が読み直しても残る事。
//   ★スマホの形は Chromium の端末のまね（390×844・タッチ・iPhone の名乗り）で、本物の iPhone でも WebKit でもない（staging の回の台に入れるのは chromium だけ）。
//   ★page.route を使わない・DB は読みも書きもしない（登録のメールの箱だけ resend.ts が読む）・固定の待ちを置かない・AI を呼ばない・PC をつながない。
//     人は 1 人だけなので、ほかの人への知らせは出ない。運営の人では開くだけで、書く口を 1 回も呼ばない（最後に数で確かめる）。
//   片づけ：1 件・ナレッジ・実績・チケットは消し、目標は終える。途中で落ちても afterAll が片づけ、消えた事を読み直す。
//   残る物：人 1 人・会社 1 つ（ほかの試験と同じ・名前に「統合テスト」）、終えた目標 1 本と空の台帳の形 1 つ（消す口が無い）、今日の計画の記録 1 日分、
//     期限の切れるつなぐコード 1 つ、証跡。消した物も製品が印だけを付けて持つ（チケットは 30 日は戻せる）。
//   開かない画面：依頼・お知らせ・問い合わせの 1 件（先方の人・運営のお知らせ・受信箱に残る物が要る）、支払い方法の登録（決済の会社の部品を読む）、招待とはじめの設定の道。
//   行 ID は 11_tickets/K-2068.md の表と 1 対 1
import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { loginWithTwoFactor } from "./_lib/auth-steps";
import { signUpAndEnter } from "./_lib/enter-steps";
import {
  fillContents,
  goalFlow,
  ledgerFlow,
  pickToday,
  seenInViews,
  startWork,
  tidyNew,
  type Made,
} from "./_lib/new-steps";
import { enterOps } from "./_lib/ops-steps";
import { checkAll, companyScreens, noteWrites, opsScreens, watchPage } from "./_lib/screen-steps";
import { WEB } from "./_lib/site";
import { createTicket, person, type Person } from "./_lib/steps";

type LoggedIn = Exclude<BrowserContextOptions["storageState"], string | undefined>;
const WIDE: BrowserContextOptions = { viewport: { width: 1440, height: 1000 } };
const PHONE: BrowserContextOptions = {
  userAgent: devices["iPhone 14"]!.userAgent,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const TAG = Date.now().toString(36);
const contexts: { close: () => Promise<void> }[] = [];
const made: Made = {};
/** 登録が済んだ時点で持つ（その後で落ちても片づけられる） */
let held: { state: LoggedIn; me: Person; secret: string } | null = null;

async function device(browser: Browser, options: BrowserContextOptions): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: WEB, timezoneId: "Asia/Tokyo", ...options });
  contexts.push(ctx);
  return ctx.newPage();
}
test.afterAll(async ({ browser }) => {
  try {
    if (held) await tidyNew(await device(browser, { ...WIDE, storageState: held.state }), made);
  } finally {
    await Promise.all(contexts.splice(0).map((c) => c.close()));
  }
});

/** 登録して入った人の頁。2 本目からは 1 本目の人を使う（前の試験が落ちて台が替わった回だけ、登録し直す）。
 *  端末の名乗りが違う頁（スマホ）は、入った状態を写さずその端末でログインする：口は端末が替わったログインを切る（D-128.120） */
async function entered(browser: Browser, options: BrowserContextOptions): Promise<{ page: Page; me: Person }> {
  if (!held) {
    const first = await device(browser, WIDE);
    const me = person("新しい機能");
    const { status, totpSecret } = await signUpAndEnter(first, me);
    expect(status, "登録の口が受ける（201）").toBe(201);
    held = { state: await first.context().storageState(), me, secret: totpSecret };
  }
  if (options.userAgent) {
    const page = await device(browser, options);
    await loginWithTwoFactor(page, held.me, held.secret);
    return { page, me: held.me };
  }
  return { page: await device(browser, { ...options, storageState: held.state }), me: held.me };
}
/** 試験のチケット 1 枚（まだ無ければ、左のメニューから作る） */
async function ticketFor(browser: Browser): Promise<NonNullable<Made["ticket"]>> {
  if (made.ticket) return made.ticket;
  const { page, me } = await entered(browser, WIDE);
  const title = `見え方を確かめる 統合テスト ${TAG}`;
  const id = await createTicket(page, me, title, {
    purpose: "どの見え方でも見える",
    done: "状態を替えても残る",
    todo: "今日やる",
  });
  made.ticket = { id, title };
  return made.ticket;
}
async function openCompany(browser: Browser, phone: boolean): Promise<void> {
  await ticketFor(browser);
  const { page } = await entered(browser, phone ? PHONE : WIDE);
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const contents = await fillContents(page, made, TAG);
  await checkAll(page, companyScreens(contents, phone));
}

test("K2068-STG-05 目標を作って実績を入れると数が替わり、読み直しても残る", async ({ browser }) => {
  test.setTimeout(240_000);
  const { page } = await entered(browser, WIDE);
  const watch = watchPage(page);
  await goalFlow(page, made, `受注 統合テスト ${TAG}`);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-STG-06 台帳を 1 つ作って段階を保存し、左のメニューから開いて 1 件を足す。読み直しても残る", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { page } = await entered(browser, WIDE);
  const watch = watchPage(page);
  await ledgerFlow(page, made, `統合テストの台帳 ${TAG}`, `あおば商店 統合テスト ${TAG}`);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-STG-07 チケットを作って今日やることに入れ、カンバン・カレンダー・ガントで見え、作業中に替えると読み直しても残る", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { id, title } = await ticketFor(browser);
  const { page } = await entered(browser, WIDE);
  const watch = watchPage(page);
  await pickToday(page, id, title);
  await seenInViews(page, id, title);
  await startWork(page, title);
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-STG-08 広い画面：会社の人の画面（左のメニュー・設定・管理）が順に全部開き、ブラウザの誤りと 5xx が 0", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  await openCompany(browser, false);
});

test("K2068-STG-09 スマホの幅とタッチ（Chromium の端末のまね）：同じ画面が順に全部開き、横にはみ出さず、ブラウザの誤りと 5xx が 0", async ({
  browser,
}) => {
  test.setTimeout(270_000);
  await openCompany(browser, true);
});

test("K2068-STG-10 運営の人の画面が順に全部開き、ブラウザの誤りと 5xx が 0。書く口は 1 回も呼ばない", async ({
  browser,
}) => {
  test.setTimeout(210_000);
  const page = await device(browser, WIDE);
  await enterOps(page);
  const writes = noteWrites(page);
  await checkAll(page, await opsScreens(page));
  expect(writes, "書く口を呼んでいない").toEqual([]);
});
