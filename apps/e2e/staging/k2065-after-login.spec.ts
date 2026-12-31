// K-2065 統合テスト（staging）：ログインした後の外枠。右のパネルの開け閉めが画面を移っても続く事（広い画面）と、スマホの下のタブとパネル。
//   細かい形（幅ごとの開き方・会話の中身）は K-2062 の画面の試験が持つ。ここで見るのは、本物の口と本物のログインで外枠がつながっている事だけ。
//   ★2 本目は Chromium の端末のまね（390×844・タッチ・iPhone の名乗り）で、本物の iPhone でも WebKit でもない（staging の回の台に入れるのは chromium だけ）。
//     Safari だけの崩れはここでは見つからない。
//   ★page.route を使わない・DB は読みも書きもしない・固定の待ちを置かない・住所は道（pathname）だけを比べる。
//   残す物（K-65 の決まり・名前に「統合テスト」）：人 1 人・会社 1 つ・チケット 1 枚。2 本目は 1 本目の人を使う（1 本目が落ちた回だけ自分で登録する）。
//   2 本目は同じ人がスマホでログインする（口は端末が替わったログインを切る・D-128.120）。認証アプリの鍵の字はその回の中だけで持ち、どこにも書き出さない。行 ID は 11_tickets/K-2065.md の表と 1 対 1
import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { loginWithTwoFactor } from "./_lib/auth-steps";
import {
  bottomTabs,
  dock,
  dockClose,
  dockTabs,
  dockTrigger,
  expectDockClosed,
  expectDockOpen,
  goBySideMenu,
  goLink,
  menuSheet,
  sideMenu,
} from "./_lib/dock-steps";
import { signUpAndEnter } from "./_lib/enter-steps";
import { WEB } from "./_lib/site";
import { createTicket, h1, pathOf, person, type Person } from "./_lib/steps";

interface Held {
  me: Person;
  secret: string;
  ticket: string;
  title: string;
}
const PHONE = { width: 390, height: 844 };
const contexts: { close: () => Promise<void> }[] = [];
let held: Held | null = null;

test.afterAll(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close()));
});

async function device(browser: Browser, options: BrowserContextOptions): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: WEB, timezoneId: "Asia/Tokyo", ...options });
  contexts.push(ctx);
  return ctx.newPage();
}

/** 広い画面で登録して入り、チケットを 1 枚作る。その人とチケットを次の試験に渡す */
async function enterWithTicket(browser: Browser): Promise<{ page: Page; mine: Held }> {
  const page = await device(browser, { viewport: { width: 1440, height: 1000 } });
  const me = person("外枠");
  const title = `外枠を確かめる 統合テスト ${Date.now().toString(36)}`;
  const { status, totpSecret } = await signUpAndEnter(page, me);
  expect(status, "登録の口が受ける（201）").toBe(201);
  const ticket = await createTicket(page, me, title, {
    purpose: "外枠のパネルを確かめる",
    done: "画面を移っても続く",
    todo: "開いて閉じる",
  });
  const mine = { me, secret: totpSecret, ticket, title };
  held = mine;
  return { page, mine };
}

test("K2065-STG-01 広い画面の右のパネル：閉じて始まる → 引き金で開く → 左のメニューで画面を移っても開いたまま → 選んだタブも戻る → 読み直しても続く → 閉じると、移っても読み直しても閉じたまま", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const { page, mine } = await enterWithTicket(browser);
  const detail = `/tickets/${mine.ticket}`;
  await expectDockClosed(page, "作ったばかりのチケット");
  await expect(dockTrigger(page)).toHaveAttribute("aria-expanded", "false");

  await dockTrigger(page).click();
  await expectDockOpen(page, "引き金を押した後");
  const talk = dockTabs(page).getByRole("button", { name: /^やり取り/ });
  await expect(dockTabs(page).getByRole("button"), "詳細のパネルはタブが 2 つ").toHaveCount(2);
  await expect(dockTabs(page).getByRole("button", { name: /のAI$/ })).toHaveAttribute("aria-current", "true");
  await talk.click();
  await expect(talk).toHaveAttribute("aria-current", "true");

  for (const [label, path] of [
    ["承認待ち", "/approvals"],
    ["ナレッジ", "/knowledge"],
    ["チケット", "/tickets"],
  ] as const) {
    await goBySideMenu(page, label, path);
    await expectDockOpen(page, `「${label}」へ移った後`);
    await expect(dockTabs(page), `「${label}」のパネルにタブは無い`).toHaveCount(0);
    await expect(dock(page).getByRole("heading", { level: 2, name: /のAI$/ })).toBeVisible();
  }

  expect((await page.goto(detail))?.status(), "チケットを開き直す").toBe(200);
  await expect(h1(page, mine.title)).toBeVisible();
  await expectDockOpen(page, "開き直した後");
  await expect(talk, "最後に選んだタブに戻る").toHaveAttribute("aria-current", "true");

  await dockClose(page).click();
  await expectDockClosed(page, "閉じた後");
  await expect(dockTrigger(page), "焦点は引き金に戻る").toBeFocused();
  await goBySideMenu(page, "承認待ち", "/approvals");
  await expectDockClosed(page, "閉じて移った後");
  await page.reload();
  await expectDockClosed(page, "閉じて読み直した後");
});

test("K2065-STG-02 スマホの幅とタッチ（Chromium の端末のまね）：下のタブで移る → メニューから移ると引き出しが閉じる → パネルは幅いっぱいに開いて本文は触れない → 閉じる・下のタブで閉じる。横にはみ出さない", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const mine = held ?? (await enterWithTicket(browser)).mine;
  const page = await device(browser, {
    userAgent: devices["iPhone 14"]!.userAgent,
    viewport: PHONE,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  await loginWithTwoFactor(page, mine.me, mine.secret);
  const main = page.locator("main#k-main");
  const fits = async (where: string): Promise<void> => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, `${where}：横にはみ出さない`).toBeLessThanOrEqual(PHONE.width);
  };

  expect((await page.goto("/tickets"))?.status(), "入った状態で一覧が開く").toBe(200);
  const tabs = bottomTabs(page);
  await expect(goLink(tabs, "チケット")).toHaveAttribute("aria-current", "page");
  await expect(sideMenu(page), "左のメニューは出ない").toBeHidden();
  await expect(tabs.getByRole("button", { name: "チケットを作る", exact: true })).toBeVisible();
  await expectDockClosed(page, "スマホの一覧");
  await fits("一覧");

  await goLink(tabs, "承認").tap();
  await expect.poll(() => pathOf(page), "下のタブで承認待ちへ移る").toBe("/approvals");
  await expect(goLink(tabs, "承認")).toHaveAttribute("aria-current", "page");
  await fits("承認待ち");

  const more = tabs.getByRole("button", { name: "メニュー", exact: true });
  await more.tap();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await goLink(menuSheet(page), "ナレッジ").tap();
  await expect.poll(() => pathOf(page), "メニューからナレッジへ移る").toBe("/knowledge");
  await expect(menuSheet(page), "移るとメニューは閉じる").toHaveCount(0);
  await fits("ナレッジ");

  expect((await page.goto(`/tickets/${mine.ticket}`))?.status()).toBe(200);
  await expect(h1(page, mine.title)).toBeVisible();
  await expectDockClosed(page, "スマホのチケット");
  await fits("チケット");
  await dockTrigger(page).tap();
  await expectDockOpen(page, "スマホで引き金を押した後");
  await expect
    .poll(
      async () => {
        const box = await dock(page).boundingBox();
        return box && [Math.round(box.x), Math.round(box.width)];
      },
      { message: "パネルは画面の幅いっぱい" },
    )
    .toEqual([0, PHONE.width]);
  await expect(main, "後ろの本文は触れない").toHaveAttribute("inert", /.*/);
  await fits("パネル");
  await dockClose(page).tap();
  await expectDockClosed(page, "スマホで閉じた後");
  await expect(main).not.toHaveAttribute("inert", /.*/);

  await dockTrigger(page).tap();
  await expectDockOpen(page, "もう一度開いた後");
  await goLink(tabs, "チケット").tap();
  await expect.poll(() => pathOf(page), "開いたまま下のタブで一覧へ移る").toBe("/tickets");
  await expectDockClosed(page, "画面を移った後");
  await expect(main).not.toHaveAttribute("inert", /.*/);
});
