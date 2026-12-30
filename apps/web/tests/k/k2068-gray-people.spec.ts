// K-2068 の端から端の試験（PC の Chromium・K-2069 で動かした物の 2）：はじめにやることのパスキー・戻した後の自分で直す・はじめの設定の途中の人・運営の記録への道（P-36）。
//   本物の口・本物の DB。流れは _lib/e2e-6.ts（iPhone の形と同じ手順）。運営はパスキーで入る（_lib/ops-person.ts）
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import type { Hand } from "../_lib/e2e-1";
import { opsDesk, tenantOf } from "../_lib/e2e-4";
import { backEditFlow, passkeyFlow, setupFlow } from "../_lib/e2e-6";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { openScreen, watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<{ me: Newcomer; h: Hand; watch: Watch }> {
  await ownIp(page.context(), 78);
  await hideRealBridge(page);
  const me = await newcomer(page, box, tag);
  return { me, h: { page, phone: false }, watch: watchPage(page) };
}
const clean = (w: Watch): void => expect(w.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);

test("K2068-UI-604 はじめにやることの「付ける」からパスキーを付けると、済みになって数に入る。読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "パスキー");
  await passkeyFlow(h, me);
  clean(watch);
});

test("K2068-UI-605 差し戻して自分で直すを選んだ後、「自分で直す」で成果物を直すと新しい版になる。読み直しても残る", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "戻して直す");
  await backEditFlow(h, me);
  clean(watch);
});

test("K2068-UI-606 登録した人も、はじめの設定の途中の人も、チケットの画面に着く。手順の画面からもチケットの画面へ出られる", async ({
  page,
}) => {
  const { me, h, watch } = await enter(page, "途中の人");
  await setupFlow(h, me);
  clean(watch);
});

test("K2068-UI-607 運営が 1 社の「記録」から、全社の分の「運営の記録」の画面に着く。読み直しても開く", async ({
  page,
  browser,
}) => {
  const { me, watch } = await enter(page, "記録の道");
  const desk = await opsDesk(browser, "記録の道");
  try {
    const { page: ops } = desk;
    const path = `/ops/tenants/${await tenantOf(me.memberId)}`;
    await openScreen(ops, { path, h1: me.company });
    await ops.getByRole("tab", { name: /^記録/ }).click();
    await expectArrived(ops, (u) => u.pathname === path && u.searchParams.get("tab") === "log", {
      message: "「記録」のタブに移る",
    });
    await ops.getByRole("tabpanel").getByRole("link", { name: "運営の記録", exact: true }).click();
    await expectArrived(ops, /\/ops\/audit$/, { message: "全社の分の画面に着く" });
    const title = ops.getByRole("heading", { level: 1, name: "運営の記録", exact: true });
    await expect(title).toBeVisible();
    await ops.reload();
    await expect(title, "読み直しても開く").toBeVisible();
    expect(desk.watch.take(), "運営の画面の誤りと 5xx が 0").toEqual([]);
  } finally {
    await desk.close();
  }
  clean(watch);
});
