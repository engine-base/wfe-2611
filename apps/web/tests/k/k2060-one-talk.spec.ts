// K-2060「AI と会話する所を 1 つの共通の部品 AiTalk に差し替える」のうち、はじめの設定の 2 か所と、6 か所の狭い幅の試験（実 Chrome）。
//   行 K2060-UI-003・K2060-UI-004（11_tickets/K-2060.md）。
//   はじめの設定は本物の口と DB・本物の Bridge の輪で開き、CLI だけ偽物（scripts/dev/fake-claude-demo.mjs。「聞いて」で質問 2 問・「消して」で許可の問い）。
//   部屋・スレッド・チケットの右・作る画面の右は、口を網の手前で差し替える（K-2060 のほかの 2 つの試験と同じ道具）。
//   資料・声・モデル・書き直しなどの細かい働きは screens/qa-c-onboard.spec.ts が見る。固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { startAgentBridge, type AgentBridge } from "../_lib/agent-bridge";
import { boxOf, flowOf, mineOf, repliesOf, sayTo, talkOf, workOf } from "../_lib/agent-talk";
import { admin, ensureGoalKind, hideRealBridge, loginAs, setupStep, signupViaApi } from "../_lib/api";
import { showDock } from "../_lib/dock";
import { openTicket } from "../features/F5/approve-complete.harness";
import { C1, TCONV, mockThread, openThread } from "./clone-thread-mock";
import { openCreate } from "./create-mock";
import { howAi, mockCreateTalk } from "./create-talk-mock";
import { overflowX } from "./room-mock";
import { mockTicketTalk, session } from "./ticket-talk-mock";

let bridges: AgentBridge[] = [];
test.afterEach(() => {
  for (const b of bridges) b.stop();
  bridges = [];
});

type Who = Awaited<ReturnType<typeof signupViaApi>>;
/** はじめの設定の途中の人。PC はつながっている（たたき台に目標が 1 件ある） */
async function newcomer(page: Page): Promise<Who> {
  await hideRealBridge(page);
  const u = await signupViaApi();
  bridges.push(await startAgentBridge(u.token));
  await setupStep(u.memberId, 2);
  await ensureGoalKind();
  await admin(
    "insert into goals (tenant_id, scope_id, kind_id, period_start, period_end, target_value, created_by) values ($1, $2, 'seed', '2026-10-01', '2026-12-31', 12000000, $3)",
    [u.tenantId, u.scopeId, u.memberId],
  );
  await loginAs(page, u.token);
  return u;
}
const openInterview = async (page: Page): Promise<void> => {
  await page.goto("/onboard/interview");
  await expect(boxOf(page)).toBeEnabled({ timeout: 20_000 });
};
const openDraftTalk = async (page: Page): Promise<void> => {
  await page.goto("/onboard/draft");
  await page.locator("[data-card='goals']").getByRole("button", { name: "会話で直す" }).click({ timeout: 20_000 });
  await expect(boxOf(page)).toBeEnabled({ timeout: 20_000 });
};

/** 会話の区画の中で、縦に巻ける箱の名前（書く欄の字の箱は除く） */
const scrollers = (talk: Locator): Promise<string[]> =>
  talk.evaluate((root) =>
    [root, ...root.querySelectorAll("*")]
      .filter((e) => !(e instanceof HTMLTextAreaElement) && /^(auto|scroll)$/.test(getComputedStyle(e).overflowY))
      .filter((e) => e.scrollHeight > e.clientHeight + 1)
      .map((e) => (e instanceof HTMLElement ? e.className : e.tagName)),
  );

const WIZARD = [
  { name: "自分のAIと話す", open: openInterview },
  { name: "たたき台を確かめる（会話で直す）", open: openDraftTalk },
] as const;

for (const place of WIZARD) {
  test(`K2060-UI-003 ${place.name}：共通の書く欄が 1 つだけ出て、質問カードに答えると続きが返る`, async ({ page }) => {
    await newcomer(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await place.open(page);
    await expect(talkOf(page)).toHaveCount(1);
    await expect(page.locator("textarea")).toHaveCount(1);
    // ここでは PC の働きが使えるので、足す（資料・@）と許可の選びが在る
    await expect(page.getByRole("button", { name: "足す", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "許可：毎回聞く", exact: true })).toBeVisible();

    await sayTo(page, "請求書のこと聞いて");
    await expect(mineOf(page).last()).toContainText("請求書のこと聞いて");
    await expect(boxOf(page), "送れたら欄は空になる").toHaveValue("");
    const card = talkOf(page).getByRole("group", { name: "自分のAIからの問い合わせ" });
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.getByRole("radio", { name: /10 月/ }).click();
    await card.getByRole("button", { name: "次へ" }).click();
    await card.getByRole("checkbox", { name: /見積書/ }).click();
    await card.getByRole("button", { name: "送る", exact: true }).click();
    await expect(card, "答えたら問いは消える").toHaveCount(0, { timeout: 20_000 });
    await expect(repliesOf(page).last()).toContainText("10 月", { timeout: 20_000 });
    await expect(repliesOf(page).last()).toContainText("見積書");
  });

  test(`K2060-UI-003 ${place.name}：許可の問いに答えられる（許可しないは一言が届き、今回だけ許可は続きが動く）`, async ({
    page,
  }) => {
    await newcomer(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await place.open(page);
    const ask = talkOf(page).getByRole("group", { name: "許可の問い" });

    await sayTo(page, "下書きを消して");
    await expect(ask).toBeVisible({ timeout: 20_000 });
    await expect(ask, "何をするかが読める").toContainText("rm -rf 請求書/下書き");
    await expect(workOf(page)).toContainText("許可を待っています");
    await page.getByRole("textbox", { name: "一言添える" }).fill("控えを取ってから");
    await ask.getByRole("button", { name: "許可しない" }).click();
    await expect(ask).toHaveCount(0, { timeout: 20_000 });
    await expect(repliesOf(page).last()).toContainText("控えを取ってから", { timeout: 20_000 });
    await expect(workOf(page)).toHaveCount(0, { timeout: 20_000 });

    await sayTo(page, "もう一度、下書きを消して");
    await expect(ask).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("textbox", { name: "一言添える" }), "前の一言は残らない").toHaveValue("");
    await ask.getByRole("button", { name: "今回だけ許可" }).click();
    await expect(ask).toHaveCount(0, { timeout: 20_000 });
    await expect(repliesOf(page).last()).toContainText("消しました", { timeout: 20_000 });
  });
}

test("K2060-UI-003 はじめの設定の 2 か所は同じ 1 本の会話。流れる箱は 1 つだけで、書く欄は下に残る", async ({
  page,
}) => {
  const u = await newcomer(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInterview(page);
  await sayTo(page, "うちは受託の会社です");
  await expect(repliesOf(page).last()).toBeVisible({ timeout: 30_000 });
  await expect(workOf(page)).toHaveCount(0, { timeout: 30_000 });
  // 画面に収まらない長さにする
  await admin(
    `insert into messages (tenant_id, conversation_id, body, kind, created_at)
     select c.tenant_id, c.id, g || ' 行目の言葉です', case when g % 2 = 0 then 'human' else 'ai' end, now() - interval '1 hour' + g * interval '1 second'
       from conversations c, generate_series(1, 40) g where c.owner_member_id = $1`,
    [u.memberId],
  );
  for (const place of WIZARD) {
    await place.open(page);
    await expect(mineOf(page).filter({ hasText: "うちは受託の会社です" }), place.name).toHaveCount(1);
    await expect.poll(() => scrollers(talkOf(page)), place.name).toEqual(["k-aitalk-flow"]);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
      `${place.name}：頁は流れない`,
    ).toBeLessThanOrEqual(1);
    for (const top of [true, false]) {
      await flowOf(page).evaluate((e, t) => e.scrollTo(0, t ? 0 : e.scrollHeight), top);
      await expect(page.locator(".k-aitalk-box"), place.name).toBeInViewport({ ratio: 1 });
    }
  }
});

/** 狭い幅で開く 6 か所 */
const NARROW: readonly { name: string; open: (page: Page, width: number) => Promise<void> }[] = [
  {
    name: "AI と話す",
    open: async (page, width) => {
      await mockThread(page);
      await openThread(page, `/ai/talk?c=${C1}`, width);
    },
  },
  {
    name: "スレッド",
    open: async (page, width) => {
      await mockThread(page);
      await openThread(page, `/ai/thread?c=${TCONV}`, width);
    },
  },
  {
    name: "チケットの詳細の右",
    open: async (page, width) => {
      await mockTicketTalk(page, { session: session() });
      await openTicket(page, width);
      await showDock(page, "ai");
    },
  },
  {
    name: "チケットを作る画面の右",
    open: async (page, width) => {
      await mockCreateTalk(page);
      await openCreate(page, width);
      await howAi(page).click();
    },
  },
  {
    name: "はじめの設定：自分のAIと話す",
    open: async (page, width) => {
      await newcomer(page);
      await page.setViewportSize({ width, height: 844 });
      await openInterview(page);
    },
  },
  {
    name: "はじめの設定：たたき台を確かめる",
    open: async (page, width) => {
      await newcomer(page);
      await page.setViewportSize({ width, height: 844 });
      await openDraftTalk(page);
    },
  },
];

for (const place of NARROW)
  for (const width of [320, 390])
    test(`K2060-UI-004 ${place.name}（幅 ${width}）：横にはみ出さず、書く欄と送るボタンが見えて押せる`, async ({
      page,
    }) => {
      await place.open(page, width);
      // 作る画面では、外枠のパネルの自分の AI との会話が隠れたまま残る（書きかけのため）。見えている会話の欄は 1 つだけ
      const talk = talkOf(page).filter({ visible: true });
      await expect(talk).toHaveCount(1);
      const box = talk.locator(".k-aitalk-write textarea");
      const send = talk.getByRole("button", { name: "送る", exact: true });
      await box.scrollIntoViewIfNeeded();
      // 長い 1 語でも、欄が横に伸びない
      await box.fill("https://example.com/" + "a".repeat(120));
      await expect(box).toBeInViewport({ ratio: 1 });
      await expect(send).toBeInViewport({ ratio: 1 });
      await expect(send).toBeEnabled();
      // ほかの物（下の帯・下のタブ）に隠れていない：送るボタンの真ん中を押すと、送るボタンに当たる
      const on = await send.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
      expect(on, "送るボタンが隠れていない").toBe(true);
      expect(await overflowX(page), "頁が横にはみ出さない").toBeLessThanOrEqual(0);
      expect(
        await talk.evaluate((e) => e.scrollWidth - e.clientWidth),
        "会話の区画も横にはみ出さない",
      ).toBeLessThanOrEqual(0);
    });
