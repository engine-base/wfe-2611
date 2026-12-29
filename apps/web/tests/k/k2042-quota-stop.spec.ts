// K-2042「AI の枠を使い切った時の動き」の画面の試験（実 Chrome）。行 ID（K2042-UI-…）は 11_tickets/K-2042.md の表と 1 対 1。
//   口は網の手前で差し替える（会話 talk-mock・チケット ticket-talk-mock・作る画面 create-talk-mock・AI の動かし方 k2024-kit）。口そのものの断りは API の試験が持つ。
//   固定の待ちは使わない（移りは expectArrived、回数は expect.poll）。
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { openTicket } from "../features/F5/approve-complete.harness";
import { openCreate } from "./create-mock";
import { chatBox, chatSend, chatSide, howAi, mockCreateTalk } from "./create-talk-mock";
import { openAt } from "./f10-kit";
import { BASE, MAN, PATH, SEC, bandBtn, bandOf, mock, saveBtn, used } from "./k2024-kit";
import { cloneMe, openRoom } from "./room-mock";
import { composer, mockTalk, thread, view } from "./talk-mock";
import { showDock } from "../_lib/dock";
import { TICKET, aiRegion, mockTicketTalk, panelBox, session } from "./ticket-talk-mock";

const ADMIN = "/settings/llm?from=quota";
const MEMBER = "/account/ai-link?from=quota";
const AT_ADMIN = /\/settings\/llm\?from=quota$/;
const AT_MEMBER = /\/account\/ai-link\?from=quota$/;
const WORDS = "来月の段取りの続きを頼みたい";
const MEMBER_NOTE = "今月の会社の AI の枠を使い切ったので、続けるには自分の AI をつないでください";
const ADMIN_TITLE = "今月の会社の AI の枠を使い切って止まったので、使う AI をここで選び直してください";
const over = (href: string) => ({ status: 409, body: { error: "conflict", code: "E-LIM-004", href } });
/** PC が無く、会社の枠を使い切っている人の頭 */
const overMe = () => ({
  status: 200,
  body: { data: { ...cloneMe("none"), pc: { state: "none", label: null, managed_over: true } } },
});
/** 移った先の 2 つの画面が読む口の答え（外枠の作り物は知らない口に空の並びを返すので、形の合う物を足す） */
const places = async (page: Page) => {
  const answer = (path: string, data: unknown) =>
    page.route(`**/api/v1/${path}`, (route) =>
      route.request().method() === "GET" ? route.fulfill({ json: { data } }) : route.fallback(),
    );
  await answer("me/ai-links", { available: { chatgpt: true }, items: [] });
  await answer("llm-routes", BASE);
};
// K-2060：書く欄は共通の部品 AiTalk（.k-aitalk-box）
const send = (p: Page) => p.locator(".k-aitalk-box").getByRole("button", { name: "送る", exact: true });

test("K2042-UI-001 分身との会話（管理者でない人・PC なし・枠切れ）：書く欄は開いたまま。送ると 1 回だけ自分の AI との連携へ移り、頭に来た訳が 1 文。戻ると書いた字が欄に戻る", async ({
  page,
}) => {
  const t = await mockTalk(page, { pc: "none" });
  await places(page);
  t.room.on.me = overMe;
  t.on.say = () => over(MEMBER);
  await openRoom(page, "/ai/talk");
  await expect(page.locator(".k-room-pc")).toHaveCount(0);
  await composer(page).fill(WORDS);
  await send(page).click();
  await expectArrived(page, AT_MEMBER);
  await expect(page.locator(".k-callout").filter({ hasText: MEMBER_NOTE })).toHaveCount(1);
  await expect.poll(() => t.says.length).toBe(1);

  // 戻る：字は残っている。押すまでは、また移されない
  await page.goBack();
  await expectArrived(page, /\/ai\/talk/);
  await expect(composer(page)).toHaveValue(WORDS);
  await expect.poll(() => t.says.length).toBe(1);
  // 戻すのは 1 回だけ（読み直すと空）
  await page.reload();
  await expect(composer(page)).toHaveValue("");
});

test("K2042-UI-002 チケットの会話（管理者）：送ると AI の動かし方へ移る。戻って開き直すと書いた字が欄に戻る", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await places(page);
  t.on.say = () => over(ADMIN);
  await openTicket(page);
  await showDock(page, "ai");
  await panelBox(page).fill(WORDS);
  await aiRegion(page).getByRole("button", { name: "送る", exact: true }).click();
  await expectArrived(page, AT_ADMIN);
  await expect.poll(() => t.says.length).toBe(1);
  await page.goBack();
  await expectArrived(page, /\/tickets\//);
  await showDock(page, "ai");
  await expect(panelBox(page)).toHaveValue(WORDS);
  await expect.poll(() => t.says.length).toBe(1);
});

test("K2042-UI-003 作る画面の会話：左の欄の書きかけを下書きに残してから移り、残した事を知らせる", async ({ page }) => {
  const t = await mockCreateTalk(page);
  await places(page);
  t.on.say = () => over(ADMIN);
  await openCreate(page);
  await howAi(page).click();
  await expect(chatSide(page)).toBeVisible();
  await page.getByRole("textbox", { name: /^題名/ }).fill("来週の定例の議事録をまとめる");
  await chatBox(page).fill(WORDS);
  await chatSend(page).click();
  await expectArrived(page, AT_ADMIN);
  await expect.poll(() => t.create.draftSaves.length).toBeGreaterThan(0);
  await expect.poll(() => JSON.stringify(t.create.draftSaves.at(-1))).toContain("来週の定例の議事録をまとめる");
  await expect.poll(() => t.says.length).toBe(1);
});

test("K2042-UI-004 AI に任せる：枠切れの断りで、押した時の 1 回だけ移る", async ({ page }) => {
  await mockTicketTalk(page, { band: { stage: "doing", can_delegate: true } });
  await places(page);
  let asked = 0;
  await page.route(`**/api/v1/tickets/${TICKET}/delegate`, async (route: Route, req: Request) => {
    if (req.method() !== "POST") return route.fallback();
    asked += 1;
    const r = over(MEMBER);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await openTicket(page);
  await page.getByRole("button", { name: "AI に任せる", exact: true }).click();
  await expectArrived(page, AT_MEMBER);
  await expect.poll(() => asked).toBe(1);
});

test("K2042-UI-005 自分のサブスクの枠切れ：会話は移らず、「〇〇 の枠を使い切ったので止まりました」と戻る時刻だけを出す。書く欄は使える", async ({
  page,
}) => {
  const t = await mockTalk(page);
  t.on.view = () => ({
    status: 200,
    body: {
      data: view({
        stopped: {
          job_id: "0193c5a0-0000-7000-8000-0000000b0042",
          reason: "Claude の 5 時間の枠を使い切ったので止まりました。18:40 に戻ります",
        },
      }),
    },
  });
  await openRoom(page, "/ai/talk");
  await expect(thread(page)).toBeVisible();
  const band = page.locator(".k-callout").filter({ hasText: "Claude の 5 時間の枠を使い切ったので止まりました" });
  await expect(band).toHaveCount(1);
  await expect(band).toContainText("18:40 に戻ります");
  await expect(composer(page)).toBeEnabled();
  expect(new URL(page.url()).pathname).toBe("/ai/talk");
});

test("K2042-UI-006 移った先（管理者・AI の動かし方）：頭の帯の題が来た訳の 1 文・押す物は「Bridge に戻す」だけ・道を選んで保存できる。ふつうに開いた時は来た訳を出さない", async ({
  page,
}) => {
  const owner = await signupViaApi("株式会社ENGINE BASE");
  await mock(page, used({ ...BASE, default_route: "managed", overage_acknowledged: true }, 100 * MAN, 100 * MAN));
  await openAt(page, owner.token, `${PATH}?from=quota`);
  await expect(bandOf(page, ADMIN_TITLE)).toHaveCount(1);
  await expect(bandBtn(page, "Bridge に戻す")).toBeEnabled();
  await expect(page.locator(SEC)).not.toContainText("従量");
  await expect(saveBtn(page)).toBeEnabled();
  await page.goto(PATH);
  await expect(saveBtn(page)).toBeEnabled();
  await expect(bandOf(page, ADMIN_TITLE)).toHaveCount(0);
});

for (const width of [320, 375, 430, 1280])
  test(`K2042-UI-007 幅 ${width}：来た訳の帯が出た 2 つの画面とも、横にはみ出さない`, async ({ page }) => {
    const owner = await signupViaApi("株式会社ENGINE BASE");
    await mock(page, used({ ...BASE, default_route: "managed" }, 100 * MAN, 100 * MAN));
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await openAt(page, owner.token, ADMIN, width);
    await expect(bandOf(page, ADMIN_TITLE)).toHaveCount(1);
    expect(await wide()).toBeLessThanOrEqual(0);
    await openAt(page, owner.token, MEMBER, width);
    await expect(page.locator(".k-callout").filter({ hasText: MEMBER_NOTE })).toHaveCount(1);
    expect(await wide()).toBeLessThanOrEqual(0);
  });
