// K-2065：運営が開示資料の DPA の雛形を置く・差し替える・サブプロセッサを足す・新しい版を出す・前の版に戻す → 会社の設定から同じ PDF が開け、お知らせが届く。
//   運営は本物のログインの画面からパスキーで入る（_lib/ops-person.ts）。口と DB は本物。大きい PDF を直に読ませる住所の先（置き場）は _lib/bucket.ts が署名を確かめて返す。
//   PDF はその場で作る「試験用」と書いた最小の物だけ。版の番号は同じ組の試験と分け合うので、いつも口から読む。行は 11_tickets/K-2065.md
import { expect, test, type Page } from "@playwright/test";
import { hideRealBridge, uniq } from "../_lib/api";
import { openBucket, type Bucket } from "../_lib/bucket";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp } from "../_lib/newcomer";
import {
  NOT_YET,
  btn,
  dialogOf,
  disclosureNow,
  liveVersion,
  openedPdf,
  openedUrl,
  placeDpa,
  recordOpened,
  toastOf,
} from "../_lib/ops-dpa";
import { dropOps, enterOps, opsPerson, type OpsPerson } from "../_lib/ops-person";
import { watchPage } from "../_lib/screen-watch";
import { testPdf, type TestPdf } from "../_lib/test-pdf";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 240_000 });
const PUBLISH = "出す（全社にお知らせ）";
const box = new Mailbox();
let ops: OpsPerson | null = null;
let bucket: Bucket;
test.beforeAll(async () => {
  bucket = await openBucket();
  await box.open();
});
test.afterAll(async () => {
  await box.close();
  await bucket?.close();
});
test.afterEach(async () => {
  if (ops) await dropOps(ops);
  ops = null;
});

/** 確かめの小窓で押し、第 version 版が出たと知らせが出るまで */
async function release(page: Page, title: string, version: number): Promise<void> {
  const d = dialogOf(page, title);
  await btn(d, PUBLISH).click();
  await expect(toastOf(page, `第 ${version} 版を出しました`)).toContainText("全社にお知らせを送りました");
  await expect(d, "出せたら小窓が閉じる").toHaveCount(0);
}
/** 会社の設定の行から PDF を開き、置いた物と同じ中身か見る */
async function companySees(page: Page, dpaVersion: number, pdf: TestPdf): Promise<void> {
  await page.goto("/settings/company");
  const row = page.locator("li.k-set-row").filter({ hasText: "DPA の雛形" });
  await expect(row).toContainText(`第 ${dpaVersion} 版`);
  const got = await openedPdf(page, btn(row, "DPA の雛形の PDF を開く"));
  expect(got.equals(pdf.buffer), `会社が開いた PDF は運営が置いた物（${pdf.name}）と同じ`).toBe(true);
}
async function companyNoticed(page: Page, version: number): Promise<void> {
  await page.goto("/notices");
  await expect(
    page.getByText(`開示資料を第 ${version} 版に更新しました`).first(),
    `第 ${version} 版のお知らせが会社に届く`,
  ).toBeVisible();
}

test("K2065-UI-008 運営が雛形を置いて版を出すと会社が同じ PDF を開け、差し替えは次の版まで出ず、前の版に戻すと前の PDF に戻る。どの版もお知らせが届く", async ({
  page,
  browser,
}) => {
  const company = await browser.newContext();
  const theirs = await company.newPage();
  await ownIp(company, 67);
  await hideRealBridge(theirs);
  await recordOpened(theirs);
  await newcomer(theirs, box, "開示");

  const first = testPdf(`試験用-1-${uniq()}.pdf`, "first");
  const second = testPdf(`試験用-2-${uniq()}.pdf`, "second", 5 * 1024 * 1024); // 1 回で送れる大きさを超える物
  ops = await opsPerson("開示");
  await ownIp(page.context(), 68);
  await recordOpened(page);
  const watch = watchPage(page);
  const token = await enterOps(page, ops);

  // 1 つ目を置く → 運営はすぐ開ける → 版を出す → 会社に出る
  const start = await disclosureNow(page, token);
  const dpa1 = await placeDpa(page, start, first, `試験用に確かめた 1 ${uniq()}`);
  expect((await openedPdf(page, btn(page, "PDF を開く"))).equals(first.buffer), "運営が開いた PDF も同じ").toBe(true);
  const v1 = liveVersion(start) + 1;
  await btn(page, "新しい版を出す").click();
  await release(page, `第 ${v1} 版を出す`, v1);
  await expect(page.getByText(NOT_YET, { exact: true }), "出した後は「まだ出ていない」が消える").toHaveCount(0);
  await companySees(theirs, dpa1, first);
  await companyNoticed(theirs, v1);

  // 差し替える（会社はまだ前の物）・サブプロセッサを足す → 次の版を出す
  const after1 = await disclosureNow(page, token);
  const dpa2 = await placeDpa(page, after1, second, `試験用に確かめた 2 ${uniq()}`);
  await companySees(theirs, dpa1, first);
  const partner = `試験の委託先 ${uniq()}`;
  await btn(page, "サブプロセッサを足す").click();
  const sub = dialogOf(page, "サブプロセッサを足す");
  await sub.getByLabel(/^会社\*?$/).fill(partner);
  await sub.getByLabel(/^目的\*?$/).fill("試験の保管");
  await sub.getByLabel(/^所在\*?$/).fill("日本");
  await sub.getByLabel(/^扱うデータ\*?$/).fill("試験のデータ");
  const from = new Date(Date.parse(`${after1.today}T00:00:00Z`) + (after1.notice_days + 1) * 86_400_000);
  await sub.getByLabel(/^有効になる日\*?$/).fill(from.toISOString().slice(0, 10));
  await btn(sub, "足す").click();
  await expect(toastOf(page, "サブプロセッサを足しました")).toBeVisible();
  const row = page
    .getByRole("table", { name: "サブプロセッサの一覧", exact: true })
    .getByRole("row")
    .filter({ hasText: partner });
  await expect(row, "足しただけでは未通知").toContainText("未通知");
  const v2 = v1 + 1;
  await btn(page, "新しい版を出す").click();
  await release(page, `第 ${v2} 版を出す`, v2);
  await expect(row, "版を出すと知らせた形になる").not.toContainText("未通知");
  await companySees(theirs, dpa2, second);
  const dpaRow = theirs.locator("li.k-set-row").filter({ hasText: "DPA の雛形" });
  await bucket.expectSignedOnly(await openedUrl(theirs, btn(dpaRow, "DPA の雛形の PDF を開く")));
  await companyNoticed(theirs, v2);

  // 前の版に戻す → 会社の PDF も前の物に戻る（新しい版として知らせる）
  await btn(page, `第 ${v1} 版 に戻す`).click();
  const v3 = v2 + 1;
  await release(page, `第 ${v1} 版に戻す`, v3);
  await companySees(theirs, dpa1, first);
  await companyNoticed(theirs, v3);
  await expect
    .poll(async () => liveVersion(await disclosureNow(page, token)), { message: "公開中は戻した版" })
    .toBe(v3);
  expect(watch.take(), "運営の画面でブラウザの誤りと 5xx が 0").toEqual([]);
  await company.close();
});
