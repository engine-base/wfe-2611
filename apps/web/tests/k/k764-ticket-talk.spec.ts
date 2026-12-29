// K-764「画面：チケットの詳細の右のパネル『〈名〉のAI』タブと、帯の［AI と話す］」の画面の試験（実 Chrome）。
//   K-2062 で、詳細の中の自分のパネルとチケットごとの会話をやめ、外枠の右のパネル（#k-ai-dock）の「話す」と同じ自分の AI との会話 1 本に替えた。行は新しい形に合わせた。
//   正のモック：/dev/mock/v107-gray の v107-dock-ticket・v107-dock-no-pc（本人の OK：2026-12-29）。前の下絵 /dev/mock/f5 の tk-talk-* は前の枠のまま残る（本番に無い形なので比べない）。
//   口は網の手前で差し替える（ticket-talk-mock.ts の mockTicketTalk・詳細は approve-complete.harness.ts の mockApi）。
//   差し込み口は K-730 の TalkActSlot・TicketAiTabButtonSlot・TicketAiTabSlot（先のファイル fills/talk.tsx）。「見たもの」の 1 行は出さない（D-153.34）。
//   固定の待ちは使わない。name は { exact: true }。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
//   K-2060・D-208：会話の並びと書く欄を、どの場所でも同じ 1 つの部品 AiTalk（.k-aitalk）に替えたので、探す所と、返事を書式つきで出す所だけを新しい形に直した。
//     頭の字は「やり取りの書き込みも読んでいます」・「見ている：〈チケット〉 の本文」は書く欄の上の × の無い札（通った下見の形）
import { expect, test, type Browser, type Page } from "@playwright/test";
import { openTicket, bandOf, k62Band } from "../features/F5/approve-complete.harness";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { err, msg, overflowX, WIDTHS_ALL } from "./room-mock";
import { JOB, msgOf, at, sse } from "./talk-mock";
import { item } from "./list-mock";
import { dock, dockClose, dockTalkTab, dockTrigger, showDock } from "../_lib/dock";
import {
  SEEING,
  TICKET,
  PANEL_MSGS,
  TCONV,
  aiRegion,
  aiTab,
  mockTicketTalk,
  panelBox,
  session,
  working,
} from "./ticket-talk-mock";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";

const RUNNING = { stage: "doing", run: { phase: "make", status: "running", pc: "live" } };
/** 題名の下の帯が何も出ない状態（下絵 tk-talk-panel・empty・working は帯なし）。本番も同じ状態で比べる（土台の既定は承認待ちの帯） */
const NO_BAND = { stage: "doing", can_delegate: false, approval: null, run: null };
/** やり取りの口（listTicketTimeline）が読んでいない 1 件を返す（右のパネルの「やり取り」の札が 1） */
const unreadOne = async (pg: Page): Promise<void> => {
  await pg.route(/\/api\/v1\/tickets\/[^/]+\/timeline(\?|$)/, (route) =>
    route.fulfill({ json: { data: [], meta: { new_count: 1, post_count: 1, next_cursor: null } } }),
  );
};
const STOPPED = {
  stage: "doing",
  can_delegate: true,
  run: {
    phase: "make",
    status: "stopped",
    pc: "live",
    stopped_reason: "先方の宛名が本文に無く、請求書を作れませんでした",
  },
};
const send = (p: Page) => aiRegion(p).getByRole("button", { name: "送る", exact: true });
const stopBtn = (p: Page) => aiRegion(p).locator(".k-aitalk-box").getByRole("button", { name: "止める", exact: true });
/** 人の言葉と AI の返事の行（日付・作業中・知らせは数えない） */
const bubbles = (p: Page) => aiRegion(p).locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
const startBox = (p: Page) => aiRegion(p).locator(".k-aitalk-start-box");
const openAi = async (p: Page) => {
  await showDock(p, "ai");
  await expect(aiRegion(p)).toBeVisible();
};

test("K764-UI-001 入口：サブヘッダーの右端の「高本のAIを開く」を押すと、右のパネルがタブ「高本のAI」で開く（会話の口は、開いたときだけ一覧 1 回と会話 1 回）。見ている物の札はこのチケットで、× で外せる", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openTicket(page);
  await expect(dock(page)).toBeHidden();
  await expect(dockTrigger(page)).toHaveAccessibleName("高本のAIを開く");
  expect(t.lists + t.reads).toBe(0);
  await dockTrigger(page).click();
  await expect(aiRegion(page)).toBeVisible();
  await expect(aiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(dockTalkTab(page)).not.toHaveAttribute("aria-current", /.*/);
  await expect(bubbles(page)).toHaveCount(2);
  const seeing = aiRegion(page).locator(".k-aitalk-seeing");
  await expect(seeing).toContainText(`見ている：${SEEING.label}`);
  await expect.poll(() => [t.lists, t.reads]).toEqual([1, 1]);
  await seeing.getByRole("button").click();
  await expect(seeing).toHaveCount(0);
  expect(t.agentSession, "チケットごとの会話の口は呼ばない").toEqual([]);
});

test("K764-UI-002 まだ話していない：会話が 1 つも無ければ「何でも話せます」と「いま見ている画面のことも、別の仕事のことも」と例 1 つ（通った下見の形・K-2061）・書く欄は「高本のAI に話す」。会話の口は一覧の 1 回だけ", async ({
  page,
}) => {
  const t = await mockTicketTalk(page);
  await openTicket(page);
  await openAi(page);
  await expect(startBox(page).locator("h2")).toHaveText("何でも話せます");
  await expect(startBox(page).locator("p")).toHaveText("いま見ている画面のことも、別の仕事のことも");
  await expect(startBox(page).getByRole("button")).toHaveText(["今日やることは？"]);
  await expect(panelBox(page)).toHaveAttribute("placeholder", "高本のAI に話す");
  await expect.poll(() => [t.lists, t.reads, t.creates]).toEqual([1, 0, 0]);
});

test("K764-UI-003 会話：在る会話は人の言葉（右の吹き出し）と AI の返事・時刻で出る。「見たもの」の 1 行は出さない（D-153.34）。人の言葉は書かれたとおり・返事は書式つきで、動く HTML は消す（K-2060）", async ({
  page,
}) => {
  await mockTicketTalk(page, {
    session: session({
      messages: [
        ...PANEL_MSGS(),
        msgOf({ who: "me", at: at(0, "10:42"), text: "<b>太字</b>は字のまま" }),
        msgOf({
          who: "ai",
          at: at(0, "10:42"),
          text: '**10/19** を外します<script>alert("x")</script><img src="https://example.com/a.png">',
        }),
      ],
    }),
  });
  await openTicket(page);
  await openAi(page);
  await expect(bubbles(page)).toHaveCount(4);
  await expect(bubbles(page).nth(0)).toHaveAttribute("data-kind", "me");
  await expect(bubbles(page).nth(1)).toHaveAttribute("data-kind", "ai");
  await expect(bubbles(page).nth(1).locator(".k-aitalk-acts time")).toHaveText("10:41");
  await expect(aiRegion(page).locator(".k-room-took")).toHaveCount(0);
  await expect(bubbles(page).nth(2).locator(".k-aitalk-bubble")).toHaveText("<b>太字</b>は字のまま");
  await expect(bubbles(page).nth(3).locator("strong")).toHaveText("10/19");
  await expect(bubbles(page).nth(3).locator(".k-aitalk-reply")).toHaveText("10/19 を外します画像を開く");
  await expect(aiRegion(page).locator("script, img")).toHaveCount(0);
});

test("K764-UI-004 言う：書いて［送る］で sendConversationMessage に 1 回（体は text と、見ている物 seeing＝札の字とチケットの id）・欄が空になり会話を読み直す。二度押しでも 1 回", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openTicket(page);
  await openAi(page);
  await panelBox(page).fill("宛名は経理部 山田様です");
  const open = t.hold();
  await send(page).click();
  await send(page).click({ force: true });
  open();
  await expect.poll(() => t.says.length).toBe(1);
  await expect.poll(() => t.says[0]).toEqual({ text: "宛名は経理部 山田様です", seeing: SEEING });
  await expect(panelBox(page)).toHaveValue("");
  await expect.poll(() => t.reads).toBeGreaterThanOrEqual(2);
});

test("K764-UI-005 作業中と止める：work が在れば作業中の 1 行と［止める］。押すと会話の止める口（conversation の id）に 1 回", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, {
    session: session({
      messages: [PANEL_MSGS()[0]],
      running_job_id: JOB,
      work: working({ status: "考えています…（EG-097 の単価を確かめています）" }),
    }),
  });
  await openTicket(page);
  await openAi(page);
  await expect(aiRegion(page).locator(".k-aitalk-work-text")).toHaveText(
    "考えています…（EG-097 の単価を確かめています）",
  );
  await stopBtn(page).click();
  await expect.poll(() => t.stops).toEqual([TCONV]);
});

test("K764-UI-006 書きながらと流れ：partial があれば書いている途中の返事が出る。区画を開いている間だけ流れを 1 本つなぎ、最初の ready では読み直さず change で会話の口（getConversation）を読み直す", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, {
    session: session({ running_job_id: JOB, work: working({ partial: "請求書の PDF を作り終えたところです。" }) }),
  });
  t.on.stream = () => sse("ready", "change");
  await openTicket(page);
  expect(t.streams.length).toBe(0);
  await openAi(page);
  await expect(aiRegion(page).locator(".k-aitalk-reply[data-live]")).toHaveCount(1);
  await expect.poll(() => t.streams).toEqual([TCONV]);
  await expect.poll(() => t.reads).toBe(2);
});

test("K764-UI-007 言う口の断り：409 E-TALK-010 は PC の案内（書く欄は書けるまま）・409 E-TALK-012 は書く欄の注・403・404・503 は「送れませんでした」と正本 E-PAGE-003 の文。書いた字は欄に残る", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await openTicket(page);
  await openAi(page);
  for (const [status, code, text] of [
    [409, "E-TALK-010", "PC がまだつながっていません"],
    [409, "E-TALK-012", null],
    [403, "FORBIDDEN", "送れませんでした"],
    [404, "NOT_FOUND", "送れませんでした"],
    [503, "E-PAGE-003", null],
  ] as const) {
    t.on.say = () => err(status, code);
    await panelBox(page).fill("作り直して");
    await send(page).click();
    await expect(aiRegion(page)).toContainText(text ?? msg(code).split("。")[0]!);
    if (status !== 409)
      await expect(aiRegion(page).locator(".k-callout").filter({ hasText: "送れませんでした" })).toContainText(
        msg("E-PAGE-003").split("。")[0]!,
      );
    await expect(panelBox(page)).toHaveValue("作り直して");
    await expect(panelBox(page)).toBeEnabled();
  }
});

test("K764-UI-008 PC がまだ：pc が none なら「PC をつなぐと話せます」（つなぐと、いま見ている画面のことも…）・PC の案内「PC がまだつながっていません」・書く欄は書けない", async ({
  page,
}) => {
  await mockTicketTalk(page, { pc: "none" });
  await openTicket(page);
  await openAi(page);
  await expect(startBox(page).locator("h2")).toHaveText("PC をつなぐと話せます");
  await expect(startBox(page).locator("p")).toHaveText("つなぐと、いま見ている画面のことも、別の仕事のことも話せます");
  await expect(startBox(page).getByRole("button")).toHaveCount(0);
  await expect(aiRegion(page).getByRole("status").filter({ hasText: "PC がまだつながっていません" })).toBeVisible();
  await expectDisabled(panelBox(page));
});

test("K764-UI-009 会話が読めない：getConversation が 404 なら「この会話はありません」・503 は読めない知らせと［もう一度読む］で読み直せる", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  t.on.session = () => err(503, "E-PAGE-003");
  await openTicket(page);
  await openAi(page);
  await expect(aiRegion(page).getByRole("alert")).toContainText(msg("E-PAGE-003").split("。")[0]!);
  t.on.session = () => ({ status: 200, body: { data: session() } });
  await aiRegion(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(bubbles(page)).toHaveCount(2);
  t.on.session = () => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
  await page.reload();
  await openAi(page);
  await expect(aiRegion(page)).toContainText("この会話はありません");
});

test("K764-UI-010 帯の［AI と話す］：作っている間の帯の［AI と話す］を押すと、閉じていた右のパネルが「高本のAI」タブで開き、書く欄に焦点が来る（書く口は呼ばない）。「やり取り」のタブを見ている時は「高本のAI」のタブに替わる", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { band: RUNNING });
  await openTicket(page);
  const talk = k62Band(page).getByRole("button", { name: "AI と話す", exact: true });
  await expect(dock(page)).toBeHidden();
  await talk.click();
  await expect(aiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(panelBox(page)).toBeFocused();
  await showDock(page, "talk");
  await expect(aiRegion(page)).toBeHidden();
  await talk.click();
  await expect(aiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(panelBox(page)).toBeFocused();
  expect(t.writes).toEqual([]);
});

test("K764-UI-012 帯のボタンの出し分け：任せる前（任せられる・作業中）・承認待ち・止まったには［AI と話す］を出さない（作っている・任せました の間だけ）。止まった帯に［直し方を AI に伝える］も無い（代表の決め answer=4d049789b537）", async ({
  page,
}) => {
  await mockTicketTalk(page, { band: { stage: "doing", can_delegate: true } });
  await openTicket(page);
  await expect(page.getByRole("button", { name: "AI と話す", exact: true })).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockTicketTalk(page);
  await openTicket(page);
  await expect(bandOf(page).getByRole("button", { name: "AI と話す", exact: true })).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockTicketTalk(page, { band: STOPPED });
  await openTicket(page);
  await expect(k62Band(page).getByRole("alert")).toContainText("先方の宛名が本文に無く、請求書を作れませんでした");
  await expect(k62Band(page).getByRole("button", { name: "AI と話す", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "直し方を AI に伝える", exact: true })).toHaveCount(0);
});

test("K764-UI-013 ほかのタブへ戻る：「やり取り」のタブへ替えると AI の区画は隠れ、流れの口も閉じる（開いていた流れの要求が取り消される）。開き直すと流れは 1 本だけ", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  t.hang = true;
  const aborted: string[] = [];
  page.on("requestfailed", (r) => {
    if (/\/stream$/.test(new URL(r.url()).pathname)) aborted.push(r.url());
  });
  await openTicket(page);
  await openAi(page);
  await expect.poll(() => t.streams.length).toBe(1);
  await dockTalkTab(page).click();
  await expect(aiRegion(page)).toBeHidden();
  await expect.poll(() => aborted.length).toBe(1);
  await openAi(page);
  await expect.poll(() => t.streams.length).toBe(2);
});

test("K764-UI-014 スマホ（375）：右のパネルは上の帯と下のタブの間の全面に出る（後ろの本文は触れない）。「閉じる」で詳細へ戻り、本文に触れる", async ({
  page,
}) => {
  await mockTicketTalk(page, { session: session() });
  await openTicket(page, 375);
  await openAi(page);
  const box = (await dock(page).boundingBox())!;
  expect([Math.round(box.x), Math.round(box.width)], "左右いっぱい").toEqual([0, 375]);
  await expect(page.locator("main").first()).toHaveAttribute("inert", /.*/);
  await dockClose(page).click();
  await expect(dock(page)).toBeHidden();
  await expect(page.locator("main").first()).not.toHaveAttribute("inert", /.*/);
  await expect(page.locator("section.k-nsplit-main").first()).toBeVisible();
});

test("K764-UI-015 幅 320・375・768・1024・1440 で、AI の区画を開いても横溢れ 0", async ({ page }) => {
  await mockTicketTalk(page, { session: session() });
  for (const w of WIDTHS_ALL) {
    await openTicket(page, w);
    await openAi(page);
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
  }
});

test("K764-UI-016 守り：詳細を開いただけでは会話の口も流れも呼ばない・開いて読む会話の口は 1 回・押していない書く口 0・本人の Bridge に飛ばない", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  let bridge = 0;
  await page.route(/127\.0\.0\.1:38617/, (r) => {
    bridge++;
    return r.fulfill({ status: 404, body: "" });
  });
  await openTicket(page);
  expect(t.lists + t.reads + t.streams.length).toBe(0);
  await openAi(page);
  await expect(bubbles(page)).toHaveCount(2);
  expect(t.writes).toEqual([]);
  expect(bridge).toBe(0);
});

test("K764-UI-019 道に残す：?ai=1 で開くと右のパネルが「高本のAI」タブで開いた形で始まり、会話を 1 回読む（最初の ready では読み直さない・作った直後に作る画面から来る入口・K-767）", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, { session: session() });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/tickets/0193c5a0-0000-7000-8000-00000000c063?ai=1`);
  await expect(aiTab(page)).toHaveAttribute("aria-current", "true");
  await expect(bubbles(page)).toHaveCount(2);
  await expect.poll(() => t.streams.length).toBe(1);
  await expect.poll(() => t.reads).toBe(1);
});

test("K764-UI-020 入っていない：会話の口が 401 ならログインへ（戻り先はこのチケット）", async ({ page }) => {
  const t = await mockTicketTalk(page, { session: session() });
  t.on.session = () => ({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
  await openTicket(page);
  await dockTrigger(page).click();
  await expectArrived(page, /\/login\?next=%2Ftickets%2F/);
});

test("K764-UI-021 止める口の失敗（手順 S3 の失敗）：止める口が 503 なら区画の中に正本の文・会話を読み直し、［止める］は押し直せる", async ({
  page,
}) => {
  const t = await mockTicketTalk(page, {
    session: session({ messages: [PANEL_MSGS()[0]], running_job_id: JOB, work: working() }),
  });
  t.on.stop = () => err(503, "E-PAGE-003");
  await openTicket(page);
  await openAi(page);
  const n = t.reads;
  await stopBtn(page).click();
  await expect(aiRegion(page)).toContainText(msg("E-PAGE-003").split("。")[0]!);
  await expect.poll(() => t.reads).toBeGreaterThan(n);
  await expect(stopBtn(page)).toBeEnabled();
});

test("K764-UI-022 横の詳細（一覧の右に開く詳細）：帯の［AI と話す］を押すと、そのチケットの詳細を ?ai=1 で開く（横の詳細には右のパネルが無いので）", async ({
  page,
}) => {
  await mockTicketTalk(page, { band: RUNNING });
  // ?open=<番号> は一覧の口を q=<番号>・view=all で引いて id を決める（K-252）。土台の mockApi は一覧に答えないので、EG-133 の 1 行を返す
  await page.route(
    (u) => u.pathname === "/api/v1/tickets",
    (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            json: {
              data: [item(0, { id: TICKET, number: "EG-133", title: "セイコー様へ 11 月分の請求書を送る" })],
              meta: { next_cursor: null },
            },
          })
        : route.fallback(),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/tickets?open=EG-133");
  const b = page.getByRole("region", { name: "AI に任せる" }).getByRole("button", { name: "AI と話す", exact: true });
  await b.click();
  await expectArrived(page, /\/tickets\/0193c5a0-0000-7000-8000-00000000c063\?ai=1/);
});

// ---------------------------------------------------------------- 下絵との突き合わせ（v107-gray のどこでも開ける AI の下見）
const TEXT = ["font-size", "font-weight", "color", "line-height"];
const BOX = ["width", "x", "background-color", "border-top-color", "border-top-left-radius"];
const DOCK = "#k-ai-dock";
const q = (role: string, sel: string, props: string[]): FidelityPair => ({
  name: role,
  role,
  canvas: `${DOCK}${sel}`,
  app: `${DOCK}${sel}`,
  props,
});
/** パネルの枠・頭・タブ・会話・書く欄。下絵と本番は同じ部品なので、置き場所（幅・左右の端・パネルの上下）と形がずれていないかを見る。
 *  見本の会話の中身と使える働き（モデルの選びなど）は下絵だけの物なので、字・行の数・書く欄の高さは比べない */
const DOCK_PAIRS: FidelityPair[] = [
  q("dock", "", ["width", "height", "x", "y", "background-color", "border-left-width", "border-left-color"]),
  q("head", " .k-dock-head", ["width", "height", "x", "y", "border-bottom-width", "border-bottom-color"]),
  q("tab-on", ' .k-dock-tabs > button[aria-current="true"]', ["height", "x", "y", ...TEXT, "border-bottom-color"]),
  q("tab-off", " .k-dock-tabs > button:not([aria-current])", ["height", "x", "y", "width", ...TEXT, "texts"]),
  q("count", " .k-dock-count", ["background-color", ...TEXT, "texts"]),
  q("title", " .k-dock-head > h2", ["x", "y", ...TEXT, "texts"]),
  q("talk", " .k-aitalk", ["width", "x", "y"]),
  q("composer", " .k-aitalk-box", BOX),
  q("seeing", " .k-aitalk-seeing", ["x", "font-size", "color", "background-color"]),
];
async function match(
  browser: Browser,
  id: string,
  o: Parameters<typeof mockTicketTalk>[1],
  drive: (pg: Page, w: number) => Promise<void>,
  skip: readonly string[] = [],
) {
  const bad: string[] = [];
  for (const w of MATCH_WIDTHS) {
    const r = await matchMock(
      browser,
      id,
      w,
      async (pg) => {
        await mockTicketTalk(pg, o);
        await unreadOne(pg); // 下絵の「やり取り」のタブには読んでいない 1 件の印がある
        await drive(pg, w);
        // openTicket は高さ 1000 で開く。比べる下絵と同じ画面の大きさ（matchMock：375 は 812・ほかは 900）に戻す
        await pg.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
        await openAi(pg);
      },
      { pairs: DOCK_PAIRS, base: "/dev/mock/v107-gray", skip, blur: true },
    );
    expect(r.rows.length, `${id} 幅 ${w}：比べた値が在る`).toBeGreaterThan(20);
    bad.push(...r.bad);
  }
  expect(bad, bad.join("\n")).toEqual([]);
}

test("K764-UI-017 下絵との突き合わせ：v107-dock-ticket（チケットの詳細の右のパネル：頭・タブ 2 つ・新着の印・会話・書く欄・見ている物の札）", async ({
  browser,
}) => {
  await match(browser, "v107-dock-ticket", { band: NO_BAND, session: session() }, (pg, w) => openTicket(pg, w));
});

test("K764-UI-018 下絵との突き合わせ：v107-dock-no-pc（一覧の画面・タブの無い頭・PC がまだの案内・書けない書く欄）", async ({
  browser,
}) => {
  await match(browser, "v107-dock-no-pc", { pc: "none" }, async (pg, w) => {
    await pg.setViewportSize({ width: w, height: 1000 });
    await pg.goto("/tickets");
  });
});
