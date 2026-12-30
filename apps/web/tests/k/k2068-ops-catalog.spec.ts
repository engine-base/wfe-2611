// K-2068（P-22）：運営が配るもの（スキル・フック・テンプレ）を 1 つずつ直して版を出し、会社のスキルに出て、読み直しても残る（PC）。
//   ログイン・口・DB は本物。直に置く物は、試験だけのプランと、版 1 を配った形の 3 つ（種の行は全部の会社に効くので触らない）。
//   テンプレは会社の画面に出る所が無いので、運営の画面の読み直しで見る。行は 11_tickets/K-2068.md
import { expect, test, type Locator, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import {
  opsDesk,
  ownCatalog,
  ownPlan,
  passKeyAgain,
  tenantOf,
  type OpsDesk,
  type OwnCatalog,
  type OwnPlan,
} from "../_lib/e2e-4";
import { answered } from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import { btn, dialogOf, toastOf } from "../_lib/ops-dpa";
import { openScreen, watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const box = new Mailbox();
let desk: OpsDesk | null = null;
let plan: OwnPlan | null = null;
let catalog: OwnCatalog | null = null;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.afterEach(async () => {
  await catalog?.drop();
  catalog = null;
  await plan?.drop();
  plan = null;
  await desk?.close();
  desk = null;
});

const H1 = "配るもの";
/** タブを選び、一覧からその 1 件を右の窓で開く */
async function openItem(page: Page, tab: "スキル" | "フック" | "テンプレ", name: string): Promise<Locator> {
  await page.getByRole("tab", { name: new RegExp(`^${tab} \\d+$`) }).click();
  await btn(page, `${name} の中身を見る`).click();
  const item = page.getByRole("dialog", { name: `${tab} ${name}`, exact: true });
  await expect(item).toBeVisible();
  return item;
}
/** 字の欄を書き替え、口に残るまで待つ */
async function rewrite(page: Page, field: Locator, id: string, text: string): Promise<void> {
  const saved = answered(page, "PATCH", new RegExp(`/api/v1/ops/catalog/${id}$`));
  await field.fill(text);
  await field.blur();
  await saved;
}
const confirmOf = (page: Page, title: string): Locator => page.getByRole("alertdialog", { name: title, exact: true });

test("K2068-UI-405 運営がスキル・フック・テンプレを 1 つずつ直して版を出すと、会社のスキルに直した中身と運営の決まりと新しい版が出る。読み直しても残る", async ({
  page,
  browser,
}) => {
  await ownIp(page.context(), 74);
  await hideRealBridge(page);
  const watch = watchPage(page);
  const me = await newcomer(page, box, "配るもの");
  const tenantId = await tenantOf(me.memberId);
  plan = await ownPlan(tenantId, `試験の配る先 ${uniq()}`);
  catalog = await ownCatalog(tenantId, plan.id);
  const { skill, hook, template } = catalog;
  const summary = `議事録を決まった事だけにまとめる ${uniq()}`;
  const message = `担当の人に見せてから送ってください ${uniq()}`;
  const subject = `打ち合わせのお礼 ${uniq()}`;
  desk = await opsDesk(browser, "配るもの");
  const { page: ops } = desk;
  await openScreen(ops, { path: "/ops/skills", h1: H1 });

  // スキル：直す → 版を出す（最初の 1 回だけ本人確認）
  const s = await openItem(ops, "スキル", skill.name);
  await rewrite(ops, s.getByRole("textbox", { name: "すること", exact: true }), skill.id, summary);
  await expect(s.getByText("v2 の下書き", { exact: true }).first()).toBeVisible();
  await btn(s, "v2 を配る").click();
  await btn(confirmOf(ops, `${skill.name} の v2 を配りますか`), "新しい版を配る").click();
  await passKeyAgain(ops);
  await expect(toastOf(ops, `${skill.name} の v2 を配りました`)).toBeVisible();
  await btn(s, "閉じる").click();
  await expect(s).toHaveCount(0);

  // フック
  const h = await openItem(ops, "フック", hook.name);
  await rewrite(
    ops,
    h.getByRole("textbox", { name: "止まった時にユーザーに出す文 1 行目", exact: true }),
    hook.id,
    message,
  );
  await btn(h, "v2 をかける").click();
  await btn(confirmOf(ops, `${hook.name} の v2 をかけますか`), "新しい版をかける").click();
  await expect(toastOf(ops, `${hook.name} の v2 をかけました`)).toBeVisible();
  await btn(h, "閉じる").click();
  await expect(h).toHaveCount(0);

  // テンプレ
  const t = await openItem(ops, "テンプレ", template.name);
  await btn(t, "中身を直す").click();
  const form = dialogOf(ops, "テンプレを直す");
  const field = form.getByRole("textbox", { name: "件名", exact: true });
  await field.fill(subject);
  await field.blur();
  await expect(field).toHaveText(subject);
  await form.locator('input[name="template-note"]').fill("件名を分かりやすくした");
  await btn(form, "下書きに保存する").click();
  await expect(toastOf(ops, `テンプレ「${template.name}」の下書きを保存しました`)).toBeVisible();
  await btn(t, "v2 を配る").click();
  await btn(confirmOf(ops, `${template.name} の v2 を配りますか`), "新しい版を配る").click();
  await expect(toastOf(ops, `${template.name} の v2 を配りました`)).toBeVisible();

  // 運営の側：開き直しても、直した中身と版 2 が残る
  //   版の行の形は物で違う：テンプレだけ「v2（いまの版） ・ 月/日」（template-detail.tsx の versionLabel）
  for (const [id, name, words, version] of [
    [skill.id, skill.name, summary, /^v2 ・ \d+\/\d+$/],
    [hook.id, hook.name, message, /^v2 ・ \d+\/\d+$/],
    [template.id, template.name, subject, /^v2（いまの版） ・ \d+\/\d+$/],
  ] as const) {
    await openScreen(ops, { path: `/ops/skills?item=${id}`, h1: null, text: name });
    await expect(ops.getByRole("textbox", { name: "題名", exact: true })).toHaveText(name);
    await expect(ops.getByText(version).first(), `${name} の版`).toBeVisible();
    await expect(ops.getByText(words, { exact: true }).first(), `${name} の直した中身`).toBeVisible();
  }

  // 会社の側：スキルに出る（読み直しても残る）
  await openScreen(page, { path: "/ai/skills", h1: "スキル" });
  const article = page.getByRole("article", { name: skill.name, exact: true });
  for (const when of ["開いた時", "読み直した時"]) {
    const row = page.getByRole("table", { name: "運営が配っているスキル" }).getByRole("row");
    await expect(row.filter({ hasText: skill.name }), when).toContainText(summary);
    await row.getByText(skill.name, { exact: true }).click();
    await expect(article, when).toContainText("第 2 版");
    await expect(article, "かけたフックの決まりが出る").toContainText(
      `運営の決まり：実行の前に人の承認が要ります。${message}`,
    );
    await page.reload();
  }
  expect(watch.take(), "会社の側：ブラウザの誤りと 5xx が 0").toEqual([]);
  expect(desk.watch.take(), "運営の側：ブラウザの誤りと 5xx が 0").toEqual([]);
});
