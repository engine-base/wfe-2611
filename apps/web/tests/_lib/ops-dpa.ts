// 運営の開示資料（/ops/disclosure）を本物の口で押す手つき（K-2065）：雛形の PDF を置く・版を読む・開いた PDF の住所を拾う。
//   上げる道（分けて口の受け口へ PUT → 口が確かめて置く）は本物。台の置き場は口の手元のフォルダ。大きい物を直に読ませる住所の相手（S3）は _lib/bucket.ts が立てる
import { expect, type Locator, type Page } from "@playwright/test";
import { asPerson } from "./prep";
import type { TestPdf } from "./test-pdf";

export interface DisclosureNow {
  versions: { version: number; state: "draft" | "live" | "old"; id: string | null }[];
  has_diff: boolean;
  notice_days: number;
  today: string;
  dpa: { version: number; file_name: string; live: boolean } | null;
}
/** 今の開示資料（本物の口。DB は同じ組のほかの試験と分け合うので、版の番号はいつもここから読む） */
export async function disclosureNow(page: Page, token: string): Promise<DisclosureNow> {
  const r = await asPerson(page, token, "GET", "/ops/disclosure");
  if (r.status !== 200 || !r.data) throw new Error(`開示資料の口が ${r.status}（${r.code ?? ""}）`);
  return r.data as unknown as DisclosureNow;
}
export const liveVersion = (d: DisclosureNow): number => d.versions.find((v) => v.state === "live")?.version ?? 0;

export const btn = (at: Page | Locator, name: string): Locator => at.getByRole("button", { name, exact: true });
export const dialogOf = (page: Page, title: string): Locator =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
export const toastOf = (page: Page, text: string): Locator => page.locator(".k-toast").filter({ hasText: text });
export const NOT_YET = "この雛形は、まだ会社に出ていません。次に新しい版を出した時に会社に出ます。";

/** 小窓を開き、PDF・確かめた日・中身を入れる（まだ押さない）。既に在れば「差し替える」の方になる */
export async function fillDpa(page: Page, now: DisclosureNow, pdf: TestPdf, note: string): Promise<Locator> {
  const title = now.dpa ? "雛形を差し替える" : "雛形を置く";
  await btn(page, title).click();
  const d = dialogOf(page, title);
  await d.locator('input[type="file"]').setInputFiles(pdf);
  await expect(d.getByRole("list", { name: "選んだファイル", exact: true })).toContainText(pdf.name);
  await d.getByLabel(/^法務が確かめた日\*?$/).fill(now.today);
  await d.getByLabel(/^確かめた中身\*?$/).fill(note);
  return d;
}
/** 雛形を置く（差し替える）。置いた雛形の版を返す */
export async function placeDpa(page: Page, now: DisclosureNow, pdf: TestPdf, note: string): Promise<number> {
  const d = await fillDpa(page, now, pdf, note);
  await btn(d, now.dpa ? "差し替える" : "置く").click();
  const version = (now.dpa?.version ?? 0) + 1;
  await expect(toastOf(page, `DPA の雛形の第 ${version} 版を置きました`)).toBeVisible();
  await expect(d, "置けたら小窓が閉じる").toHaveCount(0);
  await expect(page.getByText(pdf.name), "置いた PDF の名前が出る").toBeVisible();
  await expect(page.getByText(note), "確かめた中身が出る").toBeVisible();
  await expect(page.getByText(NOT_YET, { exact: true }), "置いただけでは会社に出ない").toBeVisible();
  return version;
}

/** 新しい窓で開く代わりに、開こうとした住所を覚える（頭の無いブラウザは PDF を画面に出せない）。頁を開く前に 1 回 */
export const recordOpened = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const w = window as unknown as { k2065Opened: string[] };
    w.k2065Opened = [];
    window.open = (url) => {
      w.k2065Opened.push(String(url));
      return null;
    };
  });
/** 押して開いた PDF の住所 */
export async function openedUrl(page: Page, press: Locator): Promise<string> {
  const opened = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { k2065Opened: string[] }).k2065Opened);
  const before = (await opened()).length;
  await press.click();
  await expect.poll(async () => (await opened()).length, { message: "PDF を開く住所が 1 つ出る" }).toBe(before + 1);
  return (await opened())[before]!;
}
/** 押して開いた PDF の中身（期限つきの住所を、画面と別に読む） */
export async function openedPdf(page: Page, press: Locator): Promise<Buffer> {
  const res = await fetch(await openedUrl(page, press));
  expect(res.status, "期限つきの住所から PDF が読める").toBe(200);
  return Buffer.from(await res.arrayBuffer());
}
