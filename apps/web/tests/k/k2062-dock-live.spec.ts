// K-2062「AI の右のパネルを本体の全画面につなぐ」の画面の試験（実 Chrome）。
//   どの画面でも同じ右のパネル（#k-ai-dock）が、「話す」と同じ自分の AI との会話 1 本を出す事を、画面をまたいで見る。
//   口は網の手前で差し替える（ticket-talk-mock.ts・thread-mock.ts・create-talk-mock.ts）。1 つの画面の中の細かい動きは k764・k767・k392、
//   下絵との突き合わせは K764-UI-017・018 と K767-UI-021 が見る。固定の待ちは使わない。行 ID は 11_tickets/K-2062.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import {
  dock,
  dockAiTab,
  dockBox,
  dockClose,
  dockCount,
  dockTabs,
  dockTalk,
  dockTalkTab,
  dockTrigger,
  showDock,
  DOCK_KEY,
} from "../_lib/dock";
import { expectArrived } from "../_lib/arrive";
import { welcomeSeenState } from "../_lib/welcome-seen";
import { openQueue, openTicket, rowOf } from "../features/F5/approve-complete.harness";
import { openCreate } from "./create-mock";
import { chatBox, chatSide, howAi, mockCreateTalk } from "./create-talk-mock";
import { overflowX } from "./room-mock";
import { shellReply } from "./shell-answer";
import { mockThread } from "./thread-mock";
import { SEEING, TCONV, TICKET, mockTicketTalk, session, type TicketTalkMock } from "./ticket-talk-mock";

const TITLE = "11 月分の請求書を送る";
const DRAFT = "この続きを、あとで聞く";
const bubbles = (page: Page) => page.locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
const seeing = (page: Page) => dockTalk(page).locator(".k-aitalk-seeing");
const send = (page: Page) => dockTalk(page).getByRole("button", { name: "送る", exact: true });
const calls = (t: TicketTalkMock): number => t.lists + t.reads + t.streams.length + t.creates + t.says.length;

/** 承認待ちの一覧から、行の題名を押してチケットの詳細へ移る（読み込み直さない） */
async function toTicket(page: Page): Promise<void> {
  await rowOf(page, TITLE).getByRole("link", { name: TITLE, exact: true }).click();
  await expectArrived(page, new RegExp(`/tickets/${TICKET}$`));
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
}

test("K2062-UI-001 閉じている間は会話の口を 1 本も呼ばない：一覧を開いても、チケットへ移っても 0 回。引き金を押すと一覧 1 回と会話 1 回。閉じて別の画面へ移っても増えない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openQueue(page);
  await expect(dockTrigger(page)).toHaveCount(1);
  await expect(dockTrigger(page)).toHaveAccessibleName("高本のAIを開く");
  await expect(dock(page)).toBeHidden();
  await toTicket(page);
  await expect(dockTrigger(page)).toHaveCount(1);
  await expect(dock(page)).toBeHidden();
  expect(calls(t)).toBe(0);

  await dockTrigger(page).click();
  await expect(bubbles(page)).toHaveCount(2);
  await expect.poll(() => [t.lists, t.reads]).toEqual([1, 1]);
  await dockClose(page).click();
  await expect(dock(page)).toBeHidden();
  await page.goBack();
  await expect(rowOf(page, TITLE)).toBeVisible();
  await expect.poll(() => [t.lists, t.reads]).toEqual([1, 1]);
});

test("K2062-UI-002 開くといちばん新しい会話が出て、画面を移っても会話と書きかけが続く。「広い画面で開く」で「話す」へ移ると、同じ会話と同じ書きかけが本文に出て、パネルは出ない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openQueue(page);
  await showDock(page, "ai");
  await expect(dock(page).getByRole("heading", { level: 2, name: "高本のAI", exact: true })).toBeVisible();
  await expect(bubbles(page)).toHaveCount(2);
  await dockBox(page).fill(DRAFT);

  await toTicket(page);
  await expect(dock(page)).toBeVisible();
  await expect(bubbles(page)).toHaveCount(2);
  await expect(dockBox(page)).toHaveValue(DRAFT);
  await expect.poll(() => t.lists, "選んだ会話のまま続ける（一覧を読み直さない）").toBe(1);

  await dock(page).getByRole("link", { name: "広い画面で開く", exact: true }).click();
  await expectArrived(page, new RegExp(`/ai/talk\\?c=${TCONV}$`));
  await expect(dock(page)).toHaveCount(0);
  await expect(bubbles(page)).toHaveCount(2);
  await expect(page.locator("#k-main").getByRole("textbox", { name: "高本のAI に話す", exact: true })).toHaveValue(
    DRAFT,
  );
  expect(t.says).toEqual([]);
});

test("K2062-UI-003 話すと seeing に今の画面が入る：一覧では画面の名前だけ・チケットでは番号と題名とチケットの id。× で外すと seeing は入らず、画面を移ると札が戻る", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openQueue(page);
  await showDock(page, "ai");
  await expect(bubbles(page)).toHaveCount(2);
  await expect(seeing(page)).toHaveText("見ている：承認待ち");
  await dockBox(page).fill("急ぐのはどれ？");
  await send(page).click();
  await expect.poll(() => t.says).toEqual([{ text: "急ぐのはどれ？", seeing: { label: "承認待ち" } }]);
  await expect(dockBox(page)).toHaveValue("");

  await seeing(page).getByRole("button").click();
  await expect(seeing(page)).toHaveCount(0);
  await dockBox(page).fill("別の話です");
  await send(page).click();
  await expect.poll(() => t.says.at(1)).toEqual({ text: "別の話です" });
  await expect(dockBox(page)).toHaveValue("");

  await toTicket(page);
  await expect(seeing(page)).toHaveText(`見ている：${SEEING.label}`);
  await dockBox(page).fill("これを進めて");
  await send(page).click();
  await expect.poll(() => t.says.at(2)).toEqual({ text: "これを進めて", seeing: SEEING });
  await expect.poll(() => t.says.length).toBe(3);
});

test("K2062-UI-004 チケットの詳細だけ「やり取り」のタブが足される：新着の数が出て、押すと書き込みが見えて最後に開いた時刻を 1 回書く。見ていない間は書かない。一覧へ戻るとタブは無くなる", async ({
  page,
}) => {
  const t = await mockThread(page, { meta: { new_count: 1 } });
  await openQueue(page);
  await showDock(page, "ai");
  await expect(dockTabs(page)).toHaveCount(0);
  await toTicket(page);
  await expect(dockTabs(page).getByRole("button")).toHaveCount(2);
  await expect(dockAiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(dockCount(page)).toHaveText("1");
  await expect(dockCount(page)).toHaveAttribute("aria-label", "まだ読んでいない書き込み 1 件");
  expect(t.seen).toBe(0);

  await dockTalkTab(page).click();
  await expect(dockTalkTab(page)).toHaveAttribute("aria-current", "true");
  await expect(dock(page).getByRole("feed", { name: "やり取り" })).toBeVisible();
  await expect(dockTalk(page)).toBeHidden();
  await expect.poll(() => t.seen).toBe(1);

  await page.goBack();
  await expect(rowOf(page, TITLE)).toBeVisible();
  await expect(dock(page)).toBeVisible();
  await expect(dockTabs(page)).toHaveCount(0);
  await expect(dockTalk(page)).toBeVisible();
});

test("K2062-UI-005 作る画面で「AI と話して作る」を押すと、作る会話が右のパネルの中に出て道に how=ai が付く（自分の AI との会話は隠れる）。パネルを閉じると how=ai が外れる", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openCreate(page);
  await expect(dock(page)).toBeHidden();
  await howAi(page).click();
  await expectArrived(page, /[?&]how=ai/);
  await expect(dock(page)).toBeVisible();
  await expect(chatSide(page)).toHaveCount(1);
  await expect(dock(page).getByRole("region", { name: "AI との会話", exact: true })).toBeVisible();
  await expect(chatBox(page)).toBeVisible();
  // 書く欄が 2 つ見えることは無い（自分の AI との会話は描いたまま隠れてよい）
  await expect(dock(page).locator("textarea:visible")).toHaveCount(1);
  expect([t.starts, t.says.length]).toEqual([0, 0]);
  await dockClose(page).click();
  await expect(dock(page)).toBeHidden();
  await expect(page).not.toHaveURL(/how=ai/);
});

test("K2062-UI-006 スマホ（390）：閉じて始まり、押すと画面の幅いっぱいに出て下の本文は触れない。× で本文に戻り、焦点は引き金へ。画面を移ると閉じている", async ({
  page,
}) => {
  await mockTicketTalk(page, { session: session() });
  await openTicket(page, 390);
  const main = page.locator("main#k-main");
  await expect(dockTrigger(page)).toBeVisible();
  await expect(dock(page)).toBeHidden();
  await dockTrigger(page).click();
  await expect(bubbles(page)).toHaveCount(2);
  await expect
    .poll(async () => {
      const b = await dock(page).boundingBox();
      return b && [Math.round(b.x), Math.round(b.width)];
    })
    .toEqual([0, 390]);
  await expect(main).toHaveAttribute("inert", /.*/);
  expect(await overflowX(page)).toBe(0);
  await dockClose(page).click();
  await expect(dock(page)).toBeHidden();
  await expect(main).not.toHaveAttribute("inert", /.*/);
  await expect(dockTrigger(page)).toBeFocused();
  await dockTrigger(page).click();
  await expect(dock(page)).toBeVisible();
  await dock(page).getByRole("link", { name: "広い画面で開く", exact: true }).click();
  await expectArrived(page, /\/ai\/talk/);
  await expect(dock(page)).toHaveCount(0);
  await expect(main).not.toHaveAttribute("inert", /.*/);
});

test("K2062-UI-007 AI の部屋を開けない役（見るだけの人）には、引き金もパネルも出ず、会話の口も呼ばない。やり取りは本文の下で読める", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await page.route(/\/api\/v1\/shell$/, (route) => route.fulfill({ json: shellReply({ roleId: "viewer" }).body }));
  const shell = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/shell");
  await openTicket(page);
  await shell;
  await expect(page.locator(".k-subbar .k-ntop")).toBeVisible();
  await expect(dockTrigger(page)).toHaveCount(0);
  await expect(dock(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "やり取り", exact: true })).toHaveCount(1);
  expect(calls(t)).toBe(0);
});

test.describe("何も覚えていない人", () => {
  // 試験の保存状態から、右のパネルを閉じた覚えだけを外す（ようこその印と検索の段はそのまま）
  const seen = welcomeSeenState(process.env["BASE_URL"]);
  test.use({
    storageState: {
      ...seen,
      origins: seen.origins.map((o) => ({ ...o, localStorage: o.localStorage.filter((e) => e.name !== DOCK_KEY) })),
    },
  });

  test("K2062-UI-008 何も覚えていなければ、幅 1320 では開いて始まり、1319 では閉じて始まる。閉じた後は読み込み直しても閉じたまま", async ({
    page,
  }) => {
    await mockTicketTalk(page, { session: session() });
    await openQueue(page, 1319);
    await expect(dockTrigger(page)).toBeVisible();
    await expect(dock(page)).toBeHidden();
    await openQueue(page, 1320);
    await expect(dock(page)).toBeVisible();
    await expect(dockTrigger(page)).toBeHidden();
    await expect(bubbles(page)).toHaveCount(2);
    await dockClose(page).click();
    await expect(dock(page)).toBeHidden();
    await openQueue(page, 1320);
    await expect(dockTrigger(page)).toBeVisible();
    await expect(dock(page)).toBeHidden();
  });
});
