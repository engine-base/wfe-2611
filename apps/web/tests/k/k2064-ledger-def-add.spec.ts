// K-2064「台帳の形 /settings/ledgers で、台帳・段階・追加項目を足す、段階の名前を変える」の画面の試験（実 Chrome）。
//   口は作り物（k2018-ledger-def-mock.ts）。足す口・保存する口の振る舞いそのもの（権限・同じ名前・上限・版）は
//   口の試験 apps/api/test/features/F9/ledger-def*.test.ts が持つ。ここは「画面が何を送り、答えをどう出すか」を見る。
//   行 ID（K2064-UI-…）は 11_tickets/K-2064.md の行の表に 1 対 1 で結ぶ。待つのは要素と口の数（固定の待ちは使わない）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import {
  ACCT,
  PATH,
  SALES,
  WIDTHS,
  btn,
  fieldTable,
  holdWrites,
  id,
  openDefs as openWith,
  saveBtn,
  signupOwner,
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
const openDefs = (page: Page, o: Parameters<typeof openWith>[2] = {}, path = PATH, width = 1440): Promise<Mock> =>
  openWith(page, owner, o, path, width);
const dialog = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
const add = (d: Locator): Locator => d.getByRole("button", { name: "足す", exact: true });
const nameOf = (d: Locator): Locator => d.getByRole("textbox", { name: "名前", exact: true });

test("K2064-UI-001 台帳を足す：小窓でグループ「経理」と名前「請求」を決めて「足す」と、口に { name, scope_id } が 1 回飛び、小窓が閉じて「台帳「請求」を足しました」。足した台帳（段階も項目も 0）が開き、道が ?ledger=<足した id>、読み直した後も同じ台帳が出る。グループの選び肢に会社のいちばん上は出ない", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await d.getByLabel("どのグループの台帳にするか").click();
  await expect(page.getByRole("option")).toHaveText(["営業", "受託開発", "経理", "会社の全部で使う台帳"]);
  await page.getByRole("option", { name: "経理", exact: true }).click();
  await nameOf(d).fill("  請求 ");
  await add(d).click();
  await expect.poll(() => m.creates).toEqual([{ name: "請求", scope_id: ACCT.id }]);
  await expect(d).toHaveCount(0);
  await expect(page.getByText("台帳「請求」を足しました", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "経理の台帳「請求」の段階", exact: true })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(0);
  await expectArrived(page, new RegExp(`ledger=${id(21)}$`));
  await page.reload();
  await expect(page.getByRole("heading", { name: "経理の台帳「請求」の段階", exact: true })).toBeVisible();
});

test("K2064-UI-002 0 個から足す・会社の全部：台帳が 0 個の画面の「台帳を足す」で名前だけ入れて「足す」と scope_id は null で送り、「会社の全部の台帳」の形が開く", async ({
  page,
}) => {
  const m = await openDefs(page, { defs: [] });
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await nameOf(d).fill("問い合わせ");
  await add(d).click();
  await expect.poll(() => m.creates).toEqual([{ name: "問い合わせ", scope_id: null }]);
  await expect(page.getByRole("heading", { name: "会社の全部の台帳「問い合わせ」の段階", exact: true })).toBeVisible();
});

test("K2064-UI-003 台帳を足す時の入力の確かめ：名前が空・41 字なら欄の下に文が出て口を呼ばない", async ({ page }) => {
  const m = await openDefs(page);
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await nameOf(d).fill("　 ");
  await add(d).click();
  await expect(d.getByText("名前を入れてください", { exact: true })).toBeVisible();
  await nameOf(d).fill("あ".repeat(41));
  await add(d).click();
  await expect(d.getByText("名前は 40 字までで入れてください", { exact: true })).toBeVisible();
  await expect.poll(() => m.creates.length).toBe(0);
});

test("K2064-UI-004 台帳を足す時の断りとやり直し：同じ名前（409 E-LDG-001）・権限が無い（403）・調子が悪い（503）は小窓の中に文が出て、入れた名前は残り、もう一度「足す」と通る", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await expect(d.getByLabel("どのグループの台帳にするか")).toContainText("営業");
  await nameOf(d).fill("案件");
  for (const [status, code, text] of [
    [409, "E-LDG-001", msg("E-LDG-001")],
    [403, "FORBIDDEN", "このグループに台帳を足す権限がありません。グループを選び直してください"],
    [503, "E-PAGE-003", msg("E-PAGE-003")],
  ] as const) {
    m.createNext = { status, body: { error: "refused", code } };
    await add(d).click();
    await expect(d.getByRole("alert")).toContainText(text);
    await expect(nameOf(d)).toHaveValue("案件");
  }
  await nameOf(d).fill("見込み");
  await add(d).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.creates.at(-1)).toEqual({ name: "見込み", scope_id: SALES.id });
  await expect.poll(() => m.creates.length).toBe(4);
});

test("K2064-UI-005 答えを待つ間：「足す」を押してから答えが来るまで「やめる」は押せず、もう一度押しても口は 1 回", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await nameOf(d).fill("見込み");
  holdWrites(m);
  await add(d).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expectDisabled(d.getByRole("button", { name: "やめる", exact: true }));
  await nameOf(d).press("Enter");
  m.hold!();
  await expect(d).toHaveCount(0);
  await expect.poll(() => m.creates.length).toBe(1);
});

test("K2064-UI-006 グループを読めない時：グループの口が 503 なら文と「グループをもう一度読む」が出て、押すと選べる", async ({
  page,
}) => {
  const m = await openDefs(page);
  m.scopesNext = { status: 503, body: { error: "dependency", code: "E-PAGE-003" } };
  await btn(page, "台帳を足す").click();
  const d = dialog(page, "台帳を足す");
  await expect(d.getByText("グループを読めませんでした", { exact: false })).toBeVisible();
  await btn(page, "グループをもう一度読む").click();
  await expect(d.getByLabel("どのグループの台帳にするか")).toContainText("営業");
  await expect.poll(() => m.scopeReads).toBe(2);
});

test("K2064-UI-007 段階を足す：名前「内示」・色「青緑」・終わりの段階で「足す」と 6 行目に出る（口は呼ばない）。「保存する」で、今ある 5 つは id つき・足した段階は id なしで送り、保存の後と読み直しの後も 6 行", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階を足す").click();
  const d = dialog(page, "段階を足す");
  await nameOf(d).fill("内示");
  await d.getByRole("radio", { name: "青緑", exact: true }).check();
  await d.getByRole("checkbox").check();
  await add(d).click();
  await expect(d).toHaveCount(0);
  await expect(stageRows(page).nth(5)).toContainText("6 番目・終わりの段階");
  await expect.poll(() => m.saves.length).toBe(0);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  const sent = (): Partial<StageA>[] => m.saves[0]!.body["stages"] as Partial<StageA>[];
  await expect.poll(() => sent().map((x) => x.id ?? null)).toEqual([id(100), id(101), id(102), id(103), id(104), null]);
  await expect.poll(() => sent()[5]).toEqual({ name: "内示", color_key: "teal", done: true });
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "見積", "受注", "失注", "内示"]);
  await page.reload();
  await expect(stageRows(page)).toHaveCount(6);
});

test("K2064-UI-008 段階の名前を変える：「提案」の小窓には今の値が入っていて、同じ台帳の「見積」と同じ名前は断る。「提案中」にして「決める」と行が替わり、「やめる」で元に戻る。もう一度変えて保存すると、同じ id で名前だけ替わって送られる", async ({
  page,
}) => {
  const m = await openDefs(page);
  const rename = async (to: string): Promise<Locator> => {
    await btn(page, "段階「提案」の名前を変える").click();
    const d = dialog(page, "段階「提案」の名前を変える");
    await expect(nameOf(d)).toHaveValue("提案");
    await expect(d.getByRole("radio", { name: "青", exact: true })).toBeChecked();
    await nameOf(d).fill(to);
    await d.getByRole("button", { name: "決める", exact: true }).click();
    return d;
  };
  const d = await rename("見積");
  await expect(d.getByText("同じ名前がすでにあります", { exact: true })).toBeVisible();
  await nameOf(d).fill("提案中");
  await d.getByRole("button", { name: "決める", exact: true }).click();
  await expect(d).toHaveCount(0);
  expect((await stageNames(page))[1]).toBe("提案中");
  await btn(page, "やめる").click();
  expect((await stageNames(page))[1]).toBe("提案");
  await rename("提案中");
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect
    .poll(() => (m.saves[0]!.body["stages"] as StageA[])[1])
    .toEqual({
      id: id(101),
      name: "提案中",
      color_key: "blue",
      done: false,
    });
});

test("K2064-UI-009 追加項目を足す：種類の選び肢は口の 7 つ。「選択」は選ぶ物が空だと断り、2 つ入れて必須で足すと「選択（A／B）」・必須で表に出る。保存すると id なし・role null・options つきで送り、読み直しの後も出る", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "追加項目を足す").click();
  const d = dialog(page, "追加項目を足す");
  await nameOf(d).fill("区分");
  await d.getByLabel("種類").click();
  await expect(page.getByRole("option")).toHaveText([
    "文字",
    "金額（円）",
    "割合（%）",
    "選択",
    "メンバー",
    "日付",
    "リンク",
  ]);
  await page.getByRole("option", { name: "選択", exact: true }).click();
  await add(d).click();
  await expect(d.getByText("選ぶ物を 1 つ以上入れてください", { exact: true })).toBeVisible();
  await d.getByLabel("選ぶ物 1", { exact: true }).fill("新規");
  await d.getByRole("button", { name: "選ぶ物を足す", exact: true }).click();
  await d.getByLabel("選ぶ物 2", { exact: true }).fill("継続");
  await d.getByRole("checkbox").check();
  await add(d).click();
  await expect(d).toHaveCount(0);
  const last = fieldTable(page).locator("tbody tr").last();
  await expect(last).toContainText("選択（新規／継続）");
  await expect(last).toContainText("必須");
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect
    .poll(() => (m.saves[0]!.body["fields"] as Partial<FieldA>[])[5])
    .toEqual({
      name: "区分",
      type: "select",
      required: true,
      options: ["新規", "継続"],
      role: null,
    });
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await page.reload();
  await expect(fieldTable(page).locator("tbody tr")).toHaveCount(6);
});

test("K2064-UI-010 書けない台帳：can_edit が false の台帳では「段階を足す」「名前を変える」「追加項目を足す」は押せない形（title「この台帳の形を変える権限がありません」）。「台帳を足す」は押せる", async ({
  page,
}) => {
  await openDefs(page, { defs: three().map((x) => (x.id === id(10) ? { ...x, can_edit: false } : x)) });
  for (const name of ["段階を足す", "段階「提案」の名前を変える", "追加項目を足す"]) {
    await expectDisabled(btn(page, name));
    await expect(btn(page, name)).toHaveAttribute("title", "この台帳の形を変える権限がありません");
    await btn(page, name).dispatchEvent("click");
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(btn(page, "台帳を足す")).toBeEnabled();
});

test("K2064-UI-011 上限と捨てる知らせ：段階が上限（meta.limits.stages）なら「段階を足す」で小窓は開かず E-LDG-003 の文。段階を消して保存していない時の「台帳を足す」には「保存していない変更は消えます」が出る", async ({
  page,
}) => {
  await openDefs(page, { meta: { limits: { ledgers: 50, stages: 5, fields: 50, name_chars: 40 } } });
  await btn(page, "段階を足す").click();
  await expect(page.getByText(msg("E-LDG-003"), { exact: false })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await btn(page, "段階「見積」を消す").click();
  await btn(page, "台帳を足す").click();
  await expect(dialog(page, "台帳を足す").getByText("保存していない変更は消えます", { exact: false })).toBeVisible();
});

test("K2064-UI-012 幅：375／768／1440 で、3 つの小窓（選ぶ物の欄を出した形）のどれも横のはみ出しが 0", async ({
  page,
}) => {
  for (const w of WIDTHS) {
    await openDefs(page, {}, PATH, w);
    for (const name of ["台帳を足す", "段階を足す", "追加項目を足す"]) {
      await btn(page, name).click();
      const d = dialog(page, name);
      await expect(d).toBeVisible();
      if (name === "追加項目を足す") {
        await d.getByLabel("種類").click();
        await page.getByRole("option", { name: "選択", exact: true }).click();
        await expect(d.getByLabel("選ぶ物 1", { exact: true })).toBeVisible();
      }
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${name} ${w}`).toBeLessThanOrEqual(0);
      const inner = await d.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(inner, `${name} の中 ${w}`).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");
      await expect(d).toHaveCount(0);
    }
  }
});
