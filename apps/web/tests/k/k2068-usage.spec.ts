// K-2068（並び P-27）：PC をつなぎ、使った量を届け、知らせる割合といつも使う PC を変え、管理者が同じ値を読み、枠切れの 1 文が会話に出るまで（PC の Chromium）。
//   人は 2 人：つなぐ人（メンバー）と、値を読む管理者。CLI だけ偽物（本物の Bridge の輪を通す）。
//   iPhone の形は k2068-phone-usage.spec.ts。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { startAgentBridge } from "../_lib/agent-bridge";
import { hideRealBridge, uniq } from "../_lib/api";
import { button, byMouse, h1, otherPc } from "../_lib/e2e-3";
import { answered, memberUsage, openTalk, percentsOf, quotaStopped, say, type Percents } from "../_lib/e2e-3-usage";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { pairedPc, teammate } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

// つなぐ口は名前の表記ゆらぎをそろえる（全角のかっこは半角になる）
const LOOP_PC = "MacBook Pro（QA）".normalize("NFKC");
/** 上の帯の鈴 */
const BELL = "header.k-bar .k-bell";

test("K2068-UI-308 PC と使った量：5 時間の枠と週の枠が出る。知らせる割合といつも使う PC は読み直しても残る。管理者も同じ値を読め、枠切れは会話の 1 文と鈴の知らせに出る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  const me = await newcomer(page, box, "管理者");
  const mate = await teammate(me, "佐藤");
  const ai = "佐藤のAI";
  const hers = await otherPc(browser, mate.token);
  const watch = [watchPage(page), watchPage(hers)];
  // 口は画面と同じ住所から呼ぶ（空の頁からは呼べない）ので、先に自分の画面を開く
  expect((await hers.goto("/tickets"))?.status()).toBe(200);
  const bridge = await startAgentBridge(mate.token);
  const second = await pairedPc(hers, mate.token, "もう 1 台の PC");
  try {
    // 自分の AI に 1 回話すと、使った量が届く
    await openTalk(hers, ai);
    await say(hers, ai, `9 月の請求をまとめて ${uniq()}`);
    await answered(hers);
    const usage = hers.getByRole("region", { name: "使った量", exact: true });
    const openSetup = async (): Promise<Percents> => {
      expect(await second.beat(), "2 台目も生きている").toBeLessThan(300);
      await hers.goto("/setup/bridge");
      await expect(h1(hers, "PC と使った量")).toBeVisible();
      return percentsOf(usage);
    };
    const first = await openSetup();
    expect(first.five, "5 時間の枠").toBeGreaterThan(0);
    expect(first.week, "週の枠").toBeGreaterThan(0);

    // 知らせる割合（初めは 80%）といつも使う PC を変える
    const near = hers.locator(".k-pc-card").filter({ hasText: "超えそうなとき" });
    await expect(near).toContainText("80% を超えたら知らせる");
    await kPick(hers, near.getByRole("combobox", { name: "知らせる割合" }), "90%");
    await expect(near).toContainText("90% を超えたら知らせる");
    const row = hers.locator("li.k-pc-row").filter({ hasText: LOOP_PC });
    await button(row, `…（${LOOP_PC} の操作）`).click();
    await hers.getByRole("menuitem", { name: "いつも使う PC にする", exact: true }).click();
    await expect(hers.getByText(`「${LOOP_PC}」をいつも使う PC にしました`).first()).toBeVisible();
    await expect(row.locator("[data-always-use]")).toBeVisible();
    expect(await openSetup(), "読み直しても同じ値").toEqual(first);
    await expect(near, "知らせる割合が残る").toContainText("90% を超えたら知らせる");
    await expect(row.locator("[data-always-use]"), "いつも使う PC が残る").toBeVisible();
    await expect(hers.locator("[data-always-use]"), "いつも使う PC は 1 台").toHaveCount(1);

    // 管理者がメンバーの詳しくで同じ値を読む
    expect(await memberUsage(page, mate.memberId, "佐藤", byMouse, () => true)).toEqual(first);

    // 枠を使い切る：会話に 1 文・鈴に知らせ・管理者の値も替わる
    await openTalk(hers, ai);
    await say(hers, ai, `枠切れになるまで使って ${uniq()}`);
    await quotaStopped(hers, ai);
    const full = await memberUsage(page, mate.memberId, "佐藤", byMouse, (p) => p.five >= 100);
    expect(full.week, "週の枠も届いている").toBeGreaterThan(0);
    await expect(async () => {
      await hers.goto("/tickets");
      await hers.locator(BELL).first().click({ timeout: 3_000 });
      await expect(
        hers.getByRole("region", { name: "お知らせ", exact: true }).getByText("知らせる割合を超えました").first(),
      ).toBeVisible({ timeout: 3_000 });
    }, "知らせる割合を超えた事が鈴に出る").toPass({ timeout: 45_000 });
  } finally {
    bridge.stop();
    await second.close();
  }
  expect(watch.map((w) => w.take()).flat(), "ブラウザの誤りと 5xx が 0").toEqual([]);
  await hers.context().close();
});
