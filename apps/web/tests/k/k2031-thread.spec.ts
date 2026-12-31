// K-2031「本線に入れた画面と下絵の違いの直し」のうち、会話（スレッド）/ai/thread の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-clone-thread（features/V2/clone-thread）の状態 default・ask・member。
//   K-2015 で出していなかった物：一覧に開いていないスレッドも並ぶ・行の印・AI があなたの答えを待っている帯。
//   口は網の手前で差し替える（clone-thread-mock.ts）。一覧の口 listConversations は kinds=clone,ticket で呼ばれ、行に talk_kind と thread が付く。
//   画面に見えた物から裏の終わりを推さない：口が呼ばれた回数と問い合わせを待ってから字を見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2031.md の表と 1 対 1
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { C2, at, msgOf } from "./talk-mock";
import {
  C1,
  TCONV,
  TICKET_T,
  composerOf,
  mockThread,
  openThread,
  rowsOf,
  sys,
  threadPath,
  threadView,
  type ThreadMock,
} from "./clone-thread-mock";

const T149 = "0193c5a0-0000-7000-8000-0000000c0149";
const T140 = "0193c5a0-0000-7000-8000-0000000c0140";
const T131 = "0193c5a0-0000-7000-8000-0000000c0131";
// 読み込み中の形と入れ替わる一瞬は 2 つあるので、見えている方だけを見る（K-2072）
const chat = (p: Page) => p.locator("section.k-room-chat").filter({ visible: true });
const WAIT_TITLE = "高本のAI があなたの答えを待っています";
const WAIT_TEXT = "下の欄に答えを書いて送ると、続きを進めます。";
const WAIT_HINT = "答えを書いて送る";
const THREAD_HINT = "このスレッドで高本のAI に伝える";
const waitBand = (p: Page) => chat(p).locator(".k-callout").filter({ hasText: WAIT_TITLE });

type Mark = "approval" | "waiting_answer" | "working" | "done" | null;
const conv = (id: string, title: string, when: string) => ({
  id,
  title,
  updated_at: when,
  last_text: "",
  talk_kind: "clone",
  thread: null,
});
const thr = (id: string, number: string, title: string, mark: Mark, when: string, ticket: string = TICKET_T) => ({
  id,
  title: "チケットの会話",
  updated_at: when,
  last_text: "",
  talk_kind: "ticket",
  thread: { ticket_id: ticket, number, title, mark },
});
/** 下絵 sample.ts の一覧と同じ並び（新しい順）：ふつうの会話 2 つとスレッド 4 つ */
const ROWS = (mark152: Mark = "approval") => [
  conv(C1, "来週の段取りの相談", at(0, "10:12")),
  thr(TCONV, "EG-152", "あおば商店 請求書の作成", mark152, at(0, "09:42")),
  thr(T149, "EG-149", "ひかり亭 問い合わせへの返信", "waiting_answer", at(0, "09:21")),
  thr(T140, "EG-140", "案件サイト 新着の取り込み", "working", at(1, "15:00")),
  conv(C2, "提案書の言い回し", at(2, "11:00")),
  thr(T131, "EG-131", "さくら工務店 着手金の請求書", "done", at(3, "11:00")),
];
function withRows(m: ThreadMock, rows: unknown[]): void {
  m.talk.on.list = () => ({ status: 200, body: { data: rows, meta: { limit: 30, cursor: null } } });
}
const titles = (p: Page) => rowsOf(p).locator("b");
const subs = (p: Page) => rowsOf(p).locator("span");

test("K2031-UI-040 一覧にスレッドが並ぶ：口の返した順に 6 行（ふつうの会話 2・スレッド 4）・スレッドの題は「番号 題」・補足は「スレッド ・ 印 ・ いつ」（承認待ちへ／あなたの答え待ち／高本のAIが直している／終わり）・ふつうの会話は「いつ」だけ・開いているスレッドの行は 1 つだけで選んだ印", async ({
  page,
}) => {
  const m = await mockThread(page);
  withRows(m, ROWS());
  await openThread(page, threadPath());
  await expect(rowsOf(page)).toHaveCount(6);
  await expect(titles(page)).toHaveText([
    "来週の段取りの相談",
    "EG-152 あおば商店 請求書の作成",
    "EG-149 ひかり亭 問い合わせへの返信",
    "EG-140 案件サイト 新着の取り込み",
    "提案書の言い回し",
    "EG-131 さくら工務店 着手金の請求書",
  ]);
  await expect(subs(page).nth(0)).toHaveText("今日 10:12");
  await expect(subs(page).nth(1)).toHaveText("スレッド ・ 承認待ちへ ・ 今日 09:42");
  await expect(subs(page).nth(2)).toHaveText("スレッド ・ あなたの答え待ち ・ 今日 09:21");
  await expect(subs(page).nth(3)).toHaveText(/^スレッド ・ 高本のAIが直している ・ /);
  await expect(subs(page).nth(5)).toHaveText(/^スレッド ・ 終わり ・ /);
  await expect(rowsOf(page).filter({ hasText: "EG-152" })).toHaveCount(1);
  await expect(rowsOf(page).nth(1)).toHaveAttribute("aria-current", "true");
  await expect.poll(() => m.listQueries).toEqual([{ limit: "30", kinds: "clone,ticket" }]);
});

test("K2031-UI-041 印が無いスレッド（mark が null）は「スレッド ・ いつ」だけ・一覧の答えに開いているスレッドの行が無い時は今までどおり先頭に 1 行足す（印なし・行は 2 つにならない）", async ({
  page,
}) => {
  const m = await mockThread(page);
  withRows(m, ROWS(null));
  await openThread(page, threadPath());
  await expect(subs(page).nth(1)).toHaveText("スレッド ・ 今日 09:42");
  withRows(m, [conv(C1, "来週の段取りの相談", at(0, "10:12"))]);
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(2);
  await expect(titles(page).nth(0)).toHaveText("EG-152 あおば商店 請求書の作成");
  await expect(subs(page).nth(0)).toHaveText("スレッド ・ 今日 09:42");
});

test("K2031-UI-042 開いていないスレッドの行を押す：道が /ai/thread?c=<その会話の id> になり、その会話を 1 回読んでスレッドとして開く（選んだ印が移る）。ふつうの会話の行を押すと「…から始まったスレッド」の行は出ない", async ({
  page,
}) => {
  const m = await mockThread(page);
  withRows(m, ROWS());
  m.talk.on.view = (id) => ({
    status: 200,
    body: {
      data:
        id === C1 || id === C2
          ? { ...threadView({}, { id, title: "来週の段取りの相談", talk_kind: "clone", ticket_id: null }) }
          : threadView({}, { id }),
    },
  });
  await openThread(page, threadPath());
  await rowsOf(page).nth(2).click();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${T149}$`));
  await expect.poll(() => m.talk.reads).toContain(T149);
  await expect(rowsOf(page).nth(2)).toHaveAttribute("aria-current", "true");
  await expect(rowsOf(page).nth(1)).not.toHaveAttribute("aria-current", "true");
  await rowsOf(page).nth(0).click();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${C1}$`));
  await expect.poll(() => m.talk.reads).toContain(C1);
  await expect(rowsOf(page).nth(0)).toHaveAttribute("aria-current", "true");
  await expect(sys(page).filter({ hasText: "から始まったスレッド" })).toHaveCount(0);
  await expect(rowsOf(page)).toHaveCount(6);
});

test("K2031-UI-043 AI があなたの答えを待っている（開いているスレッドの印が waiting_answer）：書く欄の上に帯「高本のAI があなたの答えを待っています」「下の欄に答えを書いて送ると、続きを進めます。」・案内は「答えを書いて送る」・書く欄は書ける。送るとチケットの言う口 1 回・一覧を読み直して印が替われば帯が消える", async ({
  page,
}) => {
  const m = await mockThread(page);
  withRows(m, ROWS("waiting_answer"));
  m.talk.on.view = () => ({
    status: 200,
    body: {
      data: threadView({
        messages: [
          msgOf({
            who: "ai",
            at: at(0, "09:21"),
            text: "値引きに応じるかどうかは、私では決められません。どうしますか？",
          }),
        ],
      }),
    },
  });
  await openThread(page, threadPath());
  await expect(waitBand(page)).toHaveCount(1);
  await expect(waitBand(page)).toContainText(WAIT_TEXT);
  await expect(composerOf(page)).toHaveAttribute("placeholder", WAIT_HINT);
  await expect(composerOf(page)).toBeEditable();
  const lists = m.listQueries.length;
  withRows(m, ROWS("working"));
  await composerOf(page).fill("1 割まで");
  // K-2060：書く欄は共通の部品 AiTalk（.k-aitalk-box）
  await page.locator(".k-aitalk-box").getByRole("button", { name: "送る", exact: true }).click();
  await expect.poll(() => m.ticketSays.length).toBe(1);
  await expect.poll(() => m.listQueries.length).toBeGreaterThan(lists);
  await expect(waitBand(page)).toHaveCount(0);
  await expect(composerOf(page)).toHaveAttribute("placeholder", THREAD_HINT);
});

test("K2031-UI-044 答え待ちでないスレッド（承認待ちへ・直している・終わり・印なし）と、ふつうの会話では帯「…あなたの答えを待っています」は出ず、案内は今までどおり", async ({
  page,
}) => {
  const m = await mockThread(page);
  for (const mark of ["approval", "working", "done", null] as const) {
    withRows(m, ROWS(mark));
    await openThread(page, threadPath());
    await expect(composerOf(page)).toHaveAttribute("placeholder", THREAD_HINT);
    await expect(waitBand(page)).toHaveCount(0);
  }
});

test("K2031-UI-045 本体 /ai/talk は今までどおり：一覧の口の問い合わせに kinds は無く（limit=30 だけ）、口が thread を返さない行は題と「いつ」だけ", async ({
  page,
}) => {
  const m = await mockThread(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ai/talk");
  await expect(page.getByRole("heading", { level: 1, name: "高本のAI", exact: true })).toBeVisible();
  await expect.poll(() => m.listQueries.length).toBeGreaterThan(0);
  for (const q of m.listQueries) expect(q).toEqual({ limit: "30" });
  await expect(rowsOf(page).filter({ hasText: "スレッド" })).toHaveCount(0);
});

test("K2031-UI-046 スマホ（375）：?c 無しは一覧だけで、スレッドの行も印つきで並ぶ。行を押すと会話の画面（/ai/thread?c=<id>）・横のはみ出し 0", async ({
  page,
}) => {
  const m = await mockThread(page);
  withRows(m, ROWS());
  await openThread(page, "/ai/thread", 375);
  await expect(rowsOf(page)).toHaveCount(6);
  await expect(subs(page).nth(2)).toHaveText("スレッド ・ あなたの答え待ち ・ 今日 09:21");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
    0,
  );
  await rowsOf(page).nth(1).click();
  await expectArrived(page, new RegExp(`/ai/thread\\?c=${TCONV}$`));
});
