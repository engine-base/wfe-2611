// K-2015「画面：会話（スレッド）/ai/thread」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：/dev/mock/v2/v2-clone-thread の default・member・talk・ask・empty・stopped・open（K-2006）。
//   口は網の手前で差し替える（clone-thread-mock.ts の mockThread：会話の口は talk-mock.ts・頭と外枠は room-mock.ts）。
//   口と DB は足さない：スレッドは「チケットから始まった会話（talk_kind ticket）を ?c で開いた物」。一覧の口はスレッドを返さない。
//   K-2060・D-208：会話の並びと書く欄を、どの場所でも同じ 1 つの部品 AiTalk（.k-aitalk）に替えたので、探す所を新しい形に直した。
//   固定の待ちは使わない。name は { exact: true }。行 ID は 11_tickets/K-2015.md の表。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { ROOT, WIDTHS_ALL, err, msg, overflowX, tabs } from "./room-mock";
import { C2, C_NEW, at, msgOf, sse, thread, working } from "./talk-mock";
import {
  C1,
  CONV_TITLE,
  DCONV,
  GONE,
  NOTE_LEARN,
  NOTE_WAIT,
  ROW_SUB,
  ROW_TITLE,
  START,
  START_BARE,
  TCONV,
  THREAD_MSGS,
  composerOf,
  mockThread,
  openThread,
  rowsOf,
  sys,
  threadPath,
  threadView,
  type ThreadOptions,
} from "./clone-thread-mock";

const send = (p: Page) => p.locator(".k-aitalk-box").getByRole("button", { name: "送る", exact: true });
const stop = (p: Page) => p.locator(".k-aitalk-box").getByRole("button", { name: "止める", exact: true });
const bubbles = (p: Page) => p.locator('.k-aitalk-rows > li:is([data-kind="me"], [data-kind="ai"])');
// 読み込み中の形と入れ替わる一瞬は 2 つあるので、見えている方だけを見る（K-2072）
const chat = (p: Page) => p.locator("section.k-room-chat").filter({ visible: true });
const STOPPED_TITLE = "AI は止まっています";
const STOPPED_TEXT = "会話とスレッドは読めますが、返事は進みません。運営が直しています。";
const THREAD_HINT = "このスレッドで高本のAI に伝える";
const OFF_HINT = "AI が動き出すと話せます";
/** このチケットの会話に書けない・見られない時の字 */
const NO_RIGHT = "このチケットを直す権限が無いので、AI と話せません";
const NO_TICKET = "このチケットは見られません";
const stoppedBand = (p: Page) => chat(p).locator(".k-callout").filter({ hasText: STOPPED_TITLE });
const crumbs = (p: Page) => p.getByRole("navigation", { name: "いまの場所", exact: true });
const built = (): boolean => readFileSync(join(ROOT, "apps/web/lib/built-routes.ts"), "utf8").includes('"/ai/skills"');

/** 見出しの字（本体は折り返しを止める字 U+2060 を字の間に入れるので、外して読む・k762-talk.spec.ts と同じ読み方） */
const plainOf = async (h: Locator): Promise<string | undefined> => (await h.textContent())?.replace(/\u2060/g, "");

test("K2015-UI-001 入口：/ai/thread を開くとタブ「話す」がいまの印で行き先 /ai/thread・一覧 3 行・いちばん新しい会話が開き、道は /ai/thread?c=<id>", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page);
  const talkTab = tabs(page).getByRole("link", { name: "話す", exact: true });
  await expect(talkTab).toHaveAttribute("aria-current", "page");
  await expect(talkTab).toHaveAttribute("href", "/ai/thread");
  await expect(tabs(page).getByRole("link", { name: "ようす", exact: true })).toHaveAttribute("href", "/ai");
  await expect(tabs(page).getByRole("link", { name: "やったこと", exact: true })).toHaveAttribute("href", "/ai/done");
  await expect(tabs(page).getByRole("link", { name: "知っていること" })).toHaveAttribute("href", "/knowledge");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(page.locator(".k-room-conv-group")).toHaveText(["今日", "それ以前"]);
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${C1}$`));
  expect(new URL(page.url()).pathname).toBe("/ai/thread");
  await expect.poll(() => m.talk.reads).toEqual([C1]);
});

test("K2015-UI-002 タブ「スキル」：作った道の表に /ai/skills が在れば「知っていること」の前にリンク（行き先 /ai/skills）・無ければ出ない", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page);
  const links = tabs(page).locator("a, button");
  if (built()) {
    await expect(links).toHaveText(["ようす", "話す", "やったこと", "スキル", "知っていること"]);
    const skill = tabs(page).getByRole("link", { name: "スキル", exact: true });
    await expect(skill).toHaveAttribute("href", "/ai/skills");
    await expect(skill).not.toHaveAttribute("aria-current", "page");
  } else {
    await expect(links).toHaveText(["ようす", "話す", "やったこと", "知っていること"]);
  }
});

test("K2015-UI-003 ふつうの会話：本体と同じ吹き出し・一覧に「スレッド」の行は 0・案内「高本のAI に話す」・言うと会話の言う口 1 回（体は { text } だけ）・チケットの口 0 回", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath(C1));
  await expect(bubbles(page)).toHaveCount(2);
  await expect(thread(page).locator(".k-aitalk-day")).toHaveCount(1);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(rowsOf(page).filter({ hasText: "スレッド" })).toHaveCount(0);
  await expect(sys(page)).toHaveCount(0);
  await expect(composerOf(page)).toHaveAttribute("placeholder", "高本のAI に話す");
  await composerOf(page).fill("続きを考えて");
  await send(page).click();
  await expect.poll(() => m.talk.says).toEqual([{ id: C1, body: { text: "続きを考えて" } }]);
  expect(m.tickets).toBe(0);
  expect(m.ticketSays).toEqual([]);
});

test("K2015-UI-004 スレッドを開く：一覧の先頭に「番号 題」「スレッド ・ いつ」（選んだ印・印の字なし）・日の見出しの次に始まりの知らせ・吹き出し 5 つ・案内「このスレッドで高本のAI に伝える」", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath());
  await expect(rowsOf(page)).toHaveCount(4);
  const first = rowsOf(page).nth(0);
  await expect(first.locator("b")).toHaveText(ROW_TITLE);
  await expect(first.locator("span")).toHaveText(ROW_SUB);
  await expect(first).toHaveAttribute("aria-current", "true");
  await expect(rowsOf(page).filter({ hasText: "スレッド" })).toHaveCount(1);
  const items = thread(page).locator("> li");
  await expect(items.nth(0)).toHaveAttribute("data-kind", "day");
  await expect(items.nth(1)).toHaveAttribute("data-kind", "note");
  await expect(items.nth(1)).toHaveText(START);
  await expect(sys(page)).toHaveCount(1);
  await expect(bubbles(page)).toHaveCount(5);
  await expect(composerOf(page)).toHaveAttribute("placeholder", THREAD_HINT);
  expect(m.talk.reads).toEqual([TCONV]);
  await expect.poll(() => m.tickets).toBe(1);
});

test("K2015-UI-005 スレッドで言う：チケットの言う口 1 回（体は { text } だけ）・会話の言う口 0・作る口 0・欄が空・?c は同じ・会話を読み直す", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath());
  await composerOf(page).fill("  あおば商店は来月から税込を先に書いて ");
  await send(page).click();
  await expect.poll(() => m.ticketSays).toEqual([{ text: "  あおば商店は来月から税込を先に書いて " }]);
  await expect(composerOf(page)).toHaveValue("");
  await expect.poll(() => m.talk.reads.length).toBe(2);
  expect(m.talk.reads).toEqual([TCONV, TCONV]);
  expect(m.talk.says).toEqual([]);
  expect(m.talk.creates).toBe(0);
  expect(page.url()).toMatch(new RegExp(`/ai/thread\\?c=${TCONV}$`));
});

test("K2015-UI-006 スレッドの知らせの行：口が who note の行を返せば、真ん中の 1 行で返した順に出る・返さなければ始まりの 1 行だけ", async ({
  page,
}) => {
  const m = await mockThread(page);
  m.talk.on.view = () => ({
    status: 200,
    body: {
      data: threadView({
        messages: [
          ...THREAD_MSGS(),
          msgOf({ who: "note", at: at(0, "09:42"), text: NOTE_WAIT }),
          msgOf({ who: "note", at: at(0, "09:43"), text: NOTE_LEARN }),
        ],
      }),
    },
  });
  await openThread(page, threadPath());
  await expect(sys(page)).toHaveText([START, NOTE_WAIT, NOTE_LEARN]);
  await expect(bubbles(page)).toHaveCount(5);

  m.talk.on.view = () => ({ status: 200, body: { data: threadView() } });
  await page.reload();
  await expect(sys(page)).toHaveText([START]);
});

for (const [label, reply] of [
  ["404", err(404, "NOT_FOUND")],
  ["503", err(503, "E-PAGE-003")],
] as const) {
  test(`K2015-UI-007 チケットが読めない（${label}）：読めない箱は出ず、行の題は会話の題・知らせは「チケットから始まったスレッド」・吹き出しは出て、書いて送れる`, async ({
    page,
  }) => {
    const m = await mockThread(page);
    m.on.ticket = () => reply;
    await openThread(page, threadPath());
    await expect(rowsOf(page).nth(0).locator("b")).toHaveText(CONV_TITLE);
    await expect(rowsOf(page).nth(0).locator("span")).toHaveText(ROW_SUB);
    await expect(sys(page)).toHaveText([START_BARE]);
    await expect(bubbles(page)).toHaveCount(5);
    await expect(chat(page).locator('.k-aitalk-start-box[role="alert"]')).toHaveCount(0);
    await composerOf(page).fill("続けて");
    await send(page).click();
    await expect.poll(() => m.ticketSays).toEqual([{ text: "続けて" }]);
  });
}

test("K2015-UI-008 古い行が残っている間は始まりの知らせを出さない・上の端まで巻いて読み切ると、いちばん上の日の見出しの次に出る", async ({
  page,
}) => {
  const m = await mockThread(page);
  m.talk.on.view = () => ({ status: 200, body: { data: threadView({ has_more: true }) } });
  m.talk.on.older = () => ({
    status: 200,
    body: { data: [msgOf({ who: "me", at: at(1, "18:00"), text: "請求書を下書きして" })], meta: { limit: 50 } },
  });
  await openThread(page, threadPath());
  await expect(bubbles(page)).toHaveCount(5);
  await expect(sys(page)).toHaveCount(0);
  await chat(page).locator(".k-aitalk-flow").hover();
  await page.mouse.wheel(0, -4000);
  await expect.poll(() => m.talk.olders.length).toBe(1);
  await expect(bubbles(page)).toHaveCount(6);
  const items = thread(page).locator("> li");
  await expect(items.nth(0)).toHaveAttribute("data-kind", "day");
  await expect(items.nth(1)).toHaveText(START);
  await expect(sys(page)).toHaveCount(1);
});

test("K2015-UI-009 スレッドから別の会話へ：行を押すとスレッドの行と始まりの知らせが消え（3 行）・ブラウザの戻るでスレッドがまた開き行が先頭に戻る", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page, threadPath());
  await expect(rowsOf(page)).toHaveCount(4);
  await rowsOf(page).filter({ hasText: "保守更新 3 社の更新案" }).click();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${C2}$`));
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(rowsOf(page).filter({ hasText: "スレッド" })).toHaveCount(0);
  await expect(sys(page)).toHaveCount(0);
  await page.goBack();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${TCONV}$`));
  await expect(rowsOf(page)).toHaveCount(4);
  await expect(rowsOf(page).nth(0).locator("b")).toHaveText(ROW_TITLE);
  await expect(sys(page)).toHaveText([START]);
});

test("K2015-UI-010 スレッドの言う口の断り：E-TALK-050・503 は帯「送れませんでした」と正本の文・E-TALK-012 は正本の文の注・403 と 404 は右のパネルと同じ字（E-PAGE-003 の文は出ない）。どれも書いた字は欄に残る", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath());
  const cases: [number, string, string, boolean][] = [
    [409, "E-TALK-050", msg("E-TALK-050"), true],
    [409, "E-TALK-012", msg("E-TALK-012"), false],
    [403, "FORBIDDEN", NO_RIGHT, false],
    [404, "NOT_FOUND", NO_TICKET, false],
    [503, "E-PAGE-003", msg("E-PAGE-003"), true],
  ];
  let n = 0;
  for (const [status, code, text, band] of cases) {
    m.on.ticketSay = () => err(status, code);
    await composerOf(page).fill(`断られる ${code}`);
    await send(page).click();
    await expect.poll(() => m.ticketSays.length).toBe(++n);
    await expect(chat(page)).toContainText(text);
    if (band) await expect(chat(page)).toContainText("送れませんでした");
    else await expect(chat(page)).not.toContainText("送れませんでした");
    if (status === 403 || status === 404) await expect(chat(page)).not.toContainText(msg("E-PAGE-003"));
    await expect(composerOf(page)).toHaveValue(`断られる ${code}`);
    expect(page.url()).toMatch(new RegExp(`/ai/thread\\?c=${TCONV}$`));
  }
  expect(m.talk.says).toEqual([]);
});

test("K2015-UI-011 スレッドで作業中：作業中の 1 行と［止める］・押すと止める口（会話の id）1 回・チケットの言う口 0 回", async ({
  page,
}) => {
  const m = await mockThread(page);
  m.talk.on.view = () => ({
    status: 200,
    body: {
      data: threadView({ work: working({ status: "請求書を直しています…" }), running_job_id: working().job_id }),
    },
  });
  await openThread(page, threadPath());
  await expect(thread(page).locator(".k-aitalk-work-text")).toHaveText("請求書を直しています…");
  await expect(send(page)).toHaveCount(0);
  await stop(page).click();
  await expect.poll(() => m.talk.stops).toEqual([TCONV]);
  expect(m.ticketSays).toEqual([]);
});

test("K2015-UI-012 スレッドの流れ：会話の id の流れを 1 本つなぎ、change で会話を読み直す（チケットは読み直さない）", async ({
  page,
}) => {
  const m = await mockThread(page);
  m.talk.on.stream = () => sse("ready", "change");
  await openThread(page, threadPath());
  await expect.poll(() => m.talk.reads.length).toBe(2);
  expect(m.talk.reads).toEqual([TCONV, TCONV]);
  await expect.poll(() => m.talk.streams).toEqual([TCONV]);
  await expect.poll(() => m.tickets).toBe(1);
});

test("K2015-UI-013 作る画面の会話（draft）を ?c で開く：スレッドの行も始まりの知らせも出ない・getTicket 0 回・言うと会話の言う口に届き E-TALK-011 は正本の文の注", async ({
  page,
}) => {
  const m = await mockThread(page);
  m.talk.on.say = () => err(409, "E-TALK-011");
  await openThread(page, threadPath(DCONV));
  await expect(rowsOf(page).filter({ hasText: "スレッド" })).toHaveCount(0);
  await expect(sys(page)).toHaveCount(0);
  await composerOf(page).fill("ここから話す");
  await send(page).click();
  await expect.poll(() => m.talk.says).toEqual([{ id: DCONV, body: { text: "ここから話す" } }]);
  await expect(chat(page)).toContainText(msg("E-TALK-011"));
  await expect(composerOf(page)).toHaveValue("ここから話す");
  expect(m.tickets).toBe(0);
  expect(m.ticketSays).toEqual([]);
});

test("K2015-UI-014 古いリンク：もう無い会話は「この会話はありません」・一覧は残る・getTicket 0 回・［＋ 新しく話す］で /ai/thread?new=1", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath(GONE));
  await expect(page.getByRole("heading", { name: "この会話はありません", exact: true })).toBeVisible();
  await expect(rowsOf(page)).toHaveCount(3);
  expect(m.tickets).toBe(0);
  await page.getByRole("button", { name: "＋ 新しく話す", exact: true }).click();
  await expectArrived(page, /\/ai\/thread\?new=1$/);
});

test("K2015-UI-015 会話もスレッドも無い：「何から始めますか」・送ると作る口 1 回 → 言う口 1 回・道は /ai/thread?c=<新しい id>", async ({
  page,
}) => {
  const m = await mockThread(page, { rows: [] });
  await openThread(page);
  await expect.poll(async () => plainOf(page.getByRole("heading", { level: 2 }))).toBe("何から始めますか");
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(rowsOf(page).nth(0)).toHaveText("新しい会話まだ何も話していません");
  await composerOf(page).fill("はじめまして");
  await send(page).click();
  await expect.poll(() => m.talk.creates).toBe(1);
  await expect.poll(() => m.talk.says).toEqual([{ id: C_NEW, body: { text: "はじめまして" } }]);
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${C_NEW}$`));
  expect(new URL(page.url()).pathname).toBe("/ai/thread");
});

test("K2015-UI-016 AI が止まっている：runs が down なら帯「AI は止まっています」・書く欄は書けない（案内「AI が動き出すと話せます」）・吹き出しは読める・書く口 0。degraded なら帯なしで書ける", async ({
  page,
  browser,
}) => {
  const m = await mockThread(page, { runs: "down" });
  await openThread(page, threadPath());
  const band = chat(page).locator(".k-callout").filter({ hasText: STOPPED_TITLE });
  await expect(band).toHaveCount(1);
  await expect(band).toContainText(STOPPED_TEXT);
  await expectDisabled(composerOf(page));
  await expect(composerOf(page)).toHaveAttribute("placeholder", OFF_HINT);
  await expectDisabled(send(page));
  await expect(bubbles(page)).toHaveCount(5);
  await expect(sys(page)).toHaveText([START]);
  expect(m.talk.room.writes).toEqual([]);

  const other = await browser.newPage();
  await mockThread(other, { runs: "degraded" });
  await openThread(other, threadPath());
  await expect(chat(other).locator(".k-callout").filter({ hasText: STOPPED_TITLE })).toHaveCount(0);
  await expect(composerOf(other)).toBeEnabled();
  await expect(composerOf(other)).toHaveAttribute("placeholder", THREAD_HINT);
  await other.close();
});

test("K2015-UI-017 PC がまだ × AI が止まっている：PC をつなぐ案内と帯「AI は止まっています」の両方・書く欄の案内は「PC をつなぐと話せます」で書けない", async ({
  page,
}) => {
  await mockThread(page, { pc: "none", runs: "down" });
  await openThread(page, threadPath());
  await expect(chat(page).locator(".k-callout").filter({ hasText: STOPPED_TITLE })).toHaveCount(1);
  await expect(chat(page).getByRole("link", { name: "PC をつなぐ（3 分）", exact: true })).toHaveAttribute(
    "href",
    "/setup/bridge",
  );
  await expectDisabled(composerOf(page));
  await expect(composerOf(page)).toHaveAttribute("placeholder", "PC をつなぐと話せます");
});

test("K2015-UI-018 メンバー：見出し「佐藤のAI」・書く欄「佐藤のAI に話す」・案内「このスレッドで佐藤のAI に伝える」・一覧の口の問い合わせは limit=30 と kinds=clone,ticket（K-2031 で替えた：一覧にスレッドを並べる）", async ({
  page,
}) => {
  const m = await mockThread(page, { name: "佐藤", fullName: "佐藤 花子" });
  await openThread(page, threadPath(), 1440, "佐藤のAI");
  await expect(composerOf(page, "佐藤のAI")).toHaveAttribute("placeholder", "このスレッドで佐藤のAI に伝える");
  await expect(rowsOf(page).nth(0).locator("b")).toHaveText(ROW_TITLE);
  await expect.poll(() => m.listQueries).toEqual([{ limit: "30", kinds: "clone,ticket" }]);
});

test("K2015-UI-019 スマホ（375）：?c 無しは一覧だけ・行を押すと会話の画面（/ai/thread?c=<id>）・「‹」で一覧へ（?c が消える）。スレッドを直に開くと頭の題が「番号 題」", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page, "/ai/thread", 375);
  await expect(page.locator(".k-room-talk")).toHaveAttribute("data-mview", "list");
  expect(new URL(page.url()).search).toBe("");
  await rowsOf(page).nth(0).click();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${C1}$`));
  await expect(page.locator(".k-room-talk")).toHaveAttribute("data-mview", "chat");
  await expect(page.locator(".k-room-head")).toHaveAttribute("data-mchat", "");
  await page.getByRole("button", { name: "会話の一覧へ戻る", exact: true }).click();
  await expectArrived(page, /\/ai\/thread$/);
  await expect(page.locator(".k-room-talk")).toHaveAttribute("data-mview", "list");

  await page.goto(threadPath());
  await expect(page.locator(".k-room-chat-title b")).toHaveText(ROW_TITLE);
  await expect(page.locator(".k-room-talk")).toHaveAttribute("data-mview", "chat");
  await expect(sys(page)).toHaveText([START]);
});

test("K2015-UI-020 幅 320・375・768・1024・1440 でスレッドを開く：横のはみ出し 0・書く欄が画面の中", async ({
  page,
}) => {
  await mockThread(page);
  for (const w of WIDTHS_ALL) {
    await openThread(page, threadPath(), w);
    await expect(sys(page)).toHaveText([START]);
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
    const box = await page.locator(".k-aitalk-box").boundingBox();
    const vp = page.viewportSize()!;
    expect(box, `幅 ${w}`).not.toBeNull();
    expect(box!.x, `幅 ${w}`).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, `幅 ${w}`).toBeLessThanOrEqual(vp.width);
    expect(box!.y + box!.height, `幅 ${w}`).toBeLessThanOrEqual(vp.height);
  }
});

test("K2015-UI-021 口の数：スレッドは 一覧 1・会話 1・チケット 1・流れ 1・頭 1・外枠 1・書く口 0・本人の Bridge 0。ふつうの会話はチケット 0・外枠 1", async ({
  page,
  browser,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath());
  await expect(sys(page)).toHaveText([START]);
  await expect.poll(() => m.talk.streams).toEqual([TCONV]);
  expect(m.talk.lists).toBe(1);
  expect(m.talk.reads).toEqual([TCONV]);
  await expect.poll(() => m.tickets).toBe(1);
  await expect.poll(() => m.talk.room.reads.me).toBe(1);
  await expect.poll(() => m.shells).toBe(1);
  expect(m.talk.olders).toEqual([]);
  expect(m.talk.room.writes).toEqual([]);
  expect(m.talk.room.bridge).toBe(0);

  const other = await browser.newPage();
  const n = await mockThread(other);
  await openThread(other, threadPath(C1));
  await expect(bubbles(other)).toHaveCount(2);
  await expect.poll(() => n.talk.streams).toEqual([C1]);
  expect(n.talk.lists).toBe(1);
  expect(n.talk.reads).toEqual([C1]);
  expect(n.tickets).toBe(0);
  await expect.poll(() => n.shells).toBe(1);
  await other.close();
});

test("K2015-UI-022 ログインしていない人は /login?next=%2Fai%2Fthread へ送られ、会話の口は呼ばない", async ({
  page,
}) => {
  const m = await mockThread(page);
  await page.addInitScript(() => window.localStorage.removeItem("kaname.token"));
  await page.goto(threadPath());
  await expectArrived(page, /\/login\?next=%2Fai%2Fthread/);
  expect(m.talk.lists).toBe(0);
  expect(m.talk.reads).toEqual([]);
  expect(m.tickets).toBe(0);
});

test("K2015-UI-023 本体 /ai/talk は今までどおり：タブは 5 つ（スキルは K-2021 で足した・話すは /ai/talk）・チケットの会話を開いてもスレッドにならず、言うのは会話の口・行を押すと /ai/talk?c=<id>", async ({
  page,
}) => {
  const m = await mockThread(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/ai/talk?c=${TCONV}`);
  await expect(page.getByRole("heading", { level: 1, name: "高本のAI", exact: true })).toBeVisible();
  await expect(tabs(page).locator("a, button")).toHaveText([
    "ようす",
    "話す",
    "やったこと",
    "スキル",
    "知っていること",
  ]);
  await expect(tabs(page).getByRole("link", { name: "話す", exact: true })).toHaveAttribute("href", "/ai/talk");
  await expect(bubbles(page)).toHaveCount(5);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(sys(page)).toHaveCount(0);
  await expect(composerOf(page)).toHaveAttribute("placeholder", "高本のAI に話す");
  m.talk.on.say = () => err(409, "E-TALK-011");
  await composerOf(page).fill("ここから");
  await send(page).click();
  await expect.poll(() => m.talk.says).toEqual([{ id: TCONV, body: { text: "ここから" } }]);
  expect(m.tickets).toBe(0);
  expect(m.ticketSays).toEqual([]);
  await rowsOf(page).nth(1).click();
  await expectArrived(page, new RegExp(`/ai/talk\\?c=${C2}$`));
});

test("K2015-UI-024 AI が人に聞いている（口が足されるまでの間）：問いはふつうの吹き出し 1 つ・「答えを待っています」の帯は出ない・書く欄は書ける", async ({
  page,
}) => {
  const ask =
    "値引きに応じるかどうかは、私では決められません。どうしますか？\n1. 値引きしない\n2. 1 割まで\n3. あなたが直接返す";
  const m = await mockThread(page);
  m.talk.on.view = () => ({
    status: 200,
    body: { data: threadView({ messages: [msgOf({ who: "ai", at: at(0, "09:21"), text: ask })] }) },
  });
  await openThread(page, threadPath());
  await expect(bubbles(page)).toHaveCount(1);
  await expect(bubbles(page).nth(0)).toHaveAttribute("data-kind", "ai");
  // 返事は書式つき（K-2060）：問いの 1 行と、番号の付いた選択肢 3 つ
  const reply = bubbles(page).nth(0).locator(".k-aitalk-reply");
  await expect(reply.locator("p").first()).toHaveText("値引きに応じるかどうかは、私では決められません。どうしますか？");
  await expect(reply.locator("ol > li")).toHaveText(["値引きしない", "1 割まで", "あなたが直接返す"]);
  await expect(chat(page)).not.toContainText("答えを待っています");
  await expect(composerOf(page)).toBeEnabled();
  await expect(composerOf(page)).toHaveAttribute("placeholder", THREAD_HINT);
});

test("K2015-UI-025 スレッドが止まった（PC が閉じている）：赤い帯「AI が止まりました」・書く欄は「PC を開くと話せます」で書けない（本体と同じ）", async ({
  page,
}) => {
  const m = await mockThread(page, { pc: "asleep" });
  m.talk.on.view = () => ({
    status: 200,
    body: { data: threadView({ stopped: { job_id: working().job_id, reason: "PC が閉じました" } }) },
  });
  await openThread(page, threadPath());
  await expect(chat(page).locator(".k-callout").filter({ hasText: "AI が止まりました" })).toHaveCount(1);
  await expectDisabled(composerOf(page));
  await expect(composerOf(page)).toHaveAttribute("placeholder", "PC を開くと話せます");
});

test("K2015-UI-026 二度押し：スレッドで答えが来る前に［送る］を 2 回押しても、チケットの言う口は 1 回・待つ間は押せない", async ({
  page,
}) => {
  const m = await mockThread(page);
  await openThread(page, threadPath());
  const open = m.hold();
  await composerOf(page).fill("二度押し");
  await send(page).dblclick();
  await expect.poll(() => m.ticketSays.length).toBe(1);
  await expectDisabled(send(page));
  open();
  await expect(composerOf(page)).toHaveValue("");
  await expect.poll(() => m.ticketSays).toEqual([{ text: "二度押し" }]);
});

test("K2015-UI-027 道のファイル：/ai/thread の page は入れ物 ThreadPage を置くだけ・入れ物は本体の RoomTalkPage を使う（写しを作らない）", () => {
  const pageSrc = readFileSync(join(ROOT, "apps/web/app/(work)/ai/thread/page.tsx"), "utf8");
  expect(pageSrc).toContain("ThreadPage");
  const box = readFileSync(join(ROOT, "apps/web/app/(work)/ai/thread/thread-page.tsx"), "utf8");
  expect(box).toContain("RoomTalkPage");
  expect(box).toContain('"/ai/thread"');
  expect(box).not.toContain("useSearchParams");
});

for (const [label, path, o] of [
  ["会話が 0 件", "/ai/thread", { runs: "down", rows: [] }],
  ["?new=1", "/ai/thread?new=1", { runs: "down" }],
] as [string, string, ThreadOptions][]) {
  test(`K2015-UI-028 AI が止まっている × 会話が空（${label}）：見出しは「何から始めますか」（「PC を」の字は出ない）・帯「AI は止まっています」・書く欄は「AI が動き出すと話せます」で書けない・書く口 0`, async ({
    page,
  }) => {
    const m = await mockThread(page, o);
    await openThread(page, path);
    await expect.poll(async () => plainOf(chat(page).getByRole("heading", { level: 2 }))).toBe("何から始めますか");
    await expect(chat(page)).not.toContainText("PC を");
    await expect(chat(page)).not.toContainText("つなぐまでは話せません");
    await expect(stoppedBand(page)).toHaveCount(1);
    await expect(stoppedBand(page)).toContainText(STOPPED_TEXT);
    await expectDisabled(composerOf(page));
    await expect(composerOf(page)).toHaveAttribute("placeholder", OFF_HINT);
    await expectDisabled(send(page));
    expect(m.talk.room.writes).toEqual([]);
    expect(m.talk.creates).toBe(0);
    expect(m.talk.says).toEqual([]);
  });
}

test("K2015-UI-029 作業中 × AI が止まっている：帯「AI は止まっています」と作業中の 1 行の両方・［送る］は無く［止める］が残り、押すと止める口（会話の id）1 回・チケットの言う口 0 回", async ({
  page,
}) => {
  const m = await mockThread(page, { runs: "down" });
  m.talk.on.view = () => ({
    status: 200,
    body: {
      data: threadView({ work: working({ status: "請求書を直しています…" }), running_job_id: working().job_id }),
    },
  });
  await openThread(page, threadPath());
  await expect(stoppedBand(page)).toHaveCount(1);
  await expect(thread(page).locator(".k-aitalk-work-text")).toHaveText("請求書を直しています…");
  await expect(send(page)).toHaveCount(0);
  await expect(stop(page)).toBeEnabled();
  await stop(page).click();
  await expect.poll(() => m.talk.stops).toEqual([TCONV]);
  expect(m.ticketSays).toEqual([]);
});

test("K2015-UI-030 パンくず：/ai/thread は「高本のAI」だけ（「話す」は無い）・本体 /ai/talk は「高本のAI」と「話す」（今までどおり）", async ({
  page,
}) => {
  await mockThread(page);
  await openThread(page, threadPath());
  await expect(crumbs(page).getByText("高本のAI", { exact: true })).toHaveCount(1);
  await expect(crumbs(page).getByText("話す", { exact: true })).toHaveCount(0);

  await page.goto(`/ai/talk?c=${C1}`);
  await expect(page.getByRole("heading", { level: 1, name: "高本のAI", exact: true })).toBeVisible();
  await expect(crumbs(page).getByText("高本のAI", { exact: true })).toHaveCount(1);
  await expect(crumbs(page).getByText("話す", { exact: true })).toHaveCount(1);
});
