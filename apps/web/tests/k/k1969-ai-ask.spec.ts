// K-1969「確認項目の『AI の案を出す』と、決定の小窓の AI の 2 つを、自分の AI との会話で使えるようにする」の画面の試験（実 Chrome・実装より先に積む）。
//   押すと会話が開き、書く欄に頼む文が入る。送るのは本人なので、押しただけでは言う口を呼ばない。
//   口は網の手前で差し替える（ticket-talk-mock・create-talk-mock・test-spec-mock・decisions-mock）。固定の待ちは使わない。
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { openTicket } from "../features/F5/approve-complete.harness";
import { openCreate } from "./create-mock";
import { chatBox, chatSide, mockCreateTalk } from "./create-talk-mock";
import { MSG_ID, TICKET, addBtn, addDialog, decisionsApi, openDetail, textBox } from "./decisions-mock";
import { cloneMe } from "./room-mock";
import { aiBtn, mockTestSpecs, openBtn } from "./test-spec-mock";
import { SUZU_W, meta, post as postItem } from "./thread-mock";
import { showDock } from "../_lib/dock";
import { SEEING, aiRegion, aiTab, mockTicketTalk, panel, panelBox } from "./ticket-talk-mock";

const SPECS_ASK =
  "このチケットの確認項目の案を出してください。終わったときに確かめることを、1 つずつ短い文で挙げてください。";
const SUZU_BODY = "10/19 の追加対応は先方の都合で無償にした件、反映が要るかもしれません。";
const NO_BAND = { stage: "doing", can_delegate: false, approval: null, run: null };

/** 決定の道具の上に、AI との会話の口（まだ話していない人）を足す。会話を作る口・言う口に来た数を数える */
async function withTalk(page: Page): Promise<{ says: number }> {
  const t = { says: 0 };
  const json = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(/\/api\/v1\/clones\/me$/, (r) => json(r, { data: cloneMe("live") }));
  await page.route(/\/api\/v1\/conversations(\/|\?|$)/, (r) => {
    if (r.request().method() === "POST") t.says++;
    return json(r, { data: [], meta: { limit: 30 } });
  });
  return t;
}

test("K1969-UI-001 詳細の「AI の案を出す」：AI のタブが開き、書く欄に頼む文が入って焦点が来る。押しただけでは言わず、［送る］で 1 回", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { band: NO_BAND });
  await mockTestSpecs(page, { ticket: TICKET });
  await openTicket(page);
  await openBtn(page).click();
  await aiBtn(page).click();
  await expect(aiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(panelBox(page)).toHaveValue(SPECS_ASK);
  await expect(panelBox(page)).toBeFocused();
  expect(t.says).toEqual([]);
  await aiRegion(page).getByRole("button", { name: "送る", exact: true }).click();
  await expect.poll(() => t.says).toEqual([{ text: SPECS_ASK, seeing: SEEING }]);
});

test("K1969-UI-002 書きかけがある：書いた字を消さず、その後ろに頼む文を足す", async ({ page }) => {
  await mockTicketTalk(page, { band: NO_BAND });
  await mockTestSpecs(page, { ticket: TICKET });
  await openTicket(page);
  await openBtn(page).click();
  await showDock(page, "ai");
  await panelBox(page).fill("宛名は経理部です");
  await aiBtn(page).click();
  await expect(panelBox(page)).toHaveValue(`宛名は経理部です\n\n${SPECS_ASK}`);
});

test("K1969-UI-003 作る画面の「AI の案を出す」：AI と話して作るが開き、書く欄に頼む文が入って焦点が来る。会話の口はまだ呼ばない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openCreate(page);
  await aiBtn(page).click();
  await expectArrived(page, /[?&]how=ai/);
  await expect(chatSide(page)).toBeVisible();
  await expect(chatBox(page)).toHaveValue(SPECS_ASK);
  await expect(chatBox(page)).toBeFocused();
  expect(t.starts).toBe(0);
});

test("K1969-UI-004 決定を足す小窓で字を書いて「AI に一文にまとめてもらう」：小窓が閉じ、書いた字を添えた頼む文が AI のタブに入る。決定は足さない", async ({
  page,
}) => {
  const d = await decisionsApi(page);
  const t = await withTalk(page);
  await openDetail(page);
  await addBtn(page).click();
  await textBox(page, "決定を足す").fill("無償にする。請求から外す");
  await addDialog(page).getByRole("button", { name: "AI に一文にまとめてもらう", exact: true }).click();
  await expect(addDialog(page)).toHaveCount(0);
  await expect(panelBox(page)).toHaveValue(
    "次の内容を、決定ログに残す一文にまとめてください。\n\n無償にする。請求から外す",
  );
  await expect(panelBox(page)).toBeFocused();
  expect(d.posts).toEqual([]);
  expect(t.says).toBe(0);
});

test("K1969-UI-005 書き込みを決定にする小窓で「本文と食い違う所を AI に聞く」：書き込みの字を添えた頼む文が入る", async ({
  page,
}) => {
  await decisionsApi(page, { list: [] });
  await page.route(new RegExp(`/api/v1/tickets/${TICKET}/timeline(\\?|$)`), (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [postItem(SUZU_W, "2026-11-01 10:20", SUZU_BODY, { id: MSG_ID })],
        meta: meta({ post_count: 1 }),
      }),
    }),
  );
  await withTalk(page);
  await openDetail(page);
  await showDock(page, "talk");
  await panel(page).getByRole("button", { name: "決定にする", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "決定にする" });
  await dlg.getByRole("button", { name: "本文と食い違う所を AI に聞く", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(panelBox(page)).toHaveValue(
    `次の決定と、このチケットの本文が食い違う所を見つけて、直す案を出してください。\n\n${SUZU_BODY}`,
  );
});

test("K1969-UI-006 決定を足す小窓で字が空のまま「AI に一文にまとめてもらう」：やり取りからまとめる頼む文が入る", async ({
  page,
}) => {
  await decisionsApi(page);
  await withTalk(page);
  await openDetail(page);
  await addBtn(page).click();
  await addDialog(page).getByRole("button", { name: "AI に一文にまとめてもらう", exact: true }).click();
  await expect(panelBox(page)).toHaveValue(
    "このチケットのやり取りで決まったことを、決定ログに残す一文にまとめてください。",
  );
});

test("K1969-MK-001 下絵 v107-ai-ask：決定にする小窓に、AI に頼む 2 つのボタンが押せる形で出る", async ({ page }) => {
  await page.goto("/dev/mock/v107-gray/v107-ai-ask");
  const dlg = page.getByRole("dialog", { name: "決定にする" });
  for (const name of ["AI に一文にまとめてもらう", "本文と食い違う所を AI に聞く"])
    await expect(dlg.getByRole("button", { name, exact: true })).toBeEnabled();
});
