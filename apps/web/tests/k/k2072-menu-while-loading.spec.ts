// K-2072：答えを待つ間に押したメニューが、答えが来た時に黙って消えない。
//   運営の 1 社の画面は、待つ間も「そのほかの操作」だけが押せ、答えが来ると枠ごと作り直すので、開いたメニューが消えた
//   （staging の回 52901492101 の K1102-STG-01。「止める」が押せないまま試験の上限まで待った）。待つ間は横の 2 つと同じく押せない形にする。
//   会社の管理の「メンバー」「設定」（スマホの幅）は、待つ間に開いた第 2 ナビのメニューが同じ訳で消えた。こちらは待つ間も選べるのが正しいので、作り直さない。
//   口の答えを止めている間に押し、通した後を見る。会社の管理の側はログイン・外枠・口・DB とも本物（答えを止めるだけ）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { openAt, WS_NAME } from "./f10-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { WS_ID } from "./ops-ws-answers";
import { mockWs } from "./ops-ws-mock";

/** その GET の答えを let() を呼ぶまで止める。asked は口が呼ばれた回数 */
async function hold(page: Page, path: string): Promise<{ asked: () => number; let: () => void }> {
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => {
    release = done;
  });
  let asked = 0;
  await page.route(
    (u) => u.pathname === path,
    async (route) => {
      if (route.request().method() === "GET") {
        asked += 1;
        await gate;
      }
      await route.fallback();
    },
  );
  return { asked: () => asked, let: release };
}

test("K2072-UI-007 運営の 1 社：答えを待つ間は「そのほかの操作」が押せない形で、押しても開かない。答えが来たら開き、「止める」の小窓が出る", async ({
  page,
  baseURL,
}) => {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "op", caps: ["inquiry", "money", "peek", "stop", "notice"] } }) },
  });
  await mockWs(page);
  const answer = await hold(page, `/api/v1/ops/workspaces/${WS_ID}`);
  await signInOps(page, local(baseURL), `/ops/tenants/${WS_ID}`);
  await expect.poll(answer.asked, "1 社の口を読みに行った").toBeGreaterThan(0);

  const more = page.getByRole("button", { name: "そのほかの操作", exact: true });
  await expect(more).toHaveAttribute("aria-disabled", "true");
  await more.click({ force: true });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("menu")).toHaveCount(0);

  answer.let();
  await expect(page.locator(".k-page-head h1")).toHaveText("合同会社ミナト企画");
  await expect(more).not.toHaveAttribute("aria-disabled", "true");
  await more.click();
  await page.getByRole("menuitem", { name: "止める", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "止める", exact: true })).toBeVisible();
});

const PAGES = [
  { id: "K2072-UI-008", name: "メンバー", path: "/members", api: "/api/v1/workspace/members", done: ".k-f10m-group" },
  { id: "K2072-UI-009", name: "設定", path: "/settings/company", api: "/api/v1/workspace", done: ".k-f10w-pick" },
] as const;
for (const p of PAGES)
  test(`${p.id} 会社の管理「${p.name}」（スマホの幅）：答えを待つ間に開いた第 2 ナビのメニューは、答えが来た後も開いたままで、選んだ画面へ移る`, async ({
    page,
  }) => {
    const owner = await signupViaApi(WS_NAME);
    const answer = await hold(page, p.api);
    await openAt(page, owner.token, p.path, 390);
    await expect.poll(answer.asked, "並びの口を読みに行った").toBeGreaterThan(0);

    await page.getByRole("button", { name: /（管理の中を選ぶ）$/ }).click();
    const log = page.getByRole("menuitem", { name: "記録", exact: true });
    await expect(log).toBeVisible();

    answer.let();
    await expect(page.locator(p.done).first(), "答えが描かれた").toBeAttached();
    await expect(log, "開いたメニューが残る").toBeVisible();
    await log.click();
    await expectArrived(page, (u) => u.pathname === "/audit");
  });
