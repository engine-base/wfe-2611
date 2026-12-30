// K-2068（並び P-17・P-18・P-19）：管理者がワークスペースの管理の中で、会社モデル・AI の動かし方・退会を本物の口で最後まで押す（PC の Chromium）。
//   会社は試験ごとに自分で作る。口の答えは作らない。行は 11_tickets/K-2068.md
import { expect, test, type Page } from "@playwright/test";
import { admin, hideRealBridge, uniq } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { adminMenu, button, dialog, h1, h2, login, menuOnPc, otherPc, stepUp, tenantOf, toast } from "../_lib/e2e-3";
import { expectDisabled } from "../_lib/hydrated";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { teammate } from "../_lib/prep";
import { watchPage } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });
const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());

async function enter(page: Page, tag: string): Promise<Newcomer> {
  await ownIp(page.context(), 73);
  await hideRealBridge(page);
  return newcomer(page, box, tag);
}

test("K2068-UI-301 会社モデル：管理者が台帳の形を変えると版が 1 つ増え、読み直しても残る。メンバーは開けない", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "会社モデル");
  const watch = watchPage(page);
  const ledger = `問い合わせ ${uniq()}`;
  const tenant = await tenantOf(me.memberId);
  await page.goto("/settings/ledgers");
  await button(page, "台帳を足す").first().click();
  const add = dialog(page, "台帳を足す");
  await add.getByRole("textbox", { name: "名前", exact: true }).fill(ledger);
  await button(add, "足す").click();
  await expect(add).toHaveCount(0);
  const shape = page.getByRole("heading", { name: `会社の全部の台帳「${ledger}」の段階`, exact: true });
  await expect(shape).toBeVisible();
  const ledgerUrl = page.url();

  // 版は日本時間の 1 日に 1 つ。ここまでの変更を前の日の物にして、この後の変更を次の版にする
  await admin("update app.company_model_changes set changed_on = changed_on - 1 where tenant_id = $1", [tenant]);
  // 台帳の画面は管理の枠の外：左のメニューの「ワークスペースの管理」から入る
  await (await menuOnPc(page)).getByRole("link", { name: "ワークスペースの管理", exact: true }).click();
  await expectArrived(page, /\/members$/);
  await adminMenu(page).getByRole("link", { name: "会社モデル", exact: true }).click();
  await expectArrived(page, /\/company-model$/, { message: "ワークスペースの管理の中から会社モデルを開く" });
  await expect(h1(page, "会社モデル")).toBeVisible();
  const versions = page.getByRole("tab", { name: /^版の履歴 \d+$/ });
  const count = async (): Promise<number> => Number((await versions.innerText()).replace(/\D/g, ""));
  await expect(versions).toBeVisible();
  const before = await count();
  expect(before, "台帳を足した版が在る").toBeGreaterThan(0);

  // 台帳の形を変える：段階を 1 つ足して保存する
  await page.goto(ledgerUrl);
  await expect(shape).toBeVisible();
  await button(page, "段階を足す").click();
  const stage = dialog(page, "段階を足す");
  await stage.getByRole("textbox", { name: "名前", exact: true }).fill("受付");
  await button(stage, "足す").click();
  await expect(stage).toHaveCount(0);
  await button(page, "保存する").click();
  await expect(toast(page, "台帳の形を保存しました")).toBeVisible();

  await page.goto("/company-model");
  await expect.poll(count, { message: "版が 1 つ増える" }).toBe(before + 1);
  const newest = page.getByRole("table", { name: "版の履歴（会社モデル全体）" }).getByRole("row").nth(1);
  const kept = async (): Promise<void> => {
    await versions.click();
    await expect(newest).toContainText(`第 ${before + 1} 版`);
    await expect(newest).toContainText(`台帳の形「${ledger}」`);
    await expect(newest).toContainText(me.name);
  };
  await kept();
  await page.reload();
  await expect.poll(count).toBe(before + 1);
  await kept();

  const mate = await teammate(me, "見る人");
  const other = await otherPc(browser, mate.token);
  await other.goto("/company-model");
  await expect(other.getByText("この画面を見る権限がありません").first()).toBeVisible();
  await expect(other.getByRole("tab")).toHaveCount(0);
  await other.context().close();
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

const picked = (page: Page, name: string, value: string) =>
  page.locator(`section[aria-labelledby="llm-routes-title"] input[type="radio"][name="${name}"][value="${value}"]`);

test("K2068-UI-302 会社の AI の動かし方：道を選んで保存すると読み直しても残る。確かめられないキーは預からず、預けてあるキーは失効できる", async ({
  page,
}) => {
  const me = await enter(page, "会社の AI");
  const watch = watchPage(page);
  const tenant = await tenantOf(me.memberId);
  const key = `k2068-${uniq()}`;
  const label = `試験の提供者 ${key}`;
  // 提供者を本当に呼ばないための下ごしらえ：どこにも届かない確かめ先の提供者を 1 つ足し、もう 1 つの提供者には預けてあるキーの行を置く
  await admin(
    "insert into llm_providers (key, label, verify_url, verify_header, sort) values ($1, $2, 'https://127.0.0.1:1/', 'x-api-key', 900)",
    [key, label],
  );
  await admin("insert into llm_keys (tenant_id, provider_key, vault_ref, deposited_by) values ($1, 'openai', $2, $3)", [
    tenant,
    `k2068-none-${uniq()}`,
    me.memberId,
  ]);
  try {
    await page.goto("/members");
    await adminMenu(page).getByRole("link", { name: "AI の動かし方", exact: true }).click();
    await expectArrived(page, /\/settings\/llm$/, { message: "ワークスペースの管理の中から開く" });
    await expect(h1(page, "AI の動かし方")).toBeVisible();
    await expect(picked(page, "llm-default", "bridge"), "最初は各自の PC").toBeChecked();
    await expectDisabled(picked(page, "llm-default", "managed"), "運営が許していない道は選べない");

    await page.getByRole("radio", { name: /^会社の API キー（/ }).click();
    await page.getByRole("radio", { name: /^会社の API キーで動かす/ }).click();
    await button(page, "保存する").click();
    await expect(toast(page, "AI の動かし方を保存しました")).toBeVisible();
    await page.reload();
    await expect(picked(page, "llm-default", "byok"), "読み直しても残る").toBeChecked();
    await expect(picked(page, "llm-offline", "byok"), "読み直しても残る").toBeChecked();
    expect(watch.take(), "ここまでブラウザの誤りと 5xx が 0").toEqual([]);

    // 確かめ先に届かないキーは預からない
    const rowOf = (name: string) => page.locator("li.k-set-row").filter({ hasText: name });
    await button(page, `${label}：預ける`).click();
    const d = dialog(page, "会社の API キーを預ける");
    await d.locator('input[name="llm-api-key"]').fill("k2068-not-a-real-key");
    await button(d, "確かめて預ける").click();
    await expect(toast(page, "提供者に確かめられませんでした")).toBeVisible();
    await expect(d, "小窓は開いたまま").toBeVisible();
    await button(d, "やめる").click();
    await expect(d).toHaveCount(0);
    await expect(rowOf(label)).toContainText("未登録");
    const seen = watch.take().filter((x) => !x.includes(`口が 502：PUT /api/v1/llm-routes/keys/${key}`));
    expect(seen, "確かめられない時の 502 のほかに誤りが無い").toEqual([]);

    // 預けてあるキーを失効させる
    await expect(rowOf("OpenAI").filter({ hasText: "預けた人" })).toContainText(me.name);
    await button(page, "OpenAI：失効させる").click();
    await expect(toast(page, "OpenAI のキーを失効させました")).toBeVisible();
    await expect(button(page, "OpenAI：預ける")).toBeVisible();
    await page.reload();
    await expect(button(page, "OpenAI：預ける"), "読み直しても失効したまま").toBeVisible();
    const live = await admin(
      "select 1 from llm_keys where tenant_id = $1 and revoked_at is null and deleted_at is null",
      [tenant],
    );
    expect(live, "生きているキーは 0").toHaveLength(0);
  } finally {
    await admin("delete from llm_providers where key = $1", [key]);
  }
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-303 退会する：名前と本人確認で申し込むと、ほかの端末が切れる。入り直して取り消すと、読み直しても元の形", async ({
  page,
  browser,
}) => {
  const me = await enter(page, "退会");
  const watch = watchPage(page);
  const other = await otherPc(browser);
  await other.goto("/login");
  await login(other, me);
  await expectArrived(other, /\/tickets$/, { message: "ほかの端末でも入れている" });

  await page.goto("/settings/close");
  await expect(h2(page, "退会の手続き")).toBeVisible();
  await button(page, "退会の手続きへ進む").click();
  const d = dialog(page, "退会する");
  await expectDisabled(button(d, "退会する"), "名前を入れるまで押せない");
  await d.getByLabel("確かめのため、ワークスペースの名前を入れてください", { exact: true }).fill(me.company);
  await button(d, "退会する").click();
  await stepUp(page);
  await expect(h2(page, "退会しました")).toBeVisible();

  // ほかの端末：開き直すとログインの画面へ戻される
  await other.goto("/tickets");
  await expect(other).toHaveURL(/\/login(\?|$)/);
  await other.context().close();

  // 入り直して取り消す
  await page.goto("/settings/close");
  await expect(page).toHaveURL(/\/login\?/);
  await login(page, me);
  await expectArrived(page, /\/settings\/close$/, { message: "入り直すと退会の画面へ戻る" });
  await expect(h2(page, "退会の手続き中")).toBeVisible();
  await button(page, "本人確認して取り消す").click();
  await stepUp(page);
  await expect(toast(page, "退会の手続きを取り消しました")).toBeVisible();
  await page.reload();
  await expect(h2(page, "退会の手続き")).toBeVisible();
  await expect(button(page, "退会の手続きへ進む")).toBeVisible();
  await page.goto("/tickets");
  await expect(h1(page, "チケット"), "取り消した後はふつうに使える").toBeVisible();
  expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});
