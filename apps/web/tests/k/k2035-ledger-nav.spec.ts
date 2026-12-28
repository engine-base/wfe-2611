// K-2035「左のメニューの「台帳」を開け閉めの 1 行にし、台帳の頁を「台帳」「台帳の形」のタブにする」の画面の試験（実 Chrome・実装より先に積む）。
//   的：本物の道 /records・/settings/ledgers・/company-model（台帳でない頁の代わり）。口は k2019-records-mock.ts（網の手前で差し替える）。
//   正の絵：下絵 /dev/mock/v2/v2-records・v2-ledger-def。行 ID（K2035-UI-…）は 11_tickets/K-2035.md の行の表と 1 対 1。
//   「作り直されない」は、要素に印（data-k2035）を付けて、移った後も同じ要素に残っているかで見る。待つのは要素と口の数（固定の待ちは使わない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { hydrated } from "../_lib/hydrated";
import {
  DEALS,
  INQUIRIES,
  INVOICES,
  bodyRows,
  mockRecords,
  openDetail,
  openRecords,
  overflowX,
  refuse,
} from "./k2019-records-mock";

const OTHER = "/company-model";
const NONE = "まだ台帳がありません";
const RETRY = "読めません。もう一度読む";
const menu = (page: Page): Locator => page.getByRole("navigation", { name: "メニュー", exact: true });
const group = (root: Locator): Locator => root.getByRole("button", { name: "台帳", exact: true });
const inside = (root: Locator): Locator => root.getByRole("list", { name: "台帳の中", exact: true });
const row = (root: Locator, name: string): Locator => inside(root).getByRole("link", { name, exact: true });
const tabs = (page: Page): Locator => page.getByRole("navigation", { name: "台帳のタブ", exact: true });
const tab = (page: Page, name: string): Locator => tabs(page).getByRole("link", { name, exact: true });
const mark = (l: Locator): Promise<void> => l.evaluate((e) => e.setAttribute("data-k2035", "1"));
const kept = (l: Locator): Promise<void> => expect(l).toHaveAttribute("data-k2035", "1");
/** いまの場所の印は、左のメニューの中で 1 つだけ */
const onlyHere = async (page: Page, l: Locator): Promise<void> => {
  await expect(l).toHaveAttribute("aria-current", "page");
  await expect(menu(page).locator('[aria-current="page"]')).toHaveCount(1);
};
async function openOther(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(OTHER);
  await hydrated(page);
}

test("K2035-UI-001 ほかの頁：「台帳」は閉じていて口を呼ばない。行の字を押すと、頁を移らずに中が開き（aria-expanded が true・aria-controls が中の箱を指す）、台帳の名前 3 つが口の並びで出る（「台帳の形」の行は無い）。もう一度押すと閉じる。口は 1 回だけで、開き直しても読み直さない", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openOther(page);
  const g = group(menu(page));
  await expect(g).toHaveAttribute("aria-expanded", "false");
  await expect(inside(menu(page))).toHaveCount(0);
  expect(m.reads.ledgers).toBe(0);
  await g.getByText("台帳", { exact: true }).click();
  await expect(g).toHaveAttribute("aria-expanded", "true");
  await expect(inside(menu(page)).getByRole("link")).toHaveText(["案件", "請求", "問い合わせ"]);
  const box = await g.getAttribute("aria-controls");
  await expect(page.locator(`[id="${box}"]`).getByRole("link")).toHaveCount(3);
  expect(new URL(page.url()).pathname).toBe(OTHER);
  await g.click();
  await expect(g).toHaveAttribute("aria-expanded", "false");
  await expect(inside(menu(page))).toHaveCount(0);
  await g.locator("svg").last().click();
  await expect(inside(menu(page)).getByRole("link")).toHaveCount(3);
  expect(new URL(page.url()).pathname).toBe(OTHER);
  await expect.poll(() => m.reads.ledgers).toBe(1);
});

test("K2035-UI-002 中の台帳を押すと /records?ledger=<id> へ移り、その台帳の一覧が出る。中は開いたままで、印はその台帳の行だけ。別の台帳を押すと道と中身と印が替わる。閉じると印は「台帳」の行に付く", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openOther(page);
  await group(menu(page)).click();
  await row(menu(page), "請求").click();
  await expectArrived(page, new RegExp(`/records\\?ledger=${INVOICES.id}$`));
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  await onlyHere(page, row(menu(page), "請求"));
  await row(menu(page), "案件").click();
  await expectArrived(page, new RegExp(`/records\\?ledger=${DEALS.id}$`));
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
  await onlyHere(page, row(menu(page), "案件"));
  await expect.poll(() => m.listed).toEqual([INVOICES.id, DEALS.id]);
  await expect.poll(() => m.reads.ledgers).toBe(1);
  await group(menu(page)).click();
  await onlyHere(page, group(menu(page)));
});

test("K2035-UI-003 /records を直に開くと中が開いていて、?ledger が無ければ先頭の台帳に印。知らない id の時と、台帳の 1 件の頁では「台帳」の行に印", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page);
  await onlyHere(page, row(menu(page), "案件"));
  await expect.poll(() => m.reads.ledgers).toBe(1);
  await page.goto(`/records?ledger=${INQUIRIES.id.replace(/3$/, "9")}`);
  await expect(inside(menu(page)).getByRole("link")).toHaveCount(3);
  await onlyHere(page, group(menu(page)));
  await openDetail(page, m.rows[DEALS.id]![0]!.id);
  await expect(inside(menu(page)).getByRole("link")).toHaveCount(3);
  await onlyHere(page, group(menu(page)));
});

test("K2035-UI-004 タブ：題は「台帳」、題の下に「台帳」「台帳の形」。「台帳の形」を押すと見ている台帳のまま /settings/ledgers?ledger=<id> へ、「台帳」で戻る。左のメニュー・題・タブは同じ要素のまま（作り直されない・位置も同じ）で、口 listLedgerDefs は 1 回だけ。頁の中に「台帳の形を変える」のリンクは無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openRecords(page, `?ledger=${INVOICES.id}`);
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "台帳の形を変える" })).toHaveCount(0);
  await expect(tab(page, "台帳")).toHaveAttribute("aria-current", "page");
  const h1 = page.getByRole("heading", { level: 1 });
  for (const l of [menu(page), h1, tabs(page), group(menu(page))]) await mark(l);
  const before = [await h1.boundingBox(), await tabs(page).boundingBox()];
  await tab(page, "台帳の形").click();
  await expectArrived(page, new RegExp(`/settings/ledgers\\?ledger=${INVOICES.id}$`));
  await expect(page.getByRole("heading", { name: "経理の台帳「請求」の段階", exact: true })).toBeVisible();
  await expect(tab(page, "台帳の形")).toHaveAttribute("aria-current", "page");
  await expect(h1).toHaveText("台帳");
  for (const l of [menu(page), h1, tabs(page), group(menu(page))]) await kept(l);
  expect([await h1.boundingBox(), await tabs(page).boundingBox()]).toEqual(before);
  await onlyHere(page, row(menu(page), "請求"));
  await tab(page, "台帳").click();
  await expectArrived(page, new RegExp(`/records\\?ledger=${INVOICES.id}$`));
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  for (const l of [menu(page), h1, tabs(page), group(menu(page))]) await kept(l);
  await expect.poll(() => m.reads.ledgers).toBe(1);
});

test("K2035-UI-005 読む間：一覧の口・台帳の形の口が答える前も、題とタブは出ていて、下の中身だけが棒。左のメニューの中も棒", async ({
  page,
}) => {
  await mockRecords(page);
  let open = (): void => undefined;
  const gate = new Promise<void>((r) => (open = r));
  await page.route(/\/api\/v1\/ledger-defs$/, async (route) => {
    await gate;
    await route.fallback();
  });
  await openRecords(page);
  await expect(tab(page, "台帳の形")).toBeVisible();
  await expect(page.locator("#k-main [data-state='loading']")).toHaveCount(1);
  await expect(menu(page).getByRole("status", { name: "読み込んでいます…" })).toBeVisible();
  await onlyHere(page, group(menu(page)));
  open();
  await expect(page.locator(".k-v2kb-card")).toHaveCount(6);
  await onlyHere(page, row(menu(page), "案件"));
});

test("K2035-UI-006 台帳の形で台帳を選ぶと、道の ?ledger と左のメニューの印がその台帳になり、「台帳」のタブを押すとその台帳の一覧が出る（口 listLedgerDefs は読み直さない）", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings/ledgers");
  await onlyHere(page, row(menu(page), "案件"));
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /経理/ }).click();
  await expect(page.getByRole("heading", { name: "経理の台帳「請求」の段階", exact: true })).toBeVisible();
  await expectArrived(page, new RegExp(`/settings/ledgers\\?ledger=${INVOICES.id}$`));
  await onlyHere(page, row(menu(page), "請求"));
  await tab(page, "台帳").click();
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  await expect.poll(() => m.listed).toEqual([INVOICES.id]);
  await expect.poll(() => m.reads.ledgers).toBe(1);
});

test("K2035-UI-007 担当者（staff）：左の「台帳」は同じように開き、中に台帳の名前。頁のタブは「台帳」だけで「台帳の形」は出ない", async ({
  page,
}) => {
  await mockRecords(page, {
    ledgers: [{ ...DEALS, can_edit: false }],
    wide: false,
    canAdd: false,
    roleId: "staff",
  });
  await openRecords(page);
  await expect(inside(menu(page)).getByRole("link")).toHaveText(["案件"]);
  await onlyHere(page, row(menu(page), "案件"));
  await expect(tabs(page).getByRole("link")).toHaveText(["台帳"]);
});

test("K2035-UI-008 0 個：中は「まだ台帳がありません」の 1 行で、押すと /records へ移る。印は「台帳」の行", async ({
  page,
}) => {
  await mockRecords(page, { ledgers: [], rows: {} });
  await openOther(page);
  await group(menu(page)).click();
  await expect(inside(menu(page)).getByRole("link")).toHaveText([NONE]);
  await row(menu(page), NONE).click();
  await expectArrived(page, /\/records$/);
  await expect(page.getByRole("region", { name: NONE })).toBeVisible();
  await onlyHere(page, group(menu(page)));
});

test("K2035-UI-009 読めない：中は「読めません。もう一度読む」の 1 行。押すと 1 回だけ読み直して台帳の名前が出る（頁は移らない・自分では読み直さない）", async ({
  page,
}) => {
  const m = await mockRecords(page);
  m.force.ledgers.push(refuse(503, "E-PAGE-003"));
  await openOther(page);
  await group(menu(page)).click();
  const retry = inside(menu(page)).getByRole("button", { name: RETRY, exact: true });
  await expect(retry).toBeVisible();
  await expect.poll(() => m.reads.ledgers).toBe(1);
  await retry.click();
  await expect(inside(menu(page)).getByRole("link")).toHaveCount(3);
  await expect.poll(() => m.reads.ledgers).toBe(2);
  expect(new URL(page.url()).pathname).toBe(OTHER);
});

test("K2035-UI-010 キーボード：「台帳」に焦点を置いて Enter で開き、Space で閉じる（焦点は行に残る）。開いて Tab で最初の台帳へ移り、Enter でその台帳の頁へ", async ({
  page,
}) => {
  await mockRecords(page);
  await openOther(page);
  const g = group(menu(page));
  await g.focus();
  await page.keyboard.press("Enter");
  await expect(row(menu(page), "案件")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(g).toHaveAttribute("aria-expanded", "false");
  await expect(g).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(row(menu(page), "案件")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(row(menu(page), "案件")).toBeFocused();
  await page.keyboard.press("Enter");
  await expectArrived(page, new RegExp(`/records\\?ledger=${DEALS.id}$`));
});

test("K2035-UI-011 幅 375：引き出しの「台帳」も押すと中が開く（引き出しは閉じない）。行はどれも高さ 24 以上で、台帳を押すと移って引き出しが閉じる。頁は 2 つのタブとも横にはみ出さない", async ({
  page,
}) => {
  await mockRecords(page);
  await openOther(page, 375);
  await page.getByRole("navigation", { name: "下のタブ" }).getByRole("button", { name: "メニュー" }).click();
  const sheet = page.locator("#k-sheet");
  await group(sheet).click();
  await expect(inside(sheet).getByRole("link")).toHaveCount(3);
  for (const l of [group(sheet), row(sheet, "案件"), row(sheet, "請求")])
    expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await row(sheet, "請求").click();
  await expectArrived(page, new RegExp(`/records\\?ledger=${INVOICES.id}$`));
  await expect(sheet).toHaveCount(0);
  await expect(bodyRows(page, "請求")).toHaveCount(1);
  expect(await overflowX(page)).toBeLessThanOrEqual(1);
  await tab(page, "台帳の形").click();
  await expect(page.getByRole("heading", { name: "経理の台帳「請求」の段階", exact: true })).toBeVisible();
  expect(await overflowX(page)).toBeLessThanOrEqual(1);
});

test("K2035-UI-012 絵だけに畳まれた幅（768）：「台帳」は /records へのリンクのままで、中の行も口の呼び出しも無い", async ({
  page,
}) => {
  const m = await mockRecords(page);
  await openOther(page, 768);
  const link = menu(page).getByRole("link", { name: "台帳", exact: true });
  await expect(link).toHaveAttribute("href", "/records");
  await expect(group(menu(page))).toHaveCount(0);
  expect(m.reads.ledgers).toBe(0);
});
