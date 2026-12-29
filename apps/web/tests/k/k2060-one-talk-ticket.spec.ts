// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」のうち、チケットの詳細の右と、チケットを作る画面の右の試験（実 Chrome）。
//   行 K2060-UI-002・006（11_tickets/K-2060.md）。006 は、読み直せない・見られない・もう一度・送っている間に書き足した字。
//   2 つの場所で同じ書く欄が出て、案を欄に入れる・止める が動く事を見る。
//   口は網の手前で差し替える（ticket-talk-mock.ts・create-talk-mock.ts）。それぞれの場所の細かい働きは k764・k767・k777 が見る。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openTicket } from "../features/F5/approve-complete.harness";
import { dock, showDock } from "../_lib/dock";
import { bodyBox, openCreate } from "./create-mock";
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
import { POSTS, cut, err, overflowX } from "./room-mock";
import { JOB, at, msgOf, working } from "./talk-mock";
import { PANEL_MSGS, SEEING, TCONV, aiRegion, mockTicketTalk, panelBox, session } from "./ticket-talk-mock";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
] as const;
const THINKING = "考えています…（EG-098 11 月分を見ています）";
const talkOf = (side: Locator) => side.locator(".k-aitalk");
const button = (side: Locator, name: string) => side.getByRole("button", { name, exact: true });
/** 画面に収まらない長さの会話 */
const LONG = Array.from({ length: 30 }, (_, i) =>
  msgOf({
    who: i % 2 ? "ai" : "me",
    at: at(0, "10:40"),
    text: `${i + 1} 行目の言葉です。長い会話で欄の中だけが流れるかを見ます`,
  }),
);

const openPanel = async (page: Page, width = 1440): Promise<Locator> => {
  await openTicket(page, width);
  // 外枠の右のパネル（K-2062）。会話は「話す」と同じ 1 本
  await showDock(page, "ai");
  const side = dock(page);
  await expect(aiRegion(page)).toBeVisible();
  return side;
};
const openChat = async (page: Page, width = 1440): Promise<Locator> => {
  await openCreate(page, width);
  await howAi(page).click();
  await expect(chatSide(page)).toBeVisible();
  return chatSide(page);
};

/** どちらの場所でも同じ書く欄：Shift+Enter は改行・Enter で送る。その場所で使えない働きは並ばない */
async function sameComposer(side: Locator, box: Locator, says: () => number): Promise<void> {
  await expect(talkOf(side)).toHaveCount(1);
  await expect(side.locator("textarea")).toHaveCount(1);
  await expect(side.locator(".k-aitalk-box")).toBeVisible();
  // 押せない形で並べない（D-208.5）
  await expect(side.getByRole("button", { name: /添付|許可/ })).toHaveCount(0);
  await box.fill("1 行目");
  await box.press("Shift+Enter");
  await box.pressSequentially("2 行目");
  await expect(box).toHaveValue("1 行目\n2 行目");
  expect(says()).toBe(0);
  await box.press("Enter");
  await expect.poll(says).toBe(1);
  await expect(box).toHaveValue("");
}

/** 考えている間の印は Kaname の積み石だけ（D-208.3） */
async function onlyStones(side: Locator): Promise<void> {
  await expect(side.locator(".k-aitalk-work-text")).toHaveText(THINKING);
  await expect(side.locator(".k-aitalk-work .k-brand-loading")).toHaveCount(1);
  await expect(side.locator(".k-aitalk-flow .k-spin")).toHaveCount(0);
}

/** 流れるのは会話だけ（入れ物を二重に巻かない）・書く欄は、会話のどこを見ていても画面の中に残る */
async function oneScroll(page: Page, side: Locator, where: string): Promise<void> {
  const flow = side.locator(".k-aitalk-flow");
  await expect(page.locator(".k-main")).toBeVisible();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector(".k-main")?.scrollTo(0, 0);
  });
  await expect
    .poll(() => flow.evaluate((e) => e.scrollHeight - e.clientHeight), `${where}：会話が欄の中で流れる`)
    .toBeGreaterThan(0);
  const twice = await flow.evaluate((e) => {
    const out: string[] = [];
    for (let a = e.parentElement; a && !a.matches(".k-main, body"); a = a.parentElement) {
      const s = getComputedStyle(a).overflowY;
      if ((s === "auto" || s === "scroll") && a.scrollHeight > a.clientHeight + 1) out.push(a.className);
    }
    return out;
  });
  expect(twice, `${where}：会話の外にも流れる箱がある`).toEqual([]);
  for (const to of ["top", "bottom"] as const) {
    await flow.evaluate((e, t) => e.scrollTo(0, t === "top" ? 0 : e.scrollHeight), to);
    await expect(side.locator(".k-aitalk-box"), `${where}：会話の ${to} で書く欄が見える`).toBeInViewport({ ratio: 1 });
  }
  expect(await overflowX(page), `${where}：横にはみ出さない`).toBeLessThanOrEqual(0);
}

test("K2060-UI-002 チケットの詳細の右：同じ書く欄（Enter で送る・Shift+Enter で改行）が 1 つだけ出て、使えない「添付」「許可」は並ばない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  const side = await openPanel(page);
  await sameComposer(side, panelBox(page), () => t.says.length);
  await expect.poll(() => t.says[0]).toEqual({ text: "1 行目\n2 行目", seeing: SEEING });
});

test("K2060-UI-002 チケットを作る画面の右：同じ書く欄（Enter で送る・Shift+Enter で改行）が 1 つだけ出て、使えない「添付」「許可」は並ばない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  const side = await openChat(page);
  await sameComposer(side, chatBox(page), () => t.says.length);
  await expect.poll(() => t.says[0]?.body["text"]).toBe("1 行目\n2 行目");
});

test("K2060-UI-002 チケットの詳細の右：考えている間は積み石。［止める］は 1 回だけ呼び、止まった後はまた送れる", async ({
  page,
}) => {
  const mine = PANEL_MSGS().slice(0, 1);
  const t = await mockTicketTalk(page, {
    session: session({ messages: mine, running_job_id: JOB, work: working({ status: THINKING }) }),
  });
  const side = await openPanel(page);
  await onlyStones(side);
  t.on.session = () => ({ status: 200, body: { data: session({ messages: mine }) } });
  await button(side, "止める").click();
  await expect(side.locator(".k-aitalk-work")).toHaveCount(0);
  await expect.poll(() => t.stops).toEqual([TCONV]);
  await panelBox(page).fill("続きから");
  await button(side, "送る").click();
  await expect.poll(() => t.says).toEqual([{ text: "続きから", seeing: SEEING }]);
});

test("K2060-UI-002 チケットを作る画面の右：考えている間は積み石。［止める］は 1 回だけ呼び、止まった後はまた送れる", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  const mine = [ME_LINE()];
  const view = (o: Record<string, unknown>) => () => ({
    status: 200,
    body: { data: draftView({ messages: mine, ...o }) },
  });
  t.on.view = view({ running_job_id: JOB, work: working({ status: THINKING }) });
  const side = await openChat(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await onlyStones(side);
  t.on.view = view({});
  await button(side, "止める").click();
  await expect(side.locator(".k-aitalk-work")).toHaveCount(0);
  await expect.poll(() => t.stops).toBe(1);
  await chatBox(page).fill("続きから");
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(2);
  await expect.poll(() => t.says[1]?.body["text"]).toBe("続きから");
});

test("K2060-UI-002 チケットを作る画面の右：会話に出た案を［全部使う］で左の欄に入れられる。案を使うだけでは言う口も作る口も呼ばない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  const messages = [
    ME_LINE(),
    AI_LINE("案を作りました"),
    msgOf({
      who: "ai",
      at: at(0, "10:40"),
      proposal: { title: "12 月分の作業報告書を送る", body: "PDF で山田様に送る", checks: ["宛名が山田様"] },
    }),
  ];
  t.on.view = () => ({ status: 200, body: { data: draftView({ messages }) } });
  const side = await openChat(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  const card = side
    .locator('.k-aitalk-rows > li[data-kind="card"]')
    .getByRole("article", { name: "AI の案", exact: true });
  await card.getByRole("button", { name: "全部使う", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^題名/ })).toHaveValue("12 月分の作業報告書を送る");
  await expect(bodyBox(page)).toContainText("PDF で山田様に送る");
  await expect(card).toContainText("全部の欄に入りました");
  await expect.poll(() => t.says.length).toBe(1);
  expect(t.create.creates.length).toBe(0);
});

for (const { width, height } of SIZES) {
  test(`K2060-UI-002 幅 ${width}・チケットの詳細の右：長い会話でも、流れるのは会話だけで、書く欄は画面の中に残る`, async ({
    page,
  }) => {
    await mockTicketTalk(page, { session: session({ messages: LONG }) });
    const side = await openPanel(page, width);
    await page.setViewportSize({ width, height });
    await expect(side.getByText("30 行目の言葉です", { exact: false })).toBeVisible();
    await oneScroll(page, side, `チケットの右 幅 ${width}`);
  });

  test(`K2060-UI-002 幅 ${width}・チケットを作る画面の右：長い会話でも、流れるのは会話だけで、書く欄は画面の中に残る`, async ({
    page,
  }) => {
    const t = await mockCreateTalk(page);
    t.on.view = () => ({ status: 200, body: { data: draftView({ messages: LONG }) } });
    const side = await openChat(page, width);
    await page.setViewportSize({ width, height });
    await chatBox(page).fill(CT_SAY);
    await chatSend(page).click();
    await expect(side.getByText("30 行目の言葉です", { exact: false })).toBeVisible();
    await oneScroll(page, side, `作る画面の右 幅 ${width}`);
  });
}

const foot = (side: Locator) => side.locator(".k-aitalk-foot");
const REREAD = "読み直せませんでした";

test("K2060-UI-006 チケットの詳細の右：読み直しが落ちても会話と書く欄は残り、［もう一度］で読み直せる。403 は「この会話は見られません」で、もう一度読むは出ない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  const side = await openPanel(page);
  const lines = side.locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
  await expect(lines).toHaveCount(2);
  t.on.session = () => err(503, "E-PAGE-003");
  await panelBox(page).fill("続きをお願い");
  await button(side, "送る").click();
  await expect(foot(side)).toContainText(REREAD);
  await expect(lines).toHaveCount(2);
  await expect(panelBox(page)).toBeEnabled();
  const again = foot(side).getByRole("button", { name: "もう一度", exact: true });
  await expect(again).toBeVisible();
  t.on.session = () => ({ status: 200, body: { data: session() } });
  await again.click();
  await expect(foot(side)).not.toContainText(REREAD);
  t.on.session = () => err(403, "FORBIDDEN");
  await page.reload();
  await showDock(page, "ai");
  await expect(side.getByRole("heading", { name: "この会話は見られません", exact: true })).toBeVisible();
  await expect(button(side, "もう一度読む")).toHaveCount(0);
});

test("K2060-UI-006 チケットを作る画面の右：送った後の会話を読めなければ、書く欄の上でそう言い、［もう一度］で読める", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.view = () => err(503, "E-PAGE-003");
  const side = await openChat(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(foot(side)).toContainText(REREAD);
  await expect(chatBox(page)).toBeEnabled();
  const again = foot(side).getByRole("button", { name: "もう一度", exact: true });
  await expect(again).toBeVisible();
  t.on.view = () => ({ status: 200, body: { data: draftView({ messages: [ME_LINE()] }) } });
  await again.click();
  await expect(side.locator(".k-aitalk-bubble")).toHaveText(CT_SAY);
  await expect(foot(side)).not.toContainText(REREAD);
});

test("K2060-UI-006 チケットの詳細の右：例は押すとその字で言う。返事の［もう一度］は、その前の自分の言葉を言う。書きかけの字は消えない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page);
  const side = await openPanel(page);
  await panelBox(page).fill("書きかけ");
  t.on.session = () => ({ status: 200, body: { data: session() } });
  await button(side, "今日やることは？").click();
  await expect.poll(() => t.says).toEqual([{ text: "今日やることは？", seeing: SEEING }]);
  await button(side, "もう一度").click();
  await expect.poll(() => t.says.length).toBe(2);
  await expect.poll(() => t.says[1]).toEqual({ text: PANEL_MSGS()[0]!.text, seeing: SEEING });
  await expect(panelBox(page)).toHaveValue("書きかけ");
});

test("K2060-UI-006 チケットを作る画面の右：返事の［もう一度］は、その前の自分の言葉を言う。書きかけの字は消えない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  t.on.view = () => ({ status: 200, body: { data: draftView({ messages: [ME_LINE(), AI_LINE("案を作ります")] }) } });
  const side = await openChat(page);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(button(side, "もう一度")).toBeVisible();
  await chatBox(page).fill("書きかけ");
  await button(side, "もう一度").click();
  await expect.poll(() => t.says.length).toBe(2);
  await expect.poll(() => t.says[1]?.body["text"]).toBe(CT_SAY);
  await expect(chatBox(page)).toHaveValue("書きかけ");
});

test("K2060-UI-006 チケットの詳細の右：送っている間に書き足した字は、送れた後も残る", async ({ page }) => {
  const ticket = await mockTicketTalk(page, { session: session() });
  const panelSide = await openPanel(page);
  const openTicketGate = ticket.hold();
  await panelBox(page).fill("先の言葉");
  await button(panelSide, "送る").click();
  await expect.poll(() => ticket.says.length).toBe(1);
  await panelBox(page).fill("先の言葉 書き足した字");
  openTicketGate();
  await expect(panelBox(page)).toHaveValue("書き足した字");
});

test("K2060-UI-006 チケットを作る画面の右：送っている間に書き足した字は、送れた後も残る", async ({ page }) => {
  const create = await mockCreateTalk(page);
  await openChat(page);
  const openCreateGate = create.hold();
  await chatBox(page).fill("先の言葉");
  await chatSend(page).click();
  await expect.poll(() => create.starts).toBe(1);
  await chatBox(page).fill("先の言葉 書き足した字");
  openCreateGate();
  await expect(chatBox(page)).toHaveValue("書き足した字");
  await expect.poll(() => create.says[0]?.body["text"]).toBe("先の言葉");
});

test("K2060-UI-006 チケットの詳細の右：送る時に通信が切れたら、そう言い、書いた字は残る", async ({ page }) => {
  await mockTicketTalk(page, { session: session() });
  const side = await openPanel(page);
  await page.route(POSTS, cut);
  await panelBox(page).fill("届かない言葉");
  await button(side, "送る").click();
  await expect(side).toContainText("送れませんでした");
  await expect(panelBox(page)).toHaveValue("届かない言葉");
});

test("K2060-UI-006 チケットを作る画面の右：送る・止める時に通信が切れたら、そう言い、また押せる", async ({ page }) => {
  const t = await mockCreateTalk(page);
  t.on.view = () => ({
    status: 200,
    body: { data: draftView({ messages: [ME_LINE()], running_job_id: JOB, work: working({ status: THINKING }) }) },
  });
  const side = await openChat(page);
  await page.route(POSTS, cut);
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect(side).toContainText("答えを返せませんでした");
  await expect(chatBox(page)).toHaveValue(CT_SAY);
  await page.unroute(POSTS, cut);
  await chatSend(page).click();
  await onlyStones(side);
  await page.route(POSTS, cut);
  await button(side, "止める").click();
  await expect(side).toContainText("止められませんでした");
  await expect(button(side, "止める")).toBeEnabled();
});
