// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」のうち、「AI と話す」（/ai/talk）と「スレッド」（/ai/thread）の試験（実 Chrome）。
//   行 K2060-UI-001・006（11_tickets/K-2060.md）。006 は、読み直せない・見られない・もう無い・もう一度・PC がまだの時の道。
//   2 つの場所で同じ欄が同じに動く事と、古い行を上の端で読む時に見ている所が跳ばない事を見る。
//   口は網の手前で差し替える（clone-thread-mock.ts・talk-mock.ts）。場所ごとの細かい働きは k762・k2015・k2031・k2057 が見る。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { C1, TCONV, composerOf, mockThread, openThread, threadView, type ThreadMock } from "./clone-thread-mock";
import { POSTS, cut, err, overflowX } from "./room-mock";
import { JOB, at, msgOf, view, working } from "./talk-mock";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";

interface Place {
  name: string;
  path: string;
  says: (m: ThreadMock) => unknown[];
  answer: (o: Record<string, unknown>) => Record<string, unknown>;
}
const PLACES: readonly Place[] = [
  { name: "AI と話す", path: `/ai/talk?c=${C1}`, says: (m) => m.talk.says.map((s) => s.body), answer: (o) => view(o) },
  { name: "スレッド", path: `/ai/thread?c=${TCONV}`, says: (m) => m.ticketSays, answer: (o) => threadView(o) },
];
const flow = (p: Page) => p.getByRole("group", { name: "会話の流れ", exact: true });
const rows = (p: Page) => p.locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
const button = (p: Page, name: string) => p.locator(".k-aitalk").getByRole("button", { name, exact: true });
const serve = (m: ThreadMock, place: Place, o: Record<string, unknown>) => {
  m.talk.on.view = () => ({ status: 200, body: { data: place.answer(o) } });
};
const lines = (word: string, n: number, hhmm: string) =>
  Array.from({ length: n }, (_, i) =>
    msgOf({ who: i % 2 ? "ai" : "me", at: at(0, hhmm), text: `${word} ${i + 1} 行目の言葉です` }),
  );

for (const place of PLACES) {
  test(`K2060-UI-001 ${place.name}：Shift＋Enter は改行・Enter で送る。書く欄は 1 つで、使えない「添付」「許可」は並ばない`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    await openThread(page, place.path);
    await expect(page.locator(".k-aitalk textarea")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /添付|^許可/ })).toHaveCount(0);
    const box = composerOf(page);
    await box.fill("1 行目");
    await box.press("Shift+Enter");
    await box.pressSequentially("2 行目");
    await expect(box).toHaveValue("1 行目\n2 行目");
    expect(place.says(m)).toEqual([]);
    await box.press("Enter");
    await expect.poll(() => place.says(m)).toEqual([{ text: "1 行目\n2 行目" }]);
    await expect(box).toHaveValue("");
  });

  test(`K2060-UI-001 ${place.name}：考えている間は積み石（くるくるは出ない）と経った時間、書き始めると途中の字が出て積み石は消える`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { running_job_id: JOB, work: working() });
    await openThread(page, place.path);
    const work = page.locator(".k-aitalk-work");
    await expect(work.locator(".k-aitalk-work-text")).toHaveText("考えています…（EG-124 の見積を確かめています）");
    await expect(work.locator(".k-brand-loading")).toHaveCount(1);
    await expect(work.locator("time")).toHaveText(/^\d+秒$/);
    await expect(flow(page).locator(".k-spin")).toHaveCount(0);
    await expect(button(page, "止める")).toBeEnabled();

    const partial = "先に出すのがよさそうです。理由は";
    serve(m, place, { running_job_id: JOB, work: working({ partial }) });
    await page.reload();
    await expect(page.locator(".k-aitalk-reply[data-live]")).toHaveText(`${partial}…`);
    await expect(work).toHaveCount(0);
  });

  test(`K2060-UI-001 ${place.name}：上の端まで送ると古い行を読み、足した後も見ていた行は動かない。読むのは 1 回`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { messages: lines("今", 40, "10:00"), has_more: true });
    // 同じ日の古い行（日の見出しが上へ移る形）
    m.talk.on.older = () => ({ status: 200, body: { data: lines("前", 30, "08:00"), meta: { limit: 50 } } });
    let asked = 0;
    let open = () => {};
    const gate = new Promise<void>((r) => (open = r));
    await page.route(/\/api\/v1\/conversations\/[^/]+\/messages(\?.*)?$/, async (route, req) => {
      if (req.method() === "GET") {
        asked += 1;
        await gate;
      }
      await route.fallback();
    });
    await openThread(page, place.path);
    await expect(rows(page)).toHaveCount(40);
    await expect(rows(page).last(), "開いた時は新しい行").toBeInViewport();
    expect(asked, "開いただけでは読まない").toBe(0);

    await flow(page).hover();
    await page.mouse.wheel(0, -20_000);
    await expect.poll(() => asked).toBe(1);
    const mark = rows(page).filter({ hasText: "今 1 行目の言葉です" });
    await expect.poll(() => flow(page).evaluate((e) => e.scrollTop)).toBe(0);
    const before = (await mark.boundingBox())!.y;
    open();
    await expect(rows(page)).toHaveCount(70);
    await expect
      .poll(async () => Math.abs((await mark.boundingBox())!.y - before), "見ていた行は動かない")
      .toBeLessThanOrEqual(2);
    await expect(button(page, "前のやりとりを読む")).toHaveCount(0);
    await expect.poll(() => asked).toBe(1);
  });

  test(`K2060-UI-001 ${place.name}：古い行はボタンでも読める。読めなかった時は、ボタンがそう言い、押すと読み直す`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { has_more: true });
    m.talk.on.older = () => err(503, "E-PAGE-003");
    await openThread(page, place.path);
    const had = await rows(page).count();
    await button(page, "前のやりとりを読む").click();
    const again = button(page, "読めませんでした。もう一度読む");
    await expect(again).toBeVisible();
    // 読めなかった後は、上へ送っても勝手に読み直さない
    const n = m.talk.olders.length;
    await flow(page).hover();
    await page.mouse.wheel(0, -500);
    await expect(again).toBeVisible();
    await expect.poll(() => m.talk.olders.length).toBe(n);
    m.talk.on.older = () => ({ status: 200, body: { data: lines("前", 2, "08:00"), meta: { limit: 50 } } });
    await again.click();
    await expect(rows(page)).toHaveCount(had + 2);
    await expect(again).toHaveCount(0);
  });

  test(`K2060-UI-001 ${place.name}：幅 1440・375 と背の低い窓で、書く欄は会話のどこを見ていても画面の中に残り、横にはみ出さない`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { messages: lines("今", 40, "10:00") });
    for (const [width, height] of [
      [1440, 900],
      [375, 812],
    ] as const) {
      await openThread(page, place.path, width);
      await page.setViewportSize({ width, height });
      for (const top of [true, false]) {
        await flow(page).evaluate((e, t) => e.scrollTo(0, t ? 0 : e.scrollHeight), top);
        await expect(page.locator(".k-aitalk-box"), `幅 ${width}`).toBeInViewport({ ratio: 1 });
      }
      expect(await overflowX(page), `幅 ${width}`).toBeLessThanOrEqual(0);
    }
    // 背の低い窓は頁が流れる。会話の箱がつぶれず、送れば書く欄に届く
    await page.setViewportSize({ width: 1024, height: 440 });
    await expect.poll(async () => (await flow(page).boundingBox())!.height).toBeGreaterThan(80);
    await page.locator(".k-aitalk-box").scrollIntoViewIfNeeded();
    await expect(composerOf(page)).toBeInViewport();
  });
}

test("K2060-UI-001 始める前：例を押すとその言葉で会話が始まる。書きかけの字は消えない", async ({ page }) => {
  const m = await mockThread(page);
  await openThread(page, "/ai/talk?new=1");
  await expect(page.getByRole("heading", { level: 2, name: "何から始めますか", exact: true })).toBeVisible();
  await composerOf(page).fill("書きかけ");
  await button(page, "今週の段取りを一緒に考えて").click();
  await expect.poll(() => m.talk.says.map((s) => s.body)).toEqual([{ text: "今週の段取りを一緒に考えて" }]);
  await expect(composerOf(page)).toHaveValue("書きかけ");
});

/** 会話の中（返事の下）と、書く欄の上（知らせ）で分けて押す */
const inRows = (p: Page, name: string) => p.locator(".k-aitalk-rows").getByRole("button", { name, exact: true });
const inFoot = (p: Page, name: string) => p.locator(".k-aitalk-foot").getByRole("button", { name, exact: true });
const TWO = () => [
  msgOf({ who: "me", at: at(0, "10:00"), text: "金額を確かめて" }),
  msgOf({ who: "ai", at: at(0, "10:01"), text: "確かめました" }),
];

for (const place of PLACES) {
  test(`K2060-UI-006 ${place.name}：読み直しが落ちても、会話と書く欄は残る。書く欄の上の［もう一度］で読み直すと知らせが消える`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { messages: TWO() });
    await openThread(page, place.path);
    await expect(rows(page)).toHaveCount(2);
    // 送った後の読み直しを落とす
    m.talk.on.view = () => err(503, "E-PAGE-003");
    await composerOf(page).fill("続きをお願い");
    await composerOf(page).press("Enter");
    await expect(page.locator(".k-aitalk-foot")).toContainText("読み直せませんでした");
    await expect(rows(page)).toHaveCount(2);
    await expect(composerOf(page)).toBeEnabled();
    await expect(page.locator('.k-aitalk-start-box[role="alert"]')).toHaveCount(0);
    const again = inFoot(page, "もう一度");
    await expect(again).toBeVisible();
    serve(m, place, { messages: [...TWO(), msgOf({ who: "me", at: at(0, "10:02"), text: "続きをお願い" })] });
    await again.click();
    await expect(rows(page)).toHaveCount(3);
    await expect(page.locator(".k-aitalk-foot")).not.toContainText("読み直せませんでした");
  });

  test(`K2060-UI-006 ${place.name}：見る権限が無い（403）は「この会話は見られません」で、もう一度読むは出ない。もう無い（404）は［新しく話す］で始められる`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    m.talk.on.view = () => err(403, "FORBIDDEN");
    await openThread(page, place.path);
    await expect(page.getByRole("heading", { name: "この会話は見られません", exact: true })).toBeVisible();
    await expect(button(page, "もう一度読む")).toHaveCount(0);
    await expect(page.locator(".k-aitalk textarea")).toHaveCount(0);
    m.talk.on.view = () => err(404, "NOT_FOUND");
    await page.reload();
    await expect(page.getByRole("heading", { name: "この会話はありません", exact: true })).toBeVisible();
    await button(page, "新しく話す").click();
    await expectArrived(page, /[?&]new=1/);
    await expect(composerOf(page)).toBeEnabled();
  });

  test(`K2060-UI-006 ${place.name}：送る時に通信が切れたら、書く欄の上でそう言い、書いた字は残る。つながれば同じ字で送れる`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { messages: TWO() });
    await openThread(page, place.path);
    await page.route(POSTS, cut);
    await composerOf(page).fill("届かない言葉");
    await button(page, "送る").click();
    await expect(page.locator(".k-aitalk")).toContainText("送れませんでした");
    await expect(composerOf(page)).toHaveValue("届かない言葉");
    await page.unroute(POSTS, cut);
    await button(page, "送る").click();
    await expect.poll(() => place.says(m)).toEqual([{ text: "届かない言葉" }]);
    await expect(page.locator(".k-aitalk")).not.toContainText("送れませんでした");
  });

  test(`K2060-UI-006 ${place.name}：返事の［もう一度］は、その前の自分の言葉を同じ言葉で 1 回言う。書きかけの字は消えない`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    serve(m, place, { messages: TWO() });
    await openThread(page, place.path);
    await composerOf(page).fill("書きかけ");
    await inRows(page, "もう一度").click();
    await expect.poll(() => place.says(m)).toEqual([{ text: "金額を確かめて" }]);
    await expect(composerOf(page)).toHaveValue("書きかけ");
  });
}

test("K2060-UI-006 幅 375・PC がまだで ChatGPT と連携済み：案内の［ChatGPT で話す］を押すと、書く欄が開いて ChatGPT に送れる", async ({
  page,
}) => {
  const m = await mockThread(page, { pc: "none" });
  await page.route(/\/api\/v1\/me\/ai-links$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { available: { chatgpt: true }, items: [{ provider: "chatgpt", state: "linked" }] },
      }),
    }),
  );
  await openThread(page, "/ai/talk?new=1", 375);
  await expectDisabled(composerOf(page));
  await expect(page.locator(".k-aitalk-foot")).toContainText("ChatGPT に替えると、PC が無くても話せます");
  await inFoot(page, "ChatGPT で話す").click();
  await expect(composerOf(page)).toBeEnabled();
  await expect(inFoot(page, "ChatGPT で話す")).toHaveCount(0);
  await composerOf(page).fill("PC なしで話す");
  await button(page, "送る").click();
  await expect.poll(() => m.talk.says.map((s) => s.body)).toEqual([{ text: "PC なしで話す", provider: "chatgpt" }]);
  await expect.poll(() => overflowX(page)).toBeLessThanOrEqual(0);
});
