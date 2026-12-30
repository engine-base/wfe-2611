// K-2066「ファイルを付ける」の画面の試験：AI との会話の欄（AI と話す・スレッド・チケットの詳細の右・作る画面の右）とゲストの頁。
//   行 ID は 11_tickets/K-2066.md の表と 1 対 1。口は網の手前で差し替える。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs } from "../_lib/api";
import { dock, showDock } from "../_lib/dock";
import { openTicket } from "../features/F5/approve-complete.harness";
import { C1, TCONV, composerOf, mockThread, openThread, threadView } from "./clone-thread-mock";
import { openCreate } from "./create-mock";
import { chatBox, chatSide, howAi, mockCreateTalk } from "./create-talk-mock";
import { person } from "./credentials-mock";
import { btn, choose, file, fileId, mockFiles, opensFile, settled, talkPlus, viewOf } from "./files-mock";
import { at, msgOf, view } from "./talk-mock";
import { SEEING, aiRegion, mockTicketTalk, panelBox, session } from "./ticket-talk-mock";

const NAME = "請求書.pdf";
const WORDS = "この請求書を見て";
const IDS = [fileId(1)];
/** 付けて、言葉を書いて送る */
async function attachAndSend(page: Page, side: Page | Locator, box: Locator): Promise<void> {
  await choose(page, talkPlus(page, side), [file(NAME)]);
  await settled(side, NAME);
  await box.fill(WORDS);
  await btn(side, "送る").click();
}
const mine = () => [msgOf({ who: "me", at: at(0, "10:41"), text: WORDS, attachments: [viewOf(1, NAME)] })];

for (const [place, path] of [
  ["AI と話す", `/ai/talk?c=${C1}`],
  ["スレッド", `/ai/thread?c=${TCONV}`],
] as const) {
  test(`K2066-UI-010 ${place}：付けて送ると attachment_ids が届き、会話に付いて出て、読み直しても残り、押すと開く`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    const f = await mockFiles(page);
    await openThread(page, path);
    const side = page.locator(".k-aitalk");
    m.talk.on.view = () => ({
      status: 200,
      body: {
        data: path.startsWith("/ai/talk") ? view({ messages: mine() }) : threadView({ messages: mine() }),
      },
    });
    await attachAndSend(page, side, composerOf(page));
    await expect
      .poll(() => (path.startsWith("/ai/talk") ? m.talk.says[0]?.body : m.ticketSays[0]))
      .toMatchObject({ text: WORDS, attachment_ids: IDS });
    await expect(btn(side, `${NAME}を外す`), "書く欄の札は消える").toHaveCount(0);
    await page.reload();
    await opensFile(page, btn(side, `${NAME}を開く`), fileId(1));
    await expect.poll(() => f.opens).toEqual([`/api/v1/attachments/${fileId(1)}/file`]);
  });
}

test("K2066-UI-010 AI と話す：資料が無い送りには attachment_ids を入れない。送れなかった時は、付けた資料が欄に戻る", async ({
  page,
}) => {
  const m = await mockThread(page);
  await mockFiles(page);
  await openThread(page, `/ai/talk?c=${C1}`);
  const side = page.locator(".k-aitalk");
  const said = m.talk.on.say;
  m.talk.on.say = () => ({ status: 503, body: { error: "error", code: "E-PAGE-003" } });
  await attachAndSend(page, side, composerOf(page));
  await expect.poll(() => m.talk.says.length).toBe(1);
  await settled(side, NAME);
  m.talk.on.say = said;
  await btn(side, `${NAME}を外す`).click();
  await composerOf(page).fill("資料なしで送る");
  await btn(side, "送る").click();
  await expect.poll(() => m.talk.says.length).toBe(2);
  expect(m.talk.says[1]!.body).not.toHaveProperty("attachment_ids");
});

test("K2066-UI-011 チケットの詳細の右のパネル：付けて送ると、見ている物と attachment_ids が一緒に届く。会話の資料は押すと開く", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session({ messages: mine() }) });
  await mockFiles(page);
  await openTicket(page, 1440);
  await showDock(page, "ai");
  await expect(aiRegion(page)).toBeVisible();
  const side = dock(page);
  await opensFile(page, btn(side, `${NAME}を開く`), fileId(1));
  await attachAndSend(page, side, panelBox(page));
  await expect.poll(() => t.says[0]).toEqual({ text: WORDS, seeing: SEEING, attachment_ids: IDS });
});

test("K2066-UI-011 チケットを作る画面の右：付けて送ると、書きかけと attachment_ids が一緒に届く", async ({ page }) => {
  const t = await mockCreateTalk(page);
  await mockFiles(page);
  await openCreate(page);
  await howAi(page).click();
  const side = chatSide(page);
  await expect(side).toBeVisible();
  await attachAndSend(page, side, chatBox(page));
  await expect.poll(() => t.says[0]?.body).toMatchObject({ text: WORDS, attachment_ids: IDS });
  await expect.poll(() => t.says[0]?.body).toHaveProperty("draft");
});

// ---------------------------------------------------------------- ゲストの場所（本物の頁・ログインは本物の人）
const TID = "0193c5a0-0000-7000-8000-0000000d0001";
async function openGuest(page: Page): Promise<void> {
  await loginAs(page, (await person()).token);
  const me = {
    member_id: "11111111-0000-4000-8000-0000000000a1",
    tenant_id: "11111111-0000-4000-8000-0000000000a2",
    display_name: "山田 花子",
    role_id: null,
    role: "requester",
    scope_id: null,
  };
  const home = {
    group_name: "セイコー株式会社（ゲスト）",
    tenant_name: "ENGINE BASE",
    me: { name: "山田 花子", initial: "山" },
    first_visit: false,
    requests: [],
    tickets: [],
  };
  const work = {
    ticket: { id: TID, title: "請求書を送る", stage: "確認中", body: "本文", detail: "詳細", from_request: false },
    messages: [
      { id: "c1", side: "we", name: "高本さん", at: "10/30 17:50", text: "控えです", attachments: [viewOf(1, NAME)] },
    ],
  };
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, (route, req) => {
    const p = new URL(req.url()).pathname;
    const data =
      p === "/api/auth-ext/me" ? me : p === "/api/v1/portal" ? home : p === `/api/v1/portal/tickets/${TID}` ? work : [];
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
  });
}

test("K2066-UI-012 ゲスト：見せてもらった書き込みに付いた物が出て、ゲストの口から開く。付ける・外すは出ない。開けない時は知らせる", async ({
  page,
}) => {
  await openGuest(page);
  const f = await mockFiles(page);
  await page.goto(`/portal/tickets/${TID}`);
  await opensFile(page, btn(page, `${NAME}を開く`), fileId(1));
  await expect.poll(() => f.opens).toEqual([`/api/v1/portal/attachments/${fileId(1)}/file`]);
  await expect(btn(page, `${NAME}を外す`)).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  f.on.open = () => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
  await btn(page, `${NAME}を開く`).click();
  await expect(page.getByText("このファイルはもう開けません。消えたか、見る権限がありません")).toBeVisible();
});
