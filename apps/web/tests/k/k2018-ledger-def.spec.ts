// K-2018「台帳の形 /settings/ledgers を口 listLedgerDefs・updateLedgerDef・askLedgerDefManager につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ledger-def の default・group-other・company-wide・empty・forbidden（apps/web/features/V2/ledger-def/）。
//   自分のAI の札・AI が止まっている帯・マネージャーに頼む・パンくず・幅は k2018-ledger-def-more.spec.ts。作り物の口と的は k2018-ledger-def-mock.ts。
//   ここは「画面が口の答えをどう出し、何を送るか」を見る。行 ID（K2018-UI-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。
//   待つのは要素と口の数（固定の待ちは使わない）。押せない形は手当ての後に確かめる（_lib/hydrated.ts の expectDisabled）。
//   テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { openAt } from "./f10-kit";
import {
  PATH,
  btn,
  fieldTable,
  holdWrites,
  id,
  openDefs as openWith,
  saveBtn,
  signupOwner,
  stageList,
  stageNames,
  stageRows,
  three,
  type FieldA,
  type Mock,
  type Owner,
  type StageA,
} from "./k2018-ledger-def-mock";
import { msg } from "./settings-mock";

let owner: Owner;
test.beforeAll(async () => {
  owner = await signupOwner();
});
const openDefs = (page: Page, o: Parameters<typeof openWith>[2] = {}, path = PATH): Promise<Mock> =>
  openWith(page, owner, o, path);

test("K2018-UI-001 通常：題「台帳」・いまのタブ「台帳の形」・「どのグループの台帳か」は最初のグループ（営業）・タブ「案件 6 件」・見出し「営業の台帳「案件」の段階」・段階 5 行が口の並びで出て「n 番目」（終わりの段階は「n 番目・終わりの段階」）・項目 5 行に種類の字（文字・金額（円）・割合（%）・選択（紹介／問い合わせ／既存のお客様）・メンバー）と必須の印・「既存への影響」に 6 件・右の箱に 3 つの台帳の段階。口は読む 1 回だけ", async ({
  page,
}) => {
  const m = await openDefs(page);
  await expect(page.getByRole("heading", { level: 1, name: "台帳", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "台帳の形", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("tab", { name: "案件 6 件", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "営業の台帳「案件」の段階", exact: true })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(5);
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "見積", "受注", "失注"]);
  await expect(stageRows(page).nth(1)).toContainText("2 番目");
  await expect(stageRows(page).nth(3)).toContainText("4 番目・終わりの段階");
  const rows = fieldTable(page).locator("tbody tr");
  await expect(rows).toHaveCount(5);
  const want: [string, string, string][] = [
    ["案件名", "文字", "必須"],
    ["金額", "金額（円）", "必須"],
    ["確度", "割合（%）", "—"],
    ["出どころ", "選択（紹介／問い合わせ／既存のお客様）", "—"],
    ["担当", "メンバー", "必須"],
  ];
  for (const [i, cells] of want.entries()) for (const c of cells) await expect(rows.nth(i)).toContainText(c);
  await expect(page.getByText("営業の台帳「案件」には 6 件あります", { exact: false })).toBeVisible();
  const all = page.getByRole("list", { name: "グループごとの台帳と段階", exact: true });
  await expect(all.getByRole("listitem")).toHaveCount(3);
  await expect(all.locator('[aria-current="true"]')).toContainText("案件");
  await expect.poll(() => m.reads).toBe(1);
  await expect.poll(() => m.saves.length).toBe(0);
});

test("K2018-UI-002 グループと台帳を選ぶ：「どのグループの台帳か」で受託開発を選ぶと、タブ「制作の進み 3 件」・見出し「受託開発の台帳「制作の進み」の段階」・段階 3 行・項目 2 行（日付・リンク）に替わる。「会社の全部で使う台帳」を選ぶと見出し「会社の全部の台帳「問い合わせ」の段階」。口は読み直さない", async ({
  page,
}) => {
  const m = await openDefs(page);
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /受託開発/ }).click();
  await expect(page.getByRole("tab", { name: "制作の進み 3 件", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "受託開発の台帳「制作の進み」の段階", exact: true })).toBeVisible();
  expect(await stageNames(page)).toEqual(["要件", "実装", "納品"]);
  await expect(fieldTable(page).locator("tbody tr")).toHaveCount(2);
  await expect(fieldTable(page)).toContainText("日付");
  await expect(fieldTable(page)).toContainText("リンク");
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /会社の全部で使う台帳/ }).click();
  await expect(page.getByRole("heading", { name: "会社の全部の台帳「問い合わせ」の段階", exact: true })).toBeVisible();
  await expect.poll(() => m.reads).toBe(1);
});

test("K2018-UI-003 入口：/settings/ledgers?ledger=<制作の進みの id> で開くと、受託開発の「制作の進み」が選ばれている。無い id なら最初の台帳（営業の案件）", async ({
  page,
}) => {
  await openDefs(page, {}, `${PATH}?ledger=${id(11)}`);
  await expect(page.getByRole("heading", { name: "受託開発の台帳「制作の進み」の段階", exact: true })).toBeVisible();
  await page.goto(`${PATH}?ledger=${id(999)}`);
  await expect(page.getByRole("heading", { name: "営業の台帳「案件」の段階", exact: true })).toBeVisible();
});

test("K2018-UI-004 消して保存する：段階「見積」の × と項目「確度」の × を押すと行が消える（口は呼ばない）。「保存する」で、口に version 4 と、残した段階 4 つ・項目 4 つを今の id つきで今の順に（選び肢と役の印つきで）1 回送り、体に layouts・list_columns・summary は無い。答えが来ると「台帳の形を保存しました」が出て、段階 4 行・項目 4 行のまま", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  await btn(page, "追加項目「確度」を消す").click();
  await expect(stageRows(page)).toHaveCount(4);
  await expect(fieldTable(page).locator("tbody tr")).toHaveCount(4);
  await expect.poll(() => m.saves.length).toBe(0);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect.poll(() => m.saves[0]?.id).toBe(id(10));
  await expect.poll(() => m.saves[0]?.body["version"]).toBe(4);
  await expect
    .poll(() => (m.saves[0]?.body["stages"] as StageA[]).map((x) => [x.id, x.name, x.color_key, x.done]))
    .toEqual([
      [id(100), "問い合わせ", "gray", false],
      [id(101), "提案", "blue", false],
      [id(103), "受注", "green", true],
      [id(104), "失注", "red", true],
    ]);
  await expect
    .poll(() => (m.saves[0]?.body["fields"] as FieldA[]).map((x) => [x.id, x.type]))
    .toEqual([
      [id(200), "text"],
      [id(201), "money"],
      [id(203), "select"],
      [id(204), "member"],
    ]);
  await expect
    .poll(() => (m.saves[0]?.body["fields"] as FieldA[])[2]?.options)
    .toEqual(["紹介", "問い合わせ", "既存のお客様"]);
  await expect
    .poll(() => (m.saves[0]?.body["fields"] as FieldA[]).map((x) => x.role ?? null))
    .toEqual(["title", "amount", null, "owner"]);
  await expect.poll(() => Object.keys(m.saves[0]?.body ?? {}).sort()).toEqual(["fields", "stages", "version"]);
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "受注", "失注"]);
  await expect.poll(() => m.saves.length).toBe(1);
});

test("K2018-UI-005 続けて保存する：1 回保存した後にもう 1 つ段階を消して保存すると、口に送る version は答えで来た 5", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  await saveBtn(page).click();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await btn(page, "段階「失注」を消す").click();
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(2);
  await expect.poll(() => m.saves[1]!.body["version"]).toBe(5);
  await expect.poll(() => (m.saves[1]?.body["stages"] as StageA[]).length).toBe(3);
});

test("K2018-UI-006 やめる・替える：段階を 1 つ消して「やめる」を押すと 5 行に戻る。段階を 1 つ消したまま別のグループを選んで戻っても 5 行に戻る。どちらも保存の口を呼ばない。変えていない時の「保存する」「やめる」は押せない形", async ({
  page,
}) => {
  const m = await openDefs(page);
  await expectDisabled(saveBtn(page));
  await expectDisabled(btn(page, "やめる"));
  await btn(page, "段階「見積」を消す").click();
  await expect(stageRows(page)).toHaveCount(4);
  await expect(saveBtn(page)).toBeEnabled();
  await btn(page, "やめる").click();
  await expect(stageRows(page)).toHaveCount(5);
  await btn(page, "段階「提案」を消す").click();
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /受託開発/ }).click();
  await expect(stageRows(page)).toHaveCount(3);
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /営業/ }).click();
  await expect(stageRows(page)).toHaveCount(5);
  await expect.poll(() => m.saves.length).toBe(0);
});

test("K2018-UI-007 並べ替える：段階「問い合わせ」のつまみに焦点を置き、Enter でつかみ ↓ を 2 回・Enter で決めると、行が 提案・見積・問い合わせ・受注・失注 の順になる（口は呼ばない）。保存すると、その順で段階を送る。つかんで Esc なら元の順", async ({
  page,
}) => {
  const m = await openDefs(page);
  const grip = () => btn(page, "段階「問い合わせ」をつかんで並べ替える");
  await grip().focus();
  await page.keyboard.press("Enter");
  await expect(grip()).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "見積", "受注", "失注"]);
  await grip().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect(await stageNames(page)).toEqual(["提案", "見積", "問い合わせ", "受注", "失注"]);
  await expect(stageRows(page).nth(2)).toContainText("3 番目");
  await expect.poll(() => m.saves.length).toBe(0);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect
    .poll(() => (m.saves[0]?.body["stages"] as StageA[]).map((x) => x.id))
    .toEqual([id(101), id(102), id(100), id(103), id(104)]);
});

test("K2018-UI-008 答えを待つ間：「保存する」を押してから答えが来るまで、「保存する」「やめる」と段階・項目の × は押せない形で、もう一度押しても口は 1 回。答えが来ると押せる形に戻る", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  holdWrites(m);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expectDisabled(saveBtn(page));
  await expectDisabled(btn(page, "やめる"));
  await expectDisabled(btn(page, "段階「提案」を消す"));
  await saveBtn(page).dispatchEvent("click");
  m.hold!();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect(btn(page, "段階「提案」を消す")).toBeEnabled();
});

test("K2018-UI-009 版が違う：保存の答えが 409 E-LDG-002 なら、その番号の正本の文が出て、口を読み直し（読む 2 回）、消した行は読み直した形（5 行）に戻る。「台帳の形を保存しました」は出ない", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  m.failNext = { status: 409, body: { error: "conflict", code: "E-LDG-002" } };
  await saveBtn(page).click();
  await expect(page.getByText(msg("E-LDG-002"), { exact: false })).toBeVisible();
  await expect.poll(() => m.reads).toBe(2);
  await expect(stageRows(page)).toHaveCount(5);
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toHaveCount(0);
});

test("K2018-UI-010 保存の失敗：答えが 503 E-PAGE-003 なら正本の文が出て、消した後の形（4 行）は残り、「保存する」をもう一度押せる（2 回目は 200 で「台帳の形を保存しました」）。答えが 403 なら権限が無い文が出て、行は 4 行のまま", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  m.failNext = { status: 503, body: { error: "dependency", code: "E-PAGE-003" } };
  await saveBtn(page).click();
  await expect(page.getByText(msg("E-PAGE-003"), { exact: false })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(4);
  await saveBtn(page).click();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await expect.poll(() => m.saves.length).toBe(2);
  await btn(page, "段階「失注」を消す").click();
  m.failNext = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  await saveBtn(page).click();
  await expect(page.getByText("この台帳の形を変える権限がありません", { exact: false })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(3);
});

test("K2018-UI-011 足す・変えるの押す物：「台帳を足す」「段階を足す」「追加項目を足す」と段階の「名前を変える」は押せる形で「（準備中）」の字が無い。押すと小窓が開き、やめると口を呼ばず行は変わらない（小窓の中は K2064-UI-001 から）", async ({
  page,
}) => {
  const m = await openDefs(page);
  for (const [name, title] of [
    ["台帳を足す", "台帳を足す"],
    ["段階を足す", "段階を足す"],
    ["追加項目を足す", "追加項目を足す"],
    ["段階「提案」の名前を変える", "段階「提案」の名前を変える"],
  ] as const) {
    await expect(btn(page, name)).toBeEnabled();
    await expect(btn(page, name)).not.toHaveAttribute("title", /準備中/);
    await btn(page, name).click();
    const d = page.getByRole("dialog", { name: title, exact: true });
    await expect(d).toBeVisible();
    await d.getByRole("button", { name: "やめる", exact: true }).click();
    await expect(d).toHaveCount(0);
  }
  await expect(stageRows(page)).toHaveCount(5);
  await expect.poll(() => [m.reads, m.saves.length, m.creates.length]).toEqual([1, 0, 0]);
});

test("K2018-UI-012 0 個：口の data が空で can_manage が true なら「まだ台帳がありません」と押せる「台帳を足す」だけが出て、グループを選ぶ欄・タブ・「保存する」は無い", async ({
  page,
}) => {
  await openDefs(page, { defs: [] });
  await expect(page.getByRole("region", { name: "まだ台帳がありません", exact: true })).toBeVisible();
  await expect(btn(page, "台帳を足す")).toBeEnabled();
  await expect(page.getByLabel("どのグループの台帳か", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);
});

test("K2018-UI-013 形を変えられない人：口の meta.can_manage が false なら「この画面を見る権限がありません」とボタン「マネージャーに頼む」・「戻る」（行き先 /records）が出て、段階・項目・「保存する」は出ない。保存の口は呼ばない", async ({
  page,
}) => {
  const m = await openDefs(page, { meta: { can_manage: false } });
  await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
  await expect(btn(page, "マネージャーに頼む")).toBeVisible();
  await expect(page.getByRole("link", { name: "戻る", exact: true })).toHaveAttribute("href", "/records");
  await expect(stageList(page)).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);
  await expect.poll(() => m.saves.length).toBe(0);
  await expect.poll(() => m.asks.length).toBe(0);
});

test("K2018-UI-014 書けない台帳：can_manage は true でも、選んだ台帳の can_edit が false なら、段階と項目は読めて、×・つまみ・「保存する」は押せない形（title「この台帳の形を変える権限がありません」）", async ({
  page,
}) => {
  const defs = three().map((d) => (d.id === id(10) ? { ...d, can_edit: false } : d));
  const m = await openDefs(page, { defs });
  await expect(stageRows(page)).toHaveCount(5);
  for (const name of ["段階「提案」を消す", "段階「提案」をつかんで並べ替える", "追加項目「確度」を消す"]) {
    await expectDisabled(btn(page, name));
    await expect(btn(page, name)).toHaveAttribute("title", "この台帳の形を変える権限がありません");
  }
  await btn(page, "段階「提案」を消す").dispatchEvent("click");
  await expect(stageRows(page)).toHaveCount(5);
  await expectDisabled(saveBtn(page));
  await expect.poll(() => m.saves.length).toBe(0);
});

test("K2018-UI-016 読めない：読む口が 503 なら、段階も「まだ台帳がありません」も出ず、E-PAGE-003 の正本の文が出る", async ({
  page,
}) => {
  await page.route(/\/api\/v1\/ledger-defs(\?.*)?$/, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "dependency", code: "E-PAGE-003" }),
    }),
  );
  await openAt(page, owner.token, PATH);
  await expect(page.getByText(msg("E-PAGE-003"), { exact: false })).toBeVisible();
  await expect(stageList(page)).toHaveCount(0);
  await expect(page.getByText("まだ台帳がありません", { exact: true })).toHaveCount(0);
});
