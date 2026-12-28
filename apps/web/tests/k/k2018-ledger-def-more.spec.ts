// K-2018「台帳の形 /settings/ledgers」の画面の試験の続き（実 Chrome・実装より先に積む）：自分のAI の札・AI が止まっている帯・
//   マネージャーに頼む・埋めている頼みの文・パンくず・幅。正の絵：下絵 /dev/mock/v2/v2-ledger-def の default・stopped・forbidden。
//   作り物の口と的は k2018-ledger-def-mock.ts。行 ID（K2018-UI-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
//   待つのは要素と口の数（固定の待ちは使わない）。押せない形は手当ての後に確かめる（_lib/hydrated.ts の expectDisabled）。
//   テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { overflowX } from "./f10-kit";
import {
  PATH,
  WIDTHS,
  aiCard,
  btn,
  cardTitles,
  holdWrites,
  id,
  mockLedgerDefs,
  openDefs as openWith,
  saveBtn,
  signupOwner,
  stageList,
  stageRows,
  three,
  type Mock,
  type Owner,
} from "./k2018-ledger-def-mock";
import { msg } from "./settings-mock";

const AI = { name: "高本のAI", stopped: false };
const STOPPED_TEXT =
  "項目と段階を決めて保存するのはそのままできます。足した項目を過去の分まで埋める所だけ止まっています。運営が直しています。";
const BEFORE = "項目を足すなら、過去の 6 件は私が埋めておきます。合っているかは台帳で直せます。";
const FILLING = "「確度」は、過去の 6 件を私が埋めています（2 件まで済み）。合っているかは台帳で直せます。";
const ASKED = "マネージャーに頼みました";
const crumbs = (page: Page) => page.getByRole("navigation", { name: "いまの場所", exact: true });
const pickGroup = async (page: Page, name: RegExp): Promise<void> => {
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name }).click();
};

let owner: Owner;
test.beforeAll(async () => {
  owner = await signupOwner();
});
const openDefs = (page: Page, o: Parameters<typeof openWith>[2] = {}, width = 1440): Promise<Mock> =>
  openWith(page, owner, o, PATH, width);

test("K2018-UI-015 自分のAI の札：meta.ai が { name: 高本のAI, stopped: false } で頼みが無ければ、札（data-tone が ai）の題「高本のAI」と文「項目を足すなら、過去の 6 件は私が埋めておきます。…」が出て、右の札は 4 つ。帯「AI は止まっています」は出ない。meta.ai が null の時と、選んだ台帳が 0 件の時は札が無く 3 つ", async ({
  page,
}) => {
  await openDefs(page, { meta: { ai: AI } });
  await expect(stageRows(page)).toHaveCount(5);
  await expect(aiCard(page)).toHaveCount(1);
  await expect(aiCard(page).locator(".k-v2-card-title")).toHaveText("高本のAI");
  await expect(aiCard(page)).toContainText(BEFORE);
  await expect(cardTitles(page)).toHaveText([
    "既存への影響",
    "グループごとの段階",
    "高本のAI",
    "計算しないが、結果は持つ",
  ]);
  await expect(page.getByText("AI は止まっています", { exact: false })).toHaveCount(0);

  await page.unrouteAll({ behavior: "wait" });
  await mockLedgerDefs(page, { meta: { ai: null } });
  await page.reload();
  await expect(stageRows(page)).toHaveCount(5);
  await expect(aiCard(page)).toHaveCount(0);
  await expect(cardTitles(page)).toHaveText(["既存への影響", "グループごとの段階", "計算しないが、結果は持つ"]);

  await page.unrouteAll({ behavior: "wait" });
  await mockLedgerDefs(page, { meta: { ai: AI }, defs: three().map((d) => ({ ...d, count: 0 })) });
  await page.reload();
  await expect(page.getByRole("tab", { name: "案件 0 件", exact: true })).toBeVisible();
  await expect(aiCard(page)).toHaveCount(0);
});

test("K2018-UI-018 AI が止まっている：meta.ai.stopped が true なら、帯「AI は止まっています」と下絵の文が出て、自分のAI の札は出ない。段階を消して保存するのはそのままできる（口 1 回・「台帳の形を保存しました」）", async ({
  page,
}) => {
  const m = await openDefs(page, { meta: { ai: { ...AI, stopped: true } } });
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible();
  await expect(page.getByText(STOPPED_TEXT, { exact: true })).toBeVisible();
  await expect(aiCard(page)).toHaveCount(0);
  await btn(page, "段階「見積」を消す").click();
  await saveBtn(page).click();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible();
});

test("K2018-UI-019 マネージャーに頼む：形を変えられない人が押すと、頼む口に体 {} を 1 回送り「マネージャーに頼みました」が出る。答えを待つ間は押せない形で、もう一度押しても口は 1 回。答えが 409 E-LDG-004 なら正本の文が出て「マネージャーに頼みました」は出ない", async ({
  page,
}) => {
  const m = await openDefs(page, { meta: { can_manage: false } });
  const ask = btn(page, "マネージャーに頼む");
  await expect(ask).toBeVisible();
  holdWrites(m);
  await ask.click();
  await expect.poll(() => m.asks.length).toBe(1);
  await expectDisabled(ask);
  await ask.dispatchEvent("click");
  m.hold!();
  await expect(page.getByText(ASKED, { exact: true })).toBeVisible();
  await expect.poll(() => m.asks).toEqual([{}]);
  await expect.poll(() => m.saves.length).toBe(0);

  await page.unrouteAll({ behavior: "wait" });
  const m2 = await mockLedgerDefs(page, { meta: { can_manage: false } });
  m2.askNext = { status: 409, body: { error: "conflict", code: "E-LDG-004" } };
  await page.reload();
  await btn(page, "マネージャーに頼む").click();
  await expect(page.getByText(msg("E-LDG-004"), { exact: false })).toBeVisible();
  await expect.poll(() => m2.asks.length).toBe(1);
  await expect(page.getByText(ASKED, { exact: true })).toHaveCount(0);
});

test("K2018-UI-020 埋めている頼み：選んだ台帳の fills に waiting の頼み（確度・total 6・filled 2）が在れば、自分のAI の札の文は「「確度」は、過去の 6 件を私が埋めています（2 件まで済み）。…」。頼みの無い別の台帳（受託開発）を選ぶと足す前の文（3 件）に替わる", async ({
  page,
}) => {
  const fill = { id: id(700), ledger_id: id(10), field_id: id(202), status: "waiting", total: 6, filled: 2 };
  const defs = three().map((d) => (d.id === id(10) ? { ...d, fills: [fill] } : d));
  const m = await openDefs(page, { defs, meta: { ai: AI } });
  await expect(aiCard(page)).toContainText(FILLING);
  await expect(aiCard(page)).not.toContainText("項目を足すなら");
  await pickGroup(page, /受託開発/);
  await expect(aiCard(page)).toContainText("項目を足すなら、過去の 3 件は私が埋めておきます。");
  await expect.poll(() => m.reads).toBe(1);
});

test("K2018-UI-021 パンくず：「いまの場所」に「台帳」（行き先 /records）と「台帳の形」が出る", async ({ page }) => {
  await openDefs(page);
  await expect(stageRows(page)).toHaveCount(5);
  await expect(crumbs(page).getByRole("link", { name: "台帳", exact: true })).toHaveAttribute("href", "/records");
  await expect(crumbs(page).getByText("台帳の形", { exact: true })).toHaveCount(1);
});

for (const w of WIDTHS) {
  test(`K2018-UI-017 幅 ${w}：通常・0 個・形を変えられない人・AI が止まっている のどれも、横にはみ出さない（scrollWidth - clientWidth が 1 以下）`, async ({
    page,
  }) => {
    await openDefs(page, { meta: { ai: AI } }, w);
    await expect(stageRows(page)).toHaveCount(5);
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
    await page.unrouteAll({ behavior: "wait" });
    await mockLedgerDefs(page, { defs: [] });
    await page.reload();
    await expect(page.getByRole("region", { name: "まだ台帳がありません", exact: true })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
    await page.unrouteAll({ behavior: "wait" });
    await mockLedgerDefs(page, { meta: { can_manage: false } });
    await page.reload();
    await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
    await expect(stageList(page)).toHaveCount(0);
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
    await page.unrouteAll({ behavior: "wait" });
    await mockLedgerDefs(page, { meta: { ai: { ...AI, stopped: true } } });
    await page.reload();
    await expect(page.getByText("AI は止まっています", { exact: true })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
  });
}
