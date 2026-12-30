// K-2068（P-24）：運営が理由と時間を入れて会社の中を見るだけで開き、チケットを本文まで読み、閉じると読めなくなる。両方の記録に残る（PC）。
//   ログイン・口・DB は本物。会社の許しは、登録の時の規約への同意（画面の字「規約で先に許可をもらっている」）。会社の管理者が 1 回ずつ許す画面は製品に無い。
//   行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { companySeesOps, openOpsAudit, opsDesk, passKeyAgain, respRow, tenantOf, type OpsDesk } from "../_lib/e2e-4";
import { docOf, makeTicket, para } from "../_lib/f4-flow";
import { ticketFacts } from "../_lib/f7-flow";
import { kPick } from "../_lib/kselect";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { btn, dialogOf } from "../_lib/ops-dpa";
import { asPerson } from "../_lib/prep";
import { openScreen, watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  await desk?.close();
  desk = null;
});

const WHY = "請求の確認";

test("K2068-UI-402 運営が理由と時間を入れて会社の中を開くと、チケットを本文まで読めて、変える操作は無い。閉じると読めない。運営の記録と会社の記録の両方に残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  const me = await newcomer(page, box, "中を見る");
  const tenantId = await tenantOf(me.memberId);
  const title = `請求先を直す ${uniq()}`;
  const text = `請求書の宛先を経理の担当に変える ${uniq()}`;
  const ticketId = await makeTicket(page, me, title, { doc: docOf(para(text)) });
  const { number } = await ticketFacts(ticketId);
  desk = await opsDesk(browser, "中を見る");
  const { page: ops, person, token } = desk;
  const listPath = `/ops/workspaces/${tenantId}/peek_items?kind=tickets`;
  const itemPath = `/ops/peek_items/${ticketId}`;
  expect((await asPerson(ops, token, "GET", listPath)).status, "開く前は、一覧を読めない").toBeGreaterThanOrEqual(400);

  await openScreen(ops, { path: `/ops/tenants/${tenantId}`, h1: me.company });
  await btn(ops, "中を見る").click();
  const ask = dialogOf(ops, "中を見る");
  await expect(ask).toContainText("規約で先に許可をもらっているので、顧客に聞かずに開ける");
  await kPick(ops, ask.getByRole("combobox", { name: "理由", exact: true }), WHY);
  await kPick(ops, ask.getByRole("combobox", { name: "見る時間", exact: true }), "30 分");
  await btn(ask, "見るだけで開く").click();
  await passKeyAgain(ops);
  const band = ops.locator(".k-op-banner");
  await expect(band).toContainText(`${me.company} の中を見ています（見るだけ）`);
  await expect(band).toContainText(/残り (30|29) 分/);
  await expect(band).toContainText(`理由：${WHY}`);

  await btn(ops, "チケットを開く（見るだけ）").click();
  const look = dialogOf(ops, "チケット（見るだけ）");
  await look
    .getByRole("listitem")
    .filter({ hasText: title })
    .getByRole("button", { name: /を開く$/ })
    .click();
  await expect(look.locator(".k-op-peek-body"), "本文まで読める").toContainText(text);
  await expect(look).toContainText("見るだけです。何も変えられません");
  await expect(look.locator('input, textarea, [contenteditable="true"]'), "書ける欄が無い").toHaveCount(0);
  await expect(look.getByRole("button"), "押せるのは、一覧へ戻ると閉じるだけ").toHaveCount(2);
  await btn(look, "一覧へ戻る").click();
  await expect(look.getByRole("listitem").filter({ hasText: title })).toBeVisible();
  await btn(look, "閉じる").click();
  await expect(look).toHaveCount(0);
  expect((await asPerson(ops, token, "GET", itemPath)).status, "開いている間は、口からも読める").toBe(200);

  await btn(band, "閉じる").click();
  await expect(band.getByText("の中を見ています", { exact: false }), "閉じると帯が消える").toHaveCount(0);
  await expect(btn(ops, "チケットを開く（見るだけ）"), "見られる物の箱も消える").toHaveCount(0);
  for (const path of [listPath, itemPath])
    expect((await asPerson(ops, token, "GET", path)).status, "閉じた後は読めない").toBeGreaterThanOrEqual(400);
  await ops.reload();
  await expect(btn(ops, "中を見る")).toBeVisible();
  await expect(btn(ops, "チケットを開く（見るだけ）"), "読み直しても閉じたまま").toHaveCount(0);

  await openOpsAudit(ops, me.company);
  await expect(respRow(ops, "運営の記録", me.company, "中を見た", WHY), "運営の記録に理由つきで残る").toHaveCount(1);
  for (const what of ["中の 1 件を開いた", "中を見るのを閉じた"])
    await expect(respRow(ops, "運営の記録", me.company, what).first(), `運営の記録に「${what}」`).toBeVisible();
  await companySeesOps(page, person.name, [
    "が ワークスペースの中を見た",
    `チケット ${number} の中を見た`,
    "ワークスペースの中を見るのを終えた",
  ]);
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
});
