// K-2069「運営の 1 社の画面の『記録』から、全社の運営の記録の画面へ案内する」の画面の試験（実 Chrome・D-220 の 7）。
//   前は「（準備中）」の字だけだった。行 ID は 11_tickets/K-2069.md の表と 1 対 1
import { expect, test } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { WS_ID } from "./ops-ws-answers";
import { mockWs } from "./ops-ws-mock";

test("K2069-UI-040 「記録」のタブの下の案内「運営の記録」を押すと、運営の記録の画面（/ops/audit）に着く。「準備中」の字は無い", async ({
  page,
  baseURL,
}) => {
  const ops = await mockOps(page);
  const caps = ["inquiry", "money", "peek", "stop", "notice"];
  ops.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: "op", caps } }) } });
  await mockWs(page);
  await signInOps(page, local(baseURL), `/ops/tenants/${WS_ID}?tab=log`, 1440);
  const card = page.locator(".k-op-main .k-op-card").filter({ hasText: "全社の分は" });
  await expect(card).not.toContainText("準備中");
  await card.getByRole("link", { name: "運営の記録", exact: true }).click();
  await expectArrived(page, /\/ops\/audit$/);
});
