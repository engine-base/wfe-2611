// K-2072：チケットの設定の「追加項目」「種別」で、保存の答えを待つ間に入れた直しが、答えの後も残り、続けて保存できる（実 Chrome）。
//   前は、答えが届いた時に書きかけを丸ごと捨てていた。保存の口は settings-mock.ts の hold で止める。固定の待ちは使わない
import { expect, test, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { F_AMOUNT, K_BILL, kindsTaka, mockSettings } from "./settings-mock";

const PATH = "/workspace/ticket-settings";
const save = (page: Page) => page.getByRole("button", { name: "保存する", exact: true });
/** 右の欄（名前を保存すると見出しの名前も替わるので、名前では探さない） */
const form = (page: Page) => page.locator('form[aria-label$="を直す"]');
const nameBox = (page: Page) => form(page).getByRole("textbox", { name: "名前", exact: true });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

test("K2072-UI-003 追加項目：名前の保存を待つ間に型を替えると、保存の後も型の直しが残り、続けて保存すると型だけを送る", async ({
  page,
}) => {
  const mk = await mockSettings(page);
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=fields&id=${F_AMOUNT}`);
  await nameBox(page).fill("請求の額");
  const release = mk.hold("updateField");
  await save(page).click();
  await expect.poll(() => mk.count("updateField")).toBe(1);
  const type = form(page).getByRole("combobox", { name: "型", exact: true });
  await type.click();
  await page.getByRole("option", { name: "日付", exact: true }).click();
  release();
  await expect(page.locator(".k-toast")).toContainText("追加項目「請求の額」を保存しました");
  await expect(type).toContainText("日付");
  await save(page).click();
  await expect.poll(() => mk.count("updateField")).toBe(2);
  await expect.poll(() => mk.last("updateField")?.body).toEqual({ field_type: "date" });
});

test("K2072-UI-004 種別：名前の保存を待つ間に書き足すと、保存の後も書き足した字が残り、続けて保存できる", async ({
  page,
}) => {
  const mk = await mockSettings(page);
  const before = kindsTaka().find((k) => k.id === K_BILL)!.name;
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=kinds&id=${K_BILL}`);
  await expect(nameBox(page)).toHaveValue(before);
  await nameBox(page).fill("請求の仕事");
  const release = mk.hold("updateKind");
  await save(page).click();
  await expect.poll(() => mk.count("updateKind")).toBe(1);
  await nameBox(page).fill("請求の仕事 2");
  release();
  await expect(page.locator(".k-toast")).toContainText("種別「請求の仕事」を保存しました");
  await expect(nameBox(page)).toHaveValue("請求の仕事 2");
  await save(page).click();
  await expect.poll(() => mk.last("updateKind")?.body).toEqual({ name: "請求の仕事 2" });
});
