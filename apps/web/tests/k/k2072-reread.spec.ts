// K-2072：話した直後の読み直しが落ちても、人が［もう一度］を押さずに、読めるまで見に行って AI の返事と案が出る（実 Chrome）。
//   前は、作業中と分かっている間しか見に行かなかったので、最初の読みが落ちると返事が出ないままだった。口は網の手前で差し替える。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { C1, TCONV, composerOf, mockThread, openThread, threadView } from "./clone-thread-mock";
import { openCreate } from "./create-mock";
import {
  AI_LINE,
  CT_SAY,
  ME_LINE,
  chatBox,
  chatSend,
  chatSide,
  draftView,
  howAi,
  mockCreateTalk,
} from "./create-talk-mock";
import { err } from "./room-mock";
import { at, msgOf, sse, view } from "./talk-mock";

const REREAD = "読み直せませんでした";
/** 書く欄の上の知らせ。作る画面には、外枠の「AI と話す」と作る会話の 2 つが在るので、見る会話の中だけで探す */
const foot = (p: Page | Locator) => p.locator(".k-aitalk-foot");

for (const stream of ["使えない", "使える"] as const) {
  test(`K2072-UI-001 チケットを作る画面：言った後の最初の読みが落ちても、押さずに読み直して返事が出る（流れが${stream}時）`, async ({
    page,
  }) => {
    const t = await mockCreateTalk(page);
    t.on.stream = () => (stream === "使える" ? sse("ready") : null);
    t.on.view = () => err(503, "E-PAGE-003");
    await openCreate(page);
    await howAi(page).click();
    await chatBox(page).fill(CT_SAY);
    await chatSend(page).click();
    await expect(foot(chatSide(page))).toContainText(REREAD);
    t.on.view = () => ({
      status: 200,
      body: { data: draftView({ messages: [ME_LINE(), AI_LINE("案を作りました")] }) },
    });
    await expect(chatSide(page).locator('.k-aitalk-rows > li[data-kind="ai"]')).toHaveCount(1);
    await expect(foot(chatSide(page))).not.toContainText(REREAD);
  });
}

const PLACES = [
  { name: "AI と話す", path: `/ai/talk?c=${C1}`, answer: (o: Record<string, unknown>) => view(o) },
  { name: "スレッド", path: `/ai/thread?c=${TCONV}`, answer: (o: Record<string, unknown>) => threadView(o) },
];
for (const place of PLACES) {
  test(`K2072-UI-002 ${place.name}：言った後の読み直しが落ちても、押さずに読み直して返事が出る`, async ({ page }) => {
    const m = await mockThread(page);
    const had = [
      msgOf({ who: "me", at: at(0, "10:00"), text: "金額を確かめて" }),
      msgOf({ who: "ai", at: at(0, "10:01"), text: "確かめました" }),
    ];
    const serve = (messages: unknown[]) => {
      m.talk.on.view = () => ({ status: 200, body: { data: place.answer({ messages }) } });
    };
    const rows = page.locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
    serve(had);
    await openThread(page, place.path);
    await expect(rows).toHaveCount(2);
    m.talk.on.view = () => err(503, "E-PAGE-003");
    await composerOf(page).fill("続きをお願い");
    await composerOf(page).press("Enter");
    await expect(foot(page)).toContainText(REREAD);
    serve([
      ...had,
      msgOf({ who: "me", at: at(0, "10:02"), text: "続きをお願い" }),
      msgOf({ who: "ai", at: at(0, "10:03"), text: "続けました" }),
    ]);
    await expect(rows).toHaveCount(4);
    await expect(foot(page)).not.toContainText(REREAD);
  });
}
