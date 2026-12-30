// 運営の開示資料（/ops/disclosure）を本物の口で押す手つき（K-2065）：雛形の PDF を置く・版を読む・開いた PDF の住所を拾う。
//   置き場だけは台の都合で橋を渡す：台には S3 の相手が居ないのに、口は S3 の住所（STORAGE_ENDPOINT）の上げ先を返す（読み書きは手元のフォルダ）。
//   だからブラウザが直に PUT する 1 回だけを受け、同じ PDF を、口が読む手元のフォルダの同じ鍵へ置く。上げ先を求める口・確かめて置く口・開く口は本物。
//   注意：上げ先を口の住所に書き換えているので、頁の決まり（CSP の connect-src）が本当の置き場への PUT を許すかは、この試験では分からない
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { localDriver } from "../../../../packages/storage/src/local";
import { API } from "./api";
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

const storeRoot = (): string => {
  const dir = process.env["KANAME_DEV_STORAGE_DIR"];
  if (dir) return dir;
  const temp = process.env["RUNNER_TEMP"];
  if (!temp) throw new Error("口の置き場のフォルダが分からない（KANAME_DEV_STORAGE_DIR か RUNNER_TEMP を渡す）");
  return join(temp, "kaname-storage");
};
const KEY = /tenants\/[0-9a-f-]{36}\/[0-9a-f-]{36}/;

/** 直に上げる 1 回を受ける。file() は、いま画面で選んだ PDF（ブラウザの体は頼みから読めない事が在るので、試験の側の物を置く） */
export async function bridgeUploads(page: Page, file: () => TestPdf): Promise<void> {
  await page.route(`${API}/api/v1/ops/disclosure/dpa/uploads`, async (route) => {
    const res = await route.fetch();
    if (res.status() !== 201) return route.fulfill({ response: res });
    const j = (await res.json()) as { data: { upload_url: string } };
    const key = KEY.exec(decodeURIComponent(new URL(j.data.upload_url).pathname))?.[0];
    if (!key) throw new Error("上げ先の住所に置き場の鍵が無い");
    return route.fulfill({
      status: 201,
      headers: { "access-control-allow-origin": new URL(page.url()).origin, "content-type": "application/json" },
      body: JSON.stringify({ data: { ...j.data, upload_url: `${API}/api/v1/k2065-upload/${key}` } }),
    });
  });
  await page.route(`${API}/api/v1/k2065-upload/**`, async (route) => {
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "PUT",
    };
    if (route.request().method() !== "PUT") return route.fulfill({ status: 204, headers });
    expect(route.request().headers()["content-type"], "上げる種類は PDF").toBe("application/pdf");
    const pdf = file();
    await localDriver(storeRoot()).put(KEY.exec(route.request().url())![0], pdf.buffer, {
      size: pdf.buffer.length,
      contentType: pdf.mimeType,
      expiresAt: null,
    });
    return route.fulfill({ status: 200, headers, body: "" });
  });
}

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
/** 押して開いた PDF の中身（期限つきの住所を、画面と別に読む） */
export async function openedPdf(page: Page, press: Locator): Promise<Buffer> {
  const opened = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { k2065Opened: string[] }).k2065Opened);
  const before = (await opened()).length;
  await press.click();
  await expect.poll(async () => (await opened()).length, { message: "PDF を開く住所が 1 つ出る" }).toBe(before + 1);
  const res = await fetch((await opened())[before]!);
  expect(res.status, "期限つきの住所から PDF が読める").toBe(200);
  return Buffer.from(await res.arrayBuffer());
}
