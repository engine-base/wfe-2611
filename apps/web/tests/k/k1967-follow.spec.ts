// v1.0.7 K-1967「続く」のつながりと、続く物も一緒に動かす確かめの試験（実 Chrome・実装より先に積む）。一覧の土台は list-mock・つながりは links-mock。
//   行 ID（K1967-…）は 11_tickets/K-1967.md の表に 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { SALES, idOf, mockMine } from "./f7-list-mock";
import { EG97, REL, card, link, linkRow, openAdd, openLinks, search, candidate } from "./links-mock";
import { item, ok, open } from "./list-mock";

const DAY = 32;
const dlg = (p: Page) => p.getByRole("dialog", { name: "期限を動かしますか", exact: true });
const bar = (p: Page, n: string): Locator => p.locator(".wx-bar").filter({ hasText: n });
const check = (p: Page) => dlg(p).getByRole("checkbox", { name: /あとに続くものも/ });

interface Sent {
  patches: Record<string, unknown>[];
}
const side = (i: number, number: string, title: string, key = "doing", of = "before") => ({
  id: `l-${i}`,
  kind: "follows",
  side: of,
  other: { id: idOf(i), number, title, stage: { id: `st-${key}`, key, name: key }, scope: null, visible: true },
  can_remove: true,
});

async function gantt(
  page: Page,
  o: { links?: unknown[]; status?: number; patch?: { status: number; body: unknown } } = {},
): Promise<Sent> {
  const sent: Sent = { patches: [] };
  const row = (i: number, title: string, start: string, due: string) =>
    item(i, { number: `EG-${i}`, title, start_on: start, due_on: due });
  await mockMine(page, {
    reply: (q) =>
      ok(
        q.get("due") === "none"
          ? []
          : [
              row(126, "更新の見積を作る", "2026-11-03", "2026-11-05"),
              row(129, "契約書の更新版を送る", "2026-11-06", "2026-11-09"),
            ],
        { next_cursor: null },
      ),
  });
  await page.route(/\/api\/v1\/tickets\/[^/]+\/links(\?|$)/, (r: Route) =>
    r.fulfill({
      status: o.status ?? 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: o.links ?? [side(129, "EG-129", "契約書の更新版を送る")],
        meta: { limit: 200, children: [] },
      }),
    }),
  );
  await page.route(/\/api\/v1\/tickets\/[^/]+$/, async (r: Route) => {
    if (r.request().method() !== "PATCH") return r.fallback();
    sent.patches.push(r.request().postDataJSON() as Record<string, unknown>);
    const a = o.patch ?? { status: 200, body: { data: { changed: true, followers_moved: 1 } } };
    return r.fulfill({ status: a.status, contentType: "application/json", body: JSON.stringify(a.body) });
  });
  await page.clock.setFixedTime(new Date("2026-11-02T10:00:00+09:00"));
  await open(page, `/tickets?view=gantt&scope=${SALES}`, 1440);
  await expect(bar(page, "EG-126")).toBeVisible();
  const box = (await bar(page, "EG-126").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 1.5 * DAY, y, { steps: 5 });
  await page.mouse.move(x + 3 * DAY, y, { steps: 5 });
  await page.mouse.up();
  await expect(dlg(page)).toBeVisible();
  return sent;
}
const submit = async (page: Page) => {
  await dlg(page).getByRole("textbox", { name: "理由", exact: true }).fill("先方の都合");
  await dlg(page)
    .getByRole("button", { name: /にする$/ })
    .click();
};

test("K1967-UI-001 続く物が在る：番号・題名・前と後の日付が並び、「あとに続くものも 4 日後ろへ動かす」が付いた形。送ると move_followers が付き、動かした件数が知らせに出る", async ({
  page,
}) => {
  const sent = await gantt(page);
  await expect(dlg(page)).toContainText("EG-129 契約書の更新版を送る（11/06〜11/09 → 11/10〜11/13）");
  await expect(check(page)).toBeChecked();
  await expect(dlg(page)).toContainText("あとに続くものも 4 日後ろへ動かす");
  await submit(page);
  await expect(
    page.getByText("期限を 11/09 に変えました。あとに続く 1 件も動かしました", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => sent.patches.length).toBe(1);
  await expect.poll(() => sent.patches[0]).toMatchObject({ due_on: "2026-11-09", move_followers: true });
});

test("K1967-UI-002 チェックを外す → move_followers を送らない。土日を飛ばすのを外すと、続く物の日付も 3 日に変わる", async ({
  page,
}) => {
  const sent = await gantt(page);
  await dlg(page)
    .getByRole("checkbox", { name: /土日を飛ばす/ })
    .uncheck();
  await expect(dlg(page)).toContainText("11/06〜11/09 → 11/09〜11/12");
  await check(page).uncheck();
  await submit(page);
  await expect.poll(() => sent.patches.length).toBe(1);
  expect(Object.keys(sent.patches[0]!)).not.toContain("move_followers");
});

test("K1967-UI-003 続く物が完了だけ・先にやる物だけ → 「あとに続くチケットはありません」でチェックは無い。読めない → その旨を出し、このチケットだけは動かせる", async ({
  page,
}) => {
  await gantt(page, {
    links: [side(129, "EG-129", "済んだ物", "done"), side(130, "EG-130", "前の物", "doing", "after")],
  });
  await expect(dlg(page)).toContainText("あとに続くチケットはありません");
  await expect(check(page)).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const sent = await gantt(page, { status: 503 });
  await expect(dlg(page)).toContainText("あとに続くものを読めませんでした。このチケットだけを動かします");
  await submit(page);
  await expect.poll(() => sent.patches.length).toBe(1);
  expect(Object.keys(sent.patches[0]!)).not.toContain("move_followers");
});

test("K1967-UI-004 続く物に動かせない物がある（409 E-DUE-009）→ 小窓は開いたまま上に文が出て、チェックを外して送り直せる", async ({
  page,
}) => {
  await gantt(page, { patch: { status: 409, body: { error: "conflict", code: "E-DUE-009" } } });
  await submit(page);
  await expect(dlg(page).getByRole("alert").first()).toContainText("あとに続くチケットに、動かせない物があります");
  await expect(check(page)).toBeEnabled();
});

test("K1967-UI-005 詳細のつながり：「先にやる」を選んで足すと口に follows を送る。相手が続く行は「あとに続く」", async ({
  page,
}) => {
  const { l } = await openLinks(page, { links: [link("follows", REL, { side: "before" })], children: [] });
  await expect(linkRow(page, "JD-150")).toContainText("あとに続く");
  const d = await openAdd(page);
  await d.getByRole("radio", { name: /^先にやる/ }).check();
  await search(d, EG97.number);
  await candidate(d, EG97.number).click();
  await d.getByRole("button", { name: "つなぐ", exact: true }).click();
  await expect.poll(() => l.adds.length).toBe(1);
  await expect.poll(() => l.adds[0]?.body).toEqual({ other_ticket_id: EG97.id, kind: "follows" });
  await expect(card(page)).toContainText("先にやる");
});

test("K1967-MK-001 下絵 v107-follow：続く物とチェックが出て、付け外しできる・口は呼ばない", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url());
  });
  await page.goto("/dev/mock/v107-gray/v107-follow");
  await expect(check(page)).toBeChecked();
  await check(page).uncheck();
  await expect(check(page)).not.toBeChecked();
  expect(calls).toEqual([]);
});
