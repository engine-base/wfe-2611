// K-2064「準備中」の洗い出しの直しのうち、チケットの詳細の「…」（リンクをコピー・実行の記録を見る・ひな形にする）の画面の試験。
//   行 ID は 11_tickets/K-2064.md の表と 1 対 1。口は網の手前で差し替える（K-458 の道具 more-mock.ts に、本文・種別を直す口・役だけを足す）。
//   メニューの開閉・並び・押せない形は K-458 の試験が見る。固定の待ちは使わない
import { expect, test, type Page, type Route } from "@playwright/test";
import { TICKET } from "../features/F5/approve-complete.harness";
import { TASK } from "./create-mock";
import { openDetail, setupMore, type MoreSetup } from "./more-mock";
import { msg } from "./versions-mock";

const DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "目的：請求を間違いなく届ける" }] }],
};
const RUN = {
  id: "0193c5a0-0000-7000-8000-0000000e2064",
  ticket_id: TICKET,
  phase: "make",
  status: "done",
  by: { display_name: "山田" },
  started_at: "2026-11-22T00:00:00Z",
  finished_at: "2026-11-22T00:12:00Z",
  checks: { state: "none" },
};

const more = (p: Page) => p.getByRole("button", { name: "ほかの操作", exact: true });
const item = (p: Page, name: string | RegExp) => p.getByRole("menu").getByRole("menuitem", { name });
const press = async (p: Page, name: string | RegExp) => {
  await more(p).click();
  await item(p, name).click();
};
const confirmBox = (p: Page) =>
  p.getByRole("alertdialog", { name: "この本文を「タスク」のひな形にしますか", exact: true });

/** 本文が在る詳細にする（種別は「タスク」） */
function withBody(m: MoreSetup): void {
  const prev = m.v.api.on.ticket;
  m.v.api.on.ticket = async (req) => {
    const r = await prev(req);
    const data = (r.body as { data: Record<string, unknown> }).data;
    return {
      status: r.status,
      body: { data: { ...data, kind: { id: TASK, name: "タスク" }, body: { doc: DOC, text: "目的", version: 3 } } },
    };
  };
}
const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** 種別を直す口。体を覚え、answer の順に答える（尽きたら 200） */
async function mockKind(page: Page, fails: { status: number; body: unknown }[] = []): Promise<unknown[]> {
  const bodies: unknown[] = [];
  await page.route(`**/api/v1/ticket_kinds/${TASK}`, async (route, req) => {
    if (req.method() !== "PATCH") return route.fallback();
    bodies.push(req.postDataJSON());
    const f = fails.shift();
    if (f) return json(route, f.status, f.body);
    return json(route, 200, { data: { id: TASK, name: "タスク", body_template: DOC } });
  });
  return bodies;
}

test("K2064-UI-101 「リンクをコピー」：このチケットの頁の道が写り、知らせ「リンクをコピーしました」。写せないブラウザでは「コピーできませんでした。アドレスの欄から写してください」", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await setupMore(page);
  await openDetail(page);
  await press(page, "リンクをコピー");
  await expect(page.getByText("リンクをコピーしました", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${new URL(page.url()).origin}/tickets/${TICKET}`,
  );

  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("denied")) }),
  );
  await press(page, "リンクをコピー");
  await expect(
    page.getByRole("alert").filter({ hasText: "コピーできませんでした。アドレスの欄から写してください" }),
  ).toBeVisible();
});

test("K2064-UI-102 「実行の記録を見る」：右のパネルと同じ板「実行の記録」が開き、実行が 1 行出る。閉じると焦点が「…」に戻る", async ({
  page,
}) => {
  await setupMore(page);
  await page.route(`**/api/v1/tickets/${TICKET}/runs*`, (route) =>
    json(route, 200, { data: [RUN], meta: { limit: 50 } }),
  );
  await openDetail(page);
  await press(page, "実行の記録を見る");
  const box = page.getByRole("dialog", { name: "実行の記録", exact: true });
  await expect(box.locator(`[data-run-id="${RUN.id}"]`)).toContainText("山田のAI");
  await box.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(box).toHaveCount(0);
  await expect(more(page)).toBeFocused();
});

test("K2064-UI-103 「ひな形にする」：確かめの小窓が開き（まだ書かない）、押すと種別を直す口に body_template だけが 1 回届き、知らせ「「タスク」のひな形にしました」が出て閉じる。「やめる」では口を呼ばない", async ({
  page,
}) => {
  const m = await setupMore(page);
  withBody(m);
  const bodies = await mockKind(page);
  await openDetail(page);
  await press(page, /^ひな形にする/);
  await expect(confirmBox(page)).toContainText("今あるひな形は置き換わります");
  await confirmBox(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(confirmBox(page)).toHaveCount(0);
  await expect(more(page)).toBeFocused();
  expect(bodies).toEqual([]);

  await press(page, /^ひな形にする/);
  await confirmBox(page).getByRole("button", { name: "ひな形にする", exact: true }).click();
  await expect(page.getByText("「タスク」のひな形にしました", { exact: true })).toBeVisible();
  await expect(confirmBox(page)).toHaveCount(0);
  await expect.poll(() => bodies).toEqual([{ body_template: DOC }]);
});

test("K2064-UI-104 「ひな形にする」が断られた（503・E-PAGE-003）：小窓は開いたまま正本の文が出て、もう一度押すと通る", async ({
  page,
}) => {
  const m = await setupMore(page);
  withBody(m);
  const bodies = await mockKind(page, [{ status: 503, body: { error: "unavailable", code: "E-PAGE-003" } }]);
  await openDetail(page);
  await press(page, /^ひな形にする/);
  const go = confirmBox(page).getByRole("button", { name: "ひな形にする", exact: true });
  await go.click();
  await expect(confirmBox(page).getByRole("alert")).toHaveText(msg("E-PAGE-003"));
  await go.click();
  await expect(confirmBox(page)).toHaveCount(0);
  await expect.poll(() => bodies).toHaveLength(2);
});

test("K2064-UI-105 管理者でない人：本文が在っても「ひな形にする」は押せない形で、訳「種別のひな形を直せるのは管理者です」", async ({
  page,
}) => {
  const m = await setupMore(page);
  withBody(m);
  await page.route(/\/api\/auth-ext\/me$/, (route) =>
    json(route, 200, { data: { id: "m1", member_id: "m1", tenant_id: "w1", display_name: "高本", role_id: "member" } }),
  );
  await openDetail(page);
  await more(page).click();
  await expect(item(page, /^ひな形にする/)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("menu").getByTitle("種別のひな形を直せるのは管理者です")).toHaveCount(1);
});
