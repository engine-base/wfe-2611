// K-2064「台帳 /records の「〈台帳の名前〉を足す」と、台帳の 1 件 /records/:id の「直接編集」」の画面の試験（実 Chrome）。
//   口は作り物（k2064-records-mock.ts）。行 ID（K2064-UI-…）は 11_tickets/K-2064.md の行の表に 1 対 1 で結ぶ。
//   待つのは要素と口の数（固定の待ちは使わない）。足した・直したかは、口に届いた体と、口の答えの後と読み直しの後の形で見る
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import {
  DEALS,
  INQUIRIES,
  INVOICES,
  MSG,
  SATO,
  TAKA,
  WIDTHS,
  bodyRows,
  dialogOf,
  fieldId,
  openDetail,
  openRecords,
  overflowX,
  refuse,
  sixDeals,
  stageId,
  toList,
  toastOf,
  type RecordsMock,
} from "./k2019-records-mock";
import { DEALS_WIDE, F_HELPER, F_LINK, F_SOURCE, mockWrites } from "./k2064-records-mock";
import { msg } from "./settings-mock";

const TITLE = "みなと食品 画像編集サービス";
const minato = (m: RecordsMock) => m.rows[DEALS.id]!.find((r) => r.title === TITLE)!;
const about = (page: Page) => page.locator('section[aria-label="この件について"]');
const add = (d: Locator): Locator => d.getByRole("button", { name: "足す", exact: true });
const save = (d: Locator): Locator => d.getByRole("button", { name: "保存する", exact: true });
const box = (d: Locator, name: string): Locator => d.getByRole("textbox", { name, exact: true });
/** 選ぶ欄（必須の印「*」は読み上げの名前に入らないので、役と名前で当てる） */
const select = (d: Locator, name: string): Locator => d.getByRole("combobox", { name, exact: true });
const pick = async (page: Page, d: Locator, label: string, option: string): Promise<void> => {
  await select(d, label).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
async function openAdd(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "案件を足す", exact: true }).click();
  const d = dialogOf(page, "案件を足す");
  await expect(d).toBeVisible();
  return d;
}
async function openEdit(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "直接編集", exact: true }).click();
  const d = dialogOf(page, "直接編集");
  await expect(d).toBeVisible();
  return d;
}
/** 必須の 4 つを入れる */
async function fillMust(page: Page, d: Locator, title = "つばさ薬局 予約サイト"): Promise<void> {
  await box(d, "名前").fill(title);
  await box(d, "顧客").fill("つばさ薬局");
  await box(d, "金額（円）").fill("１，２００，０００");
  await pick(page, d, "担当", SATO.name);
}

test("K2064-UI-020 1 件を足す：台帳の形の項目が型ごとの欄で並び、段階は最初の段階が選ばれている。必須と任意を入れて「足す」と、担当は owner_id・金額は amount（全角と桁区切りを直した数）・ほかは data[項目の id] で 1 回送る。小窓が閉じて知らせが出て、一覧を 1 回読み直し、行が出る。頁を読み直しても出る", async ({
  page,
}) => {
  const w = await mockWrites(page, { ledgers: [DEALS_WIDE, INVOICES, INQUIRIES] });
  await openRecords(page);
  const d = await openAdd(page);
  await expect(select(d, "段階")).toContainText("リード");
  await fillMust(page, d);
  await pick(page, d, "段階", "商談");
  await box(d, "確度（%）").fill("40");
  await d.getByLabel("提案日", { exact: true }).fill("2026-12-20");
  await pick(page, d, "出どころ", "紹介");
  await box(d, "置き場").fill("https://example.com/a");
  await pick(page, d, "手伝う人", TAKA.name);
  await box(d, "本文").fill("予約の電話を減らしたい");
  await add(d).click();
  await expect.poll(() => w.creates.length).toBe(1);
  await expect
    .poll(() => w.creates[0]!.body)
    .toEqual({
      ledger_id: DEALS.id,
      title: "つばさ薬局 予約サイト",
      stage_id: stageId(DEALS, "talk"),
      owner_id: SATO.id,
      amount: 1_200_000,
      body: "予約の電話を減らしたい",
      data: {
        [fieldId("customer")]: "つばさ薬局",
        [fieldId("chance")]: 40,
        [fieldId("proposed")]: "2026-12-20",
        [F_SOURCE]: "紹介",
        [F_LINK]: "https://example.com/a",
        [F_HELPER]: TAKA.id,
      },
    });
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, "案件を足しました")).toBeVisible();
  await expect.poll(() => w.m.reads.list).toBe(2);
  await toList(page);
  await expect(bodyRows(page, "案件")).toHaveCount(7);
  await expect(bodyRows(page, "案件").first()).toContainText("つばさ薬局 予約サイト");
  await page.reload();
  await toList(page);
  await expect(bodyRows(page, "案件").first()).toContainText("1,200,000");
  expect(w.m.strays).toEqual([]);
});

test("K2064-UI-021 入力の確かめ：何も入れずに「足す」と、名前と必須の欄（顧客・金額・担当）の下に文が出て口を呼ばない。数でない金額・100 を超える割合・http で始まらないリンクも欄の下で断る", async ({
  page,
}) => {
  const w = await mockWrites(page, { ledgers: [DEALS_WIDE] });
  await openRecords(page);
  const d = await openAdd(page);
  await add(d).click();
  for (const text of [msg("E-REC-001"), "顧客を入れてください", "金額を入れてください", "担当を入れてください"])
    await expect(d.getByText(text, { exact: true })).toBeVisible();
  await expect(d.getByText("確度を入れてください", { exact: true })).toHaveCount(0);
  await fillMust(page, d);
  await box(d, "金額（円）").fill("百万");
  await box(d, "確度（%）").fill("101");
  await box(d, "置き場").fill("example.com");
  await add(d).click();
  await expect(d.getByText("金額は 0 以上の整数（12 桁まで）で入れてください", { exact: true })).toBeVisible();
  await expect(d.getByText("確度は 0 から 100 の数で入れてください", { exact: true })).toBeVisible();
  await expect(
    d.getByText("置き場は https:// か http:// で始まるリンクを入れてください", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => w.creates.length).toBe(0);
});

test("K2064-UI-022 断りとやり直し：422 E-REC-005（owner_id）は担当の欄の下に正本の文、403・503 は小窓の上に正本の文。網が切れた後に同じ中身で押し直すと同じ冪等キーで送る。入れた物は残り、通ると閉じる", async ({
  page,
}) => {
  const w = await mockWrites(page);
  await openRecords(page);
  const d = await openAdd(page);
  await fillMust(page, d);
  const owner = msg("E-REC-005");
  w.createNext.push({
    status: 422,
    body: {
      error: "validation_failed",
      code: "E-REC-005",
      message: owner,
      details: [{ field: "owner_id", message: owner }],
    },
  });
  await add(d).click();
  await expect(d.getByText(owner, { exact: true })).toBeVisible();
  await expect(d.getByRole("alert")).toHaveCount(0);
  w.createNext.push(refuse(403, "FORBIDDEN"));
  await add(d).click();
  await expect(d.getByRole("alert")).toContainText(MSG.FORBIDDEN);
  w.createNext.push("cut");
  await add(d).click();
  await expect(d.getByRole("alert")).toContainText(MSG["E-PAGE-003"]);
  await expect(box(d, "名前")).toHaveValue("つばさ薬局 予約サイト");
  await add(d).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => w.creates.length).toBe(4);
  await expect.poll(() => w.creates[3]!.key).toBe(w.creates[2]!.key);
});

test("K2064-UI-023 答えを待つ間は「やめる」が押せず口は 1 回。メンバーを読めなければ文と「メンバーをもう一度読む」が出て、押すと選べる（止めた人は出ない）", async ({
  page,
}) => {
  const w = await mockWrites(page);
  await openRecords(page);
  expect(w.memberReads).toBe(0);
  w.membersNext.push(refuse(503, "E-PAGE-003"));
  const d = await openAdd(page);
  await expect(d.getByText("メンバーを読めませんでした", { exact: false })).toBeVisible();
  await d.getByRole("button", { name: "メンバーをもう一度読む", exact: true }).click();
  await expect(d.getByText("メンバーを読めませんでした", { exact: false })).toHaveCount(0);
  await select(d, "担当").click();
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: TAKA.name, exact: true }).click();
  await box(d, "名前").fill("あ");
  await box(d, "顧客").fill("い");
  await box(d, "金額（円）").fill("1");
  const release = w.m.hold();
  await add(d).click();
  await expect.poll(() => w.creates.length).toBe(1);
  await expectDisabled(d.getByRole("button", { name: "やめる", exact: true }));
  release();
  await expect(d).toHaveCount(0);
  await expect.poll(() => w.creates.length).toBe(1);
});

test("K2064-UI-024 0 件と、段階の無い台帳：0 件の画面の「案件を足す」でも同じ小窓が開き、足すと一覧に替わる。段階が 0 の台帳では E-REC-022 の文と「台帳の形を決める」が出て、口を呼ばない", async ({
  page,
}) => {
  const w = await mockWrites(page, { rows: { [DEALS.id]: [], [INVOICES.id]: [], [INQUIRIES.id]: [] } });
  await openRecords(page);
  const d = await openAdd(page);
  await fillMust(page, d);
  await add(d).click();
  await expect(page.getByRole("link", { name: "つばさ薬局 予約サイト", exact: true })).toBeVisible();
  w.m.ledgers = [{ ...DEALS, stages: [], fields: [] }];
  w.m.rows[DEALS.id] = [];
  await page.reload();
  const none = await openAdd(page);
  await expect(none.getByRole("alert")).toContainText(MSG["E-REC-022"]);
  await expect(none.getByRole("link", { name: "台帳の形を決める" })).toHaveAttribute(
    "href",
    `/settings/ledgers?ledger=${DEALS.id}`,
  );
  await box(none, "名前").fill("あ");
  await add(none).click();
  await expect.poll(() => w.creates.length).toBe(1);
});

test("K2064-UI-025 直接編集：小窓に今の値が入っている（段階の欄は無い）。題・金額・担当を変え、確度を空にして「保存する」と、変えた欄だけを版 1 と一緒に 1 回送り（空にした欄は null）、題・この件について・左の一覧が替わる。頁を読み直しても同じ", async ({
  page,
}) => {
  const w = await mockWrites(page);
  const r = minato(w.m);
  await openDetail(page, r.id);
  const d = await openEdit(page);
  await expect(box(d, "名前")).toHaveValue(TITLE);
  await expect(box(d, "金額（円）")).toHaveValue("3300000");
  await expect(select(d, "担当")).toContainText(TAKA.name);
  await expect(d.getByLabel("提案日", { exact: true })).toHaveValue("2026-09-03");
  await expect(select(d, "段階")).toHaveCount(0);
  await box(d, "名前").fill("みなと食品 切り抜き");
  await box(d, "金額（円）").fill("2,500,000");
  await box(d, "確度（%）").fill("");
  await pick(page, d, "担当", SATO.name);
  await save(d).click();
  await expect.poll(() => w.updates.length).toBe(1);
  await expect
    .poll(() => w.updates[0])
    .toEqual({
      id: r.id,
      body: {
        version: 1,
        title: "みなと食品 切り抜き",
        owner_id: SATO.id,
        amount: 2_500_000,
        data: { [fieldId("chance")]: null },
      },
    });
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, "中身を直しました")).toBeVisible();
  const want = ["提案", "みなと食品 山田様", "2,500,000 円", "—", SATO.name, "2026-09-03"];
  await expect(about(page).locator("dd")).toHaveText(want);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("みなと食品 切り抜き");
  await expect(bodyRows(page, "案件").first()).toContainText("みなと食品 切り抜き");
  await page.reload();
  await expect(about(page).locator("dd")).toHaveText(want);
});

test("K2064-UI-026 直接編集の揺れ：変えずに「保存する」と口を呼ばずに閉じる。必須を空にすると断る。もとから空の必須（金額の無い 1 件）は、触らなければほかの欄を直せる", async ({
  page,
}) => {
  const w = await mockWrites(page);
  await openDetail(page, minato(w.m).id);
  let d = await openEdit(page);
  await save(d).click();
  await expect(d).toHaveCount(0);
  d = await openEdit(page);
  await box(d, "顧客").fill("");
  await save(d).click();
  await expect(d.getByText("顧客を入れてください", { exact: true })).toBeVisible();
  await expect.poll(() => w.updates.length).toBe(0);
  const bare = w.m.rows[DEALS.id]!.find((r) => r.title === "ひかり亭 テーブル注文")!;
  await openDetail(page, bare.id);
  d = await openEdit(page);
  await box(d, "確度（%）").fill("10");
  await save(d).click();
  await expect.poll(() => w.updates.map((x) => x.body)).toEqual([{ version: 1, data: { [fieldId("chance")]: 10 } }]);
});

test("K2064-UI-027 直接編集の断り：503 は小窓の中に正本の文で、入れた物が残りやり直せる。409 E-REC-020 は小窓を閉じて文を知らせ、1 件を読み直す。404 は見つからない形に替わる", async ({
  page,
}) => {
  const w = await mockWrites(page);
  await openDetail(page, minato(w.m).id);
  let d = await openEdit(page);
  await box(d, "顧客").fill("みなと食品 佐々木様");
  w.updateNext.push(refuse(503, "E-PAGE-003"));
  await save(d).click();
  await expect(d.getByRole("alert")).toContainText(MSG["E-PAGE-003"]);
  await expect(box(d, "顧客")).toHaveValue("みなと食品 佐々木様");
  const before = w.m.reads.get;
  w.updateNext.push(refuse(409, "E-REC-020"));
  await save(d).click();
  await expect(d).toHaveCount(0);
  await expect(toastOf(page, MSG["E-REC-020"])).toBeVisible();
  await expect.poll(() => w.m.reads.get).toBe(before + 1);
  // 失敗の知らせは自分で閉じるまで残る（notice.tsx）。下の中央で「直接編集」に重なるので、人と同じく「閉じる」で消してから押す
  const told = page.locator(".k-toast").filter({ hasText: MSG["E-REC-020"] });
  await told.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(told).toHaveCount(0);
  d = await openEdit(page);
  await box(d, "顧客").fill("べつの人");
  w.updateNext.push(refuse(404, "NOT_FOUND"));
  await save(d).click();
  await expect(page.getByText(MSG["E-PAGE-001"])).toBeVisible();
});

test("K2064-UI-028 担当でない「メンバー」の項目：値は人の id でなく名前で出る（1 件と一覧）", async ({ page }) => {
  const rows = sixDeals().map((r) => (r.title === TITLE ? { ...r, data: { ...r.data, [F_HELPER]: SATO.id } } : r));
  const w = await mockWrites(page, {
    ledgers: [{ ...DEALS_WIDE, list_columns: [F_HELPER] }],
    rows: { [DEALS.id]: rows },
  });
  await openDetail(page, minato(w.m).id);
  await expect(about(page).locator("dd").last()).toHaveText(SATO.name);
  await openRecords(page);
  await toList(page);
  await expect(bodyRows(page, "案件").filter({ hasText: TITLE })).toContainText(SATO.name);
  await expect(page.getByText(SATO.id)).toHaveCount(0);
});

test("K2064-UI-029 1 件の画面の「追加項目を足す」で種類「選択」を選ぶと選ぶ物の欄が出る。空では足せず、入れて「決める」と options つきで送る", async ({
  page,
}) => {
  const w = await mockWrites(page);
  await openDetail(page, minato(w.m).id);
  await about(page).getByRole("button", { name: "追加項目を足す" }).click();
  const d = dialogOf(page, "追加項目を足す・並べ替える");
  await box(d, "項目の名前").fill("区分");
  await pick(page, d, "種類", "選択");
  await add(d).click();
  await expect(d.getByText("選ぶ物を 1 つ以上入れてください", { exact: true })).toBeVisible();
  await d.getByLabel("選ぶ物 1", { exact: true }).fill("新規");
  await add(d).click();
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect.poll(() => w.m.defSaves.length).toBe(1);
  await expect
    .poll(() => (w.m.defSaves[0]!.body["fields"] as unknown[]).at(-1))
    .toEqual({
      name: "区分",
      type: "select",
      required: false,
      options: ["新規"],
      role: null,
    });
});

test("K2064-UI-030 幅：375／768／1440 で、足す小窓と直接編集の小窓の横のはみ出しが 0", async ({ page }) => {
  const w = await mockWrites(page, { ledgers: [DEALS_WIDE] });
  const inner = (d: Locator): Promise<number> => d.evaluate((el) => el.scrollWidth - el.clientWidth);
  for (const width of WIDTHS) {
    await openRecords(page, "", width);
    const d = await openAdd(page);
    expect(await overflowX(page), `足す ${width}`).toBeLessThanOrEqual(0);
    expect(await inner(d), `足すの中 ${width}`).toBeLessThanOrEqual(0);
    await openDetail(page, minato(w.m).id, width);
    const e = await openEdit(page);
    expect(await overflowX(page), `直接編集 ${width}`).toBeLessThanOrEqual(0);
    expect(await inner(e), `直接編集の中 ${width}`).toBeLessThanOrEqual(0);
  }
});
