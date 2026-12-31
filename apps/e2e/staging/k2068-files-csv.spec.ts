// K-2068 統合テスト（staging）：ファイルを付ける（K-2066）と CSV の取り込み（K-2067）。本物の置き場と本物の口に、ログインした人が画面を押して通す。
//   細かい分岐（断る種類・上限・見える人・Backlog の書き出し）は CI の試験（apps/web/tests/k/k2068-files*.spec.ts・k2068-csv-import.spec.ts）が持つ。ここで見るのは
//   staging でしか出ない物：外の置き場への上げ下ろし・関数の体の上限（4.5MB）を超える物の分けた送り受け・別の住所の口と画面のつながり。
//   ★2 本目は Chromium の端末のまね（390×844・タッチ・iPhone の名乗り）で、本物の iPhone でも WebKit でもない（staging の回の台に入れるのは chromium だけ）。
//   ★page.route を使わない・DB は読みも書きもしない（登録のメールの箱だけ resend.ts が読む）・固定の待ちを置かない・AI を呼ばない。人は 1 人だけなので、ほかの人への知らせは出ない。
//   片づけ：書き込み・ファイル・チケット（CSV で入った物も）は、途中で落ちても afterAll が消し、消えた事を読み直す。
//   残る物：人 1 人・会社 1 つ（ほかの試験と同じ・名前に「統合テスト」）と、製品が残すと決めている記録（消したチケットは 30 日は戻せる形・取り込みの記録 1 行・証跡・
//     片づけで求めた上げ先の行 1 つ）。行 ID は 11_tickets/K-2068.md の表と 1 対 1
import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { loginWithTwoFactor } from "./_lib/auth-steps";
import { dockClose, expectDockClosed } from "./_lib/dock-steps";
import { signUpAndEnter } from "./_lib/enter-steps";
import {
  button,
  checkCsv,
  closeCsv,
  commitCsv,
  csvDialog,
  csvList,
  finishEdit,
  goneForGood,
  gotInParts,
  imageShown,
  noteUploads,
  opensSame,
  OVER_INLINE,
  pngFile,
  postWith,
  press,
  putFile,
  putImage,
  readBody,
  removePost,
  rowOf,
  sayWithFile,
  sentInParts,
  showTalk,
  startEdit,
  takeOff,
  textFile,
  tidyUp,
  type Hand,
} from "./_lib/files-steps";
import { WEB } from "./_lib/site";
import { createTicket, h1, jst, person, readAs, type Person } from "./_lib/steps";

type LoggedIn = Exclude<BrowserContextOptions["storageState"], string | undefined>;
interface Held {
  state: LoggedIn;
  me: Person;
  secret: string;
  name: string;
  ticket: string;
  title: string;
}
const WIDE: BrowserContextOptions = { viewport: { width: 1440, height: 1000 } };
const PHONE: BrowserContextOptions = {
  userAgent: devices["iPhone 14"]!.userAgent,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const contexts: { close: () => Promise<void> }[] = [];
const uploaded = new Set<string>();
/** 登録が済んだ時点で持つ（その後で落ちても片づけられる） */
let state: LoggedIn | null = null;
let held: Held | null = null;

async function device(browser: Browser, options: BrowserContextOptions): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: WEB, timezoneId: "Asia/Tokyo", ...options });
  contexts.push(ctx);
  const page = await ctx.newPage();
  noteUploads(page, uploaded);
  return page;
}
test.afterAll(async ({ browser }) => {
  try {
    if (state) await tidyUp(await device(browser, { ...WIDE, storageState: state }), uploaded);
  } finally {
    await Promise.all(contexts.splice(0).map((c) => c.close()));
  }
});

/** 登録して入った人と、その人のチケット 1 枚。2 本目からは 1 本目の人を使う（前の試験が落ちて台が替わった回だけ、登録し直す） */
async function entered(browser: Browser): Promise<Held> {
  if (held) return held;
  const page = await device(browser, WIDE);
  const me = person("ファイル");
  const { status, totpSecret } = await signUpAndEnter(page, me);
  expect(status, "登録の口が受ける（201）").toBe(201);
  state = await page.context().storageState();
  const title = `ファイルを付ける 統合テスト ${Date.now().toString(36)}`;
  const ticket = await createTicket(page, me, title, {
    purpose: "見積の控えを付ける",
    done: "付けた物が開ける",
    todo: "付けて開く",
  });
  held = { state, me, secret: totpSecret, name: me.name, ticket, title };
  return held;
}
async function openTicket(page: Page, mine: Held): Promise<void> {
  expect((await page.goto(`/tickets/${mine.ticket}`))?.status()).toBe(200);
  await expect(h1(page, mine.title)).toBeVisible();
}

/** やり取りにファイルを付けて送る → 開くと同じ中身 → 読み直しても残る → 書き込みを消すと開けない。続けて、本文に画像を入れ、読み直しても見える */
async function fileAndImage(h: Hand, mine: Held, tag: string): Promise<void> {
  const { page } = h;
  const words = `控えを付けます ${tag}`;
  const doc = textFile(`控え-${tag}.txt`);
  const shot = pngFile(`画面-${tag}.png`);
  await openTicket(page, mine);
  await showTalk(h);
  expect(await sayWithFile(h, words, doc), "書き込む口が受ける").toBe(201);
  await opensSame(h, postWith(page, words), doc);
  await page.reload();
  await showTalk(h);
  const was = await opensSame(h, postWith(page, words), doc);
  expect(await removePost(h, words), "書き込みを消す口が受ける").toBe(200);
  await expect(button(page, `${doc.name}を開く`), "書き込みと一緒にファイルも消える").toHaveCount(0);
  await goneForGood(page, was);
  await press(h, dockClose(page));
  await expectDockClosed(page, "やり取りを閉じた後");

  await startEdit(h);
  await putImage(h, shot);
  expect(await finishEdit(h), "本文を保存する口が受ける").toBe(200);
  await imageShown(readBody(page), shot.name);
  await page.reload();
  await expect(h1(page, mine.title)).toBeVisible();
  await imageShown(readBody(page), shot.name);
}

test("K2068-STG-01 広い画面：やり取りにファイルを付けて送ると同じ中身が開き、読み直しても残り、書き込みを消すと開けない。本文に入れた画像は読み直しても見える", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const mine = await entered(browser);
  const page = await device(browser, { ...WIDE, storageState: mine.state });
  await fileAndImage({ page, phone: false }, mine, "広い画面");
});

test("K2068-STG-02 スマホの幅とタッチ（Chromium の端末のまね）：やり取りのファイルと本文の画像が、広い画面と同じに付いて、開いて、残って、消える", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const mine = await entered(browser);
  // 入った状態は写さず、スマホでログインする（口は端末が替わったログインを切る・D-128.120）
  const page = await device(browser, PHONE);
  await loginWithTwoFactor(page, mine.me, mine.secret);
  await fileAndImage({ page, phone: true }, mine, "スマホ");
});

test("K2068-STG-03 4.4MB を少し超えるファイルと画像：分けて送って本文に付き、読み直しても同じ中身が開き、画像は分けて受け取って見える。ファイルを外すと開けない", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const mine = await entered(browser);
  const page = await device(browser, { ...WIDE, storageState: mine.state });
  const h: Hand = { page, phone: false };
  const doc = textFile("大きい資料.txt", OVER_INLINE);
  const shot = pngFile("大きい画面.png", OVER_INLINE);
  await openTicket(page, mine);
  await startEdit(h);
  await sentInParts(page, OVER_INLINE, () => putImage(h, shot));
  await sentInParts(page, OVER_INLINE, () => putFile(h, doc));
  expect(await finishEdit(h), "本文を保存する口が受ける").toBe(200);
  await gotInParts(page, OVER_INLINE, async () => {
    await page.reload();
    await expect(h1(page, mine.title)).toBeVisible();
    await imageShown(readBody(page), shot.name);
  });
  const was = await opensSame(h, page, doc);
  expect(await takeOff(h, doc), "外す口が受ける").toBe(200);
  await page.reload();
  await imageShown(readBody(page), shot.name);
  await expect(button(page, `${doc.name}を開く`), "読み直しても外れたまま").toHaveCount(0);
  await goneForGood(page, was);
});

test("K2068-STG-04 CSV で取り込む：3 行のうち入らない 1 行は訳が出て、入る 2 行だけが一覧に出て、読み直しても残る", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const mine = await entered(browser);
  const page = await device(browser, { ...WIDE, storageState: mine.state });
  const h: Hand = { page, phone: false };
  await openTicket(page, mine);
  const read = await readAs(page, `/tickets/${mine.ticket}`);
  const scope = (read.data as { ticket?: { scope_id?: string } } | null)?.ticket?.scope_id;
  expect(scope, "チケットのグループが読める").toBeTruthy();
  const [send, bill, bad] = ["見積の送付", "請求の確認", "調べ物"].map((t) => `${t} 統合テスト`) as [
    string,
    string,
    string,
  ];
  const day = jst(10);
  const rows = [
    ["題名", "種別", "担当者", "期限"],
    [send, "タスク", mine.name, day],
    [bad, "タスク", "山田 太郎", day],
    [bill, "タスク", mine.name, day],
  ];
  expect(await checkCsv(h, scope!, rows), "中身を確かめる口が受ける").toBe(201);
  await expect(csvList(page, "入る行")).toHaveText([/2 行目/, /4 行目/]);
  await expect(csvList(page, "入らない行")).toHaveText([/3 行目[\s\S]*担当者「山田 太郎」が見つかりません/]);
  expect(await commitCsv(h, 2), "取り込む口が受ける").toBe(200);
  await expect(csvDialog(page)).toContainText("2 件を取り込みました。1 件は入りませんでした");
  await closeCsv(h);
  const listed = async (when: string): Promise<void> => {
    for (const title of [send, bill]) await expect(rowOf(page, title), `${when}：入る行は 1 枚`).toHaveCount(1);
    await expect(rowOf(page, bad), `${when}：入らない行は無い`).toHaveCount(0);
  };
  await listed("取り込んだ後の一覧");
  await page.reload();
  await listed("読み直した一覧");
});
