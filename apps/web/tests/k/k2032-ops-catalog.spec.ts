// K-2032「運営の配るもの（/ops/skills）：スキル・フック・テンプレの 3 つのタブ」の画面の試験（実 Chrome）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-catalog。部品は features/V2/ops-catalog（下絵も同じ部品で描く）。
//   口は網の手前で差し替える（ops-mock.ts → ops-catalog-mock.ts の順）。行 ID は 11_tickets/K-2032.md の行の表。
//   書いた事は、口に届いた体と、口の答えで置き換わった表の行で見る
import { expect, test, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { CAT_PATH, MAIL, MAIL_CONTENT, mockCatalog, writes, type CatalogMock } from "./ops-catalog-mock";

async function open(page: Page, baseURL: string | undefined, path = CAT_PATH): Promise<CatalogMock> {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "0193c5a0-0000-7000-8000-000000020320", caps: ["distribute"] } }) },
  });
  const m = await mockCatalog(page);
  await signInOps(page, local(baseURL), path, 1440);
  return m;
}
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
/** スキルの表の行（右の窓が開いている間も数えられるよう、役でなく表の行で拾う） */
const row = (page: Page, name: string) =>
  page.locator("tbody tr").filter({ has: page.locator(`[aria-label="${name} の中身を見る"]`) });
const openMail = (page: Page) => page.getByRole("button", { name: "メールを送る の中身を見る", exact: true }).click();
const releaseBtn = (page: Page) => page.getByRole("button", { name: "新しい版を配る", exact: true });
const confirm = (page: Page) =>
  page.getByRole("dialog").or(page.getByRole("alertdialog")).filter({ hasText: "を配りますか" });

test.describe("K-2032 配るものの画面", () => {
  test("K2032-UI-003 /ops/skills に 3 つのタブと数が出る。スキルを開いて「すること」を直すと updateOpsCatalogItem が 1 回だけ呼ばれ、行に「v3 の下書き」の札が出る。頁で開くと道に残り、開き直しても同じ 1 件が出る", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await expect(page.locator(".k-page-head h1")).toHaveText("配るもの");
    for (const name of ["スキル 2", "フック 1", "テンプレ 1"]) await expect(tab(page, name)).toBeVisible();
    await expect(page.getByText("下絵", { exact: false })).toHaveCount(0);
    await openMail(page);
    const what = page.getByRole("textbox", { name: "何を決めるか", exact: true });
    await what.fill("短いメールを書く");
    await what.blur();
    await expect(row(page, "メールを送る").getByText("v3 の下書き", { exact: true })).toHaveCount(1);
    await expect.poll(() => writes(m)).toHaveLength(1);
    await expect
      .poll(() => writes(m)[0])
      .toMatchObject({
        call: `PATCH /api/v1/ops/catalog/${MAIL}`,
        body: { rev: 4, content: { summary: "短いメールを書く", body: MAIL_CONTENT.body, login: "Gmail" } },
      });
    await page.goto(`${local(baseURL)}${CAT_PATH}?item=${MAIL}`);
    await expect(page.locator('nav[aria-label="いまの場所"]')).toContainText("メールを送る");
    await expect(tab(page, "スキル 2")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "何を決めるか", exact: true })).toHaveText("短いメールを書く");
  });

  test("K2032-UI-004 版を出す：確かめに v2 → v3 と配るプランが出る。やめると何も送らない。決めると releaseOpsCatalogItem が 1 回呼ばれ、行の版が v3 になる。ほかの人が先に変えていた時は断りの知らせが出て読み直す", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await openMail(page);
    await releaseBtn(page).first().click();
    await expect(confirm(page)).toContainText("メールを送る の v3 を配りますか");
    await expect(confirm(page)).toContainText("無料・チーム");
    await confirm(page).getByRole("button", { name: "やめる", exact: true }).click();
    await expect(confirm(page)).toHaveCount(0);
    expect(writes(m)).toEqual([]);

    m.reply = () => ({ status: 409, body: { error: "conflict", code: "E-CAT-002" } });
    await releaseBtn(page).first().click();
    const again = page.waitForResponse(
      (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/v1/ops/catalog",
    );
    await confirm(page).getByRole("button", { name: "新しい版を配る", exact: true }).click();
    await again;
    await expect(page.locator(".k-toast-error")).toHaveCount(1);

    m.reply = null;
    await releaseBtn(page).first().click();
    await confirm(page).getByRole("button", { name: "新しい版を配る", exact: true }).click();
    await expect(row(page, "メールを送る")).toContainText("v3 ・ 12/28");
    await expect
      .poll(() => writes(m).map((w) => w.call))
      .toEqual(Array(2).fill(`POST /api/v1/ops/catalog/${MAIL}/release`));
    await expect.poll(() => writes(m)[1]?.body).toEqual({ rev: 4 });
  });
});
