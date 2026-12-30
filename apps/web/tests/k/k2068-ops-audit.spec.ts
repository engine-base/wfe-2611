// K-2068（P-23）：運営が会社にした事が、運営の記録に理由つきで残り、行からその会社の記録へ着き、会社の側の記録にも出る（PC）。
//   ログイン・口・DB は本物（運営はパスキー：_lib/ops-person.ts）。操作は「止める日を決める」を使い、終わりに自分の会社だけ元に戻す。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { admin, hideRealBridge } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { companySeesOps, openOpsAudit, opsDesk, passKeyAgain, respRow, tenantOf, type OpsDesk } from "../_lib/e2e-4";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { btn, dialogOf } from "../_lib/ops-dpa";
import { openScreen, watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
let stopped: string | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  if (stopped)
    await admin(
      "update tenants set stop_on = null, stopped_at = null, stop_reason_key = null, stop_noticed_at = null, stop_notice = null where id = $1",
      [stopped],
    );
  stopped = null;
  await desk?.close();
  desk = null;
});

const WHAT = "止める日を決めた";
const WHY = "管理者から頼まれた";

test("K2068-UI-401 運営が会社を止める日を決めると、運営の記録に理由つきで残り、行からその会社の記録へ着き、会社の記録の札「運営がしたこと」にも出る。読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  const me = await newcomer(page, box, "運営の記録");
  const tenantId = await tenantOf(me.memberId);
  desk = await opsDesk(browser, "記録");
  const { page: ops, person } = desk;

  await openScreen(ops, { path: `/ops/tenants/${tenantId}`, h1: me.company });
  await btn(ops, "そのほかの操作").click();
  await ops.getByRole("menuitem", { name: "止める", exact: true }).click();
  const d = dialogOf(ops, "止める");
  await kPick(ops, d.getByRole("combobox", { name: "理由", exact: true }), WHY);
  await d.locator('textarea[name="notice"]').fill("ご依頼のとおり、この日に止めます。");
  stopped = tenantId;
  await d.getByRole("button", { name: /^\d+\/\d+ に止める$/ }).click();
  await passKeyAgain(ops);
  await expect(ops.getByText(/^\d+\/\d+ に止めます$/).first(), "止める日が決まる").toBeVisible();

  await openOpsAudit(ops, me.company);
  const row = respRow(ops, "運営の記録", me.company, WHAT);
  await expect(row, "運営の記録に 1 行").toHaveCount(1);
  await expect(row).toContainText(person.name);
  await expect(row, "理由が残る").toContainText(WHY);
  await row.getByRole("link", { name: me.company, exact: true }).click();
  await expectArrived(ops, (u) => u.pathname === `/ops/tenants/${tenantId}` && u.searchParams.get("tab") === "log", {
    message: "行から、その会社の記録へ着く",
  });
  const feed = ops.getByRole("list", { name: "運営の記録", exact: true });
  await expect(feed).toContainText(WHAT);
  await expect(feed).toContainText(`理由：${WHY}`);
  await ops.reload();
  await expect(feed, "読み直しても残る").toContainText(WHAT);

  await companySeesOps(page, person.name, ["ワークスペースを止める日を決めた"]);
  await page.reload();
  await expect(
    page.locator("li.k-f10w-entry").filter({ hasText: "ワークスペースを止める日を決めた" }),
    "会社の記録も、読み直しても残る",
  ).toHaveCount(1);
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
});
