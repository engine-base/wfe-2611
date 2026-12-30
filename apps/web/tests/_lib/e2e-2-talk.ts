// K-2068 の端から端の試験の道具（受け持ち e2e-2・会話の星と探す P-08・右のパネル P-09）。PC の形と iPhone の形が同じ流れを通る。
//   AI の答えだけは作り物：本物の Bridge の輪を回し、CLI を偽物に差す（e2e-2.ts の startTalkBridge）。送る・星・探す・移すの口と DB は本物
import { expect, type Locator, type Page } from "@playwright/test";
import { boxOf, mineOf } from "./agent-talk";
import { uniq } from "./api";
import { expectArrived } from "./arrive";
import { dock, dockBox, dockClose, dockTabs, dockTalk, showDock } from "./dock";
import { button, menuOf, openTalkAt, press, type Hand } from "./e2e-2";
import { CREATE_TICKET_RE, answered, fillRequired, makeBtn, makeTicket, openCreateFromMenu } from "./f4-flow";
import type { Newcomer } from "./newcomer";
import { expandBtn, moveLink } from "../k/peek-kit";

/** 偽の CLI の返事（scripts/dev/fake-claude-demo.mjs のふつうの答え）と、それが書き終わるまで */
const REPLY = /9 月の請求のまとめ/;
const SLOW = { timeout: 40_000 };
const SAY_RE = /^\/api\/v1\/conversations\/[^/]+\/messages$/;
const CONV_RE = /^\/api\/v1\/conversations\/[^/]+$/;
const DRAFT_SAY_RE = /^\/api\/v1\/ticket_draft_conversations\/[^/]+\/messages$/;
const ADOPT_RE = /^\/api\/v1\/ticket_draft_conversations\/[^/]+\/adopt$/;
const main = (page: Page): Locator => page.locator("#k-main");
const send = (at: Locator): Locator => button(at, "送る");

/** 書いた字を送る。PC は Enter、iPhone の形は送るボタン（Enter は改行なので） */
const submit = (h: Hand, at: Locator, write: Locator): Promise<void> =>
  h.phone ? send(at).tap() : write.press("Enter");
/** 最後に送った言葉より後ろの、書き終わった返事（書きかけは data-live を持つ） */
const answerOf = (at: Locator): Locator =>
  mineOf(at).last().locator("xpath=following-sibling::li[@data-kind='ai'][not(.//*[@data-live])]").last();
/** 返事が書き終わり、次を送れる形に戻るまで待つ */
async function replied(at: Locator): Promise<void> {
  await expect(answerOf(at), "AI の答えが書き終わる").toContainText(REPLY, SLOW);
  await expect(send(at)).toBeVisible();
}

// ---------------------------------------------------------------- P-08 会話の星と探す
/** 題は最初の言葉の頭 40 字（features/F5 の会話の題と同じ）。合い言葉はその後ろに置き、中身で探した事が分かるようにする */
const titleOf = (text: string): string => text.replace(/\s+/g, " ").slice(0, 40);

/** 「話す」の画面で、新しい会話を 1 つ始める */
async function startTalk(h: Hand, me: Newcomer, text: string): Promise<void> {
  const at = main(h.page);
  await openTalkAt(h, me, "/ai/talk?new=1", "main");
  const write = boxOf(at, `${me.name}のAI`);
  await write.fill(text);
  await submit(h, at, write);
  await expectArrived(h.page, (u) => Boolean(u.searchParams.get("c")), { message: "送ると新しい会話の道になる" });
  await expect(mineOf(at).last()).toContainText(text);
  await replied(at);
}

export async function starFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const tail = "配る物と並べ方と当日の流れを、順に決めたいと思っています。合い言葉は";
  const show = `展示会の準備を相談します ${uniq()}。${tail}やまぶき`;
  const study = `研修の予定を相談します ${uniq()}。${tail}あさがお`;
  for (const [text, word] of [
    [show, "やまぶき"],
    [study, "あさがお"],
  ] as const) {
    expect(titleOf(text), "合い言葉は題に入らない").not.toContain(word);
    await startTalk(h, me, text);
  }

  expect((await page.goto("/ai/talk"))?.status()).toBe(200);
  const list = page.getByRole("navigation", { name: "会話の一覧", exact: true });
  const lines = list.locator(".k-room-conv-line");
  const star = (text: string): Locator => button(list, `「${titleOf(text)}」に星をつける`);
  await expect(lines).toHaveCount(2);
  await expect(star(show)).toHaveAttribute("aria-pressed", "false");
  const saved = answered(page, "PATCH", CONV_RE);
  await press(h, star(show));
  expect((await saved).status(), "星の口が受ける").toBe(200);
  await expect(star(show)).toHaveAttribute("aria-pressed", "true");

  const only = button(list, "星をつけた会話");
  await press(h, only);
  await expect(only).toHaveAttribute("aria-pressed", "true");
  await expect(lines, "星の会話だけになる").toHaveCount(1);
  await expect(lines).toContainText("展示会の準備");
  await press(h, only);
  await expect(lines).toHaveCount(2);

  const find = button(list, "会話を探す");
  await press(h, find);
  await expect(find).toHaveAttribute("aria-expanded", "true");
  await list.getByRole("searchbox", { name: "会話を探す", exact: true }).fill("あさがお");
  await expect(lines, "話した中身の言葉で当たる").toHaveCount(1);
  await expect(lines).toContainText("研修の予定");
  await expect(lines.locator(".k-room-conv-hit mark")).toHaveText("あさがお");

  await page.reload();
  await expect(lines).toHaveCount(2);
  await expect(star(show), "読み直しても星が残る").toHaveAttribute("aria-pressed", "true");
  await expect(star(study)).toHaveAttribute("aria-pressed", "false");
}

// ---------------------------------------------------------------- P-09 右のパネルを画面をまたいで使う
/** メニューから、読み込み直さずにチケットの一覧へ移る */
async function toTickets(h: Hand): Promise<void> {
  const { page } = h;
  const link = h.phone
    ? page.getByRole("navigation", { name: "下のタブ", exact: true }).locator('a[href^="/tickets"]').first()
    : (await menuOf(h)).locator('a.k-nav-item[title="チケット"]');
  await press(h, link);
  await expectArrived(page, (u) => u.pathname === "/tickets", { message: "チケットの一覧へ移る" });
}
const seeing = (page: Page): Locator => dockTalk(page).locator(".k-aitalk-seeing");

export async function dockFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const title = `見積を直す ${uniq()}`;
  const id = await makeTicket(page, me, title);
  await openTalkAt(h, me, "/approvals", "dock");
  const talk = dockTalk(page);
  const write = dockBox(page, `${me.name}のAI`);
  const [first, second] = [`来週の段取りを相談します ${uniq()}`, "二行目も一緒に送ります"];

  // 改行：PC は Shift+Enter、iPhone の形は Enter。どちらも送らない
  await write.fill(first);
  await write.press(h.phone ? "Enter" : "Shift+Enter");
  await write.pressSequentially(second);
  await expect(write, "改行が入り、まだ送らない").toHaveValue(`${first}\n${second}`);
  await expect(mineOf(talk)).toHaveCount(0);
  await expect(seeing(page)).toContainText("見ている：承認待ち");
  const said = page.waitForRequest((r) => r.method() === "POST" && SAY_RE.test(new URL(r.url()).pathname));
  await submit(h, talk, write);
  expect((await said).postDataJSON(), "見ている物を添えて送る").toMatchObject({ seeing: { label: "承認待ち" } });
  await expect(write, "送ると欄が空になる").toHaveValue("");
  await expect(mineOf(talk).last()).toContainText(second);
  await replied(talk);

  // 書きかけのまま、別の画面へ
  const draft = `このチケットの続きを相談します ${uniq()}`;
  await write.fill(draft);
  await toTickets(h);
  await showDock(page, "ai");
  await expect(mineOf(talk).last(), "移っても会話が続く").toContainText(first);
  await expect(write, "移っても書きかけが残る").toHaveValue(draft);
  await press(h, dockClose(page));
  await expect(dock(page)).toBeHidden();

  // チケットの詳細：2 つのタブ
  await press(h, main(page).getByRole("link", { name: title }).first());
  await expectArrived(page, (u) => Boolean(u.searchParams.get("open")), { message: "題名を押すと窓が開く" });
  await press(h, expandBtn(page));
  await press(h, moveLink(page));
  await expectArrived(page, (u) => u.pathname === `/tickets/${id}`, { message: "窓から詳細へ移る" });
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  await showDock(page, "talk");
  await expect(dockTabs(page).getByRole("button")).toHaveCount(2);
  await expect(dock(page).getByRole("feed", { name: "やり取り" })).toBeVisible();
  await expect(talk).toBeHidden();
  await showDock(page, "ai");
  await expect(write, "タブを替えても書きかけが残る").toHaveValue(draft);

  // 見ている物を外して送る
  await expect(seeing(page)).toContainText(title);
  await press(h, button(seeing(page), "見ている物を添えない"));
  await expect(seeing(page)).toHaveCount(0);
  const bare = page.waitForRequest((r) => r.method() === "POST" && SAY_RE.test(new URL(r.url()).pathname));
  await submit(h, talk, write);
  expect((await bare).postDataJSON(), "外すと、見ている物を送らない").not.toHaveProperty("seeing");
  await expect(mineOf(talk).last()).toContainText(draft);
  await replied(talk);

  const kept = async (at: Locator): Promise<void> => {
    await expect(mineOf(at)).toHaveCount(2);
    await expect(mineOf(at).first()).toContainText(first);
    await expect(mineOf(at).last()).toContainText(draft);
    await expect(answerOf(at)).toContainText(REPLY);
  };
  await page.reload();
  await showDock(page, "ai");
  await kept(talk);
  expect((await page.goto("/ai/thread"))?.status()).toBe(200);
  await press(h, main(page).locator("button.k-room-conv").filter({ hasText: "来週の段取りを相談します" }));
  await expectArrived(page, (u) => Boolean(u.searchParams.get("c")), { message: "前の会話を開く" });
  await kept(main(page));
}

/** 作る画面でも同じパネルで話し、作ると会話がチケットに付く */
export async function createTalkFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  await openTalkAt(h, me, "/approvals", "dock");
  if (h.phone) {
    expect((await page.goto("/tickets"))?.status()).toBe(200);
    const tabs = page.getByRole("navigation", { name: "下のタブ", exact: true });
    await press(h, button(tabs, "チケットを作る"));
  } else await openCreateFromMenu(page);
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toBeVisible();
  await press(h, button(page.locator(".k-create-how"), "AI と話して作る"));
  await expectArrived(page, (u) => u.searchParams.get("how") === "ai", { message: "会話つきで作る形になる" });
  const chat = dock(page).getByRole("region", { name: "AI との会話", exact: true });
  await expect(chat, "会話は右のパネルの中に出る").toBeVisible();
  await expect(chat.locator(".k-aitalk-seeing")).toContainText("作りかけのチケット");
  const text = `見学会の案内を送る仕事です ${uniq()}`;
  await chat.getByRole("textbox", { name: /AI に話す$/ }).fill(text);
  const said = answered(page, "POST", DRAFT_SAY_RE);
  await press(h, send(chat));
  expect((await said).status(), "作る画面の会話の口が受ける").toBe(201);
  await expect(mineOf(chat).last()).toContainText(text);
  await replied(chat);
  if (h.phone) {
    // スマホの会話は画面いっぱいに出るので、閉じて欄に戻る
    await press(h, dockClose(page));
    await expect(dock(page)).toBeHidden();
  }
  const title = `見学会の案内 ${uniq()}`;
  await fillRequired(page, me, title);
  const made = answered(page, "POST", CREATE_TICKET_RE);
  const adopted = answered(page, "POST", ADOPT_RE);
  await press(h, makeBtn(page));
  expect((await made).status(), "作る口が受ける").toBe(201);
  expect((await adopted).status(), "会話をチケットへ移す口が受ける").toBe(201);
  await expectArrived(page, /\/tickets\/[0-9a-f-]{36}\?ai=1$/, { message: "作ったチケットへ移る" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  expect((await page.goto("/ai/thread"))?.status()).toBe(200);
  await press(h, main(page).locator("button.k-room-conv").filter({ hasText: title }));
  await expectArrived(page, (u) => Boolean(u.searchParams.get("c")), { message: "そのチケットの会話を開く" });
  await expect(mineOf(main(page)).first(), "作る時に話した言葉が残る").toContainText(text);
}
