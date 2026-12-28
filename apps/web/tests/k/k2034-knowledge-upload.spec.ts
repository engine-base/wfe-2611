// K-2034「ナレッジの「足す」からファイルをアップロードする」の画面の試験（実 Chrome・実装より先に積む）。行 ID は 11_tickets/K-2034.md の表と 1 対 1。
//   正の絵：/dev/mock/v2/v2-knowledge-upload。ログイン・外枠は本物。ナレッジの口・上げる口・上げ先だけを網の手前で差し替える。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import {
  EMPTY_DOC,
  H2,
  P_INVOICE,
  doc,
  mockKnowledge,
  pageInvoice,
  uid,
  type KMock,
  type PageAnswer,
} from "./knowledge-mock";

const TREE = 'aside[aria-label="ナレッジの木"]';
const PAGE = uid(0xb001);
const RULES = { max_bytes: 1000, max_files: 2, blocked_extensions: ["exe"], ai_live: true };
type Upload = { file_name: string; status: string };
type Uploaded = PageAnswer & { upload?: Upload };

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

interface Sent {
  mk: KMock;
  starts: Record<string, unknown>[];
  puts: number;
  /** 上げた物を、この答えのページにする */
  set: (status: string, over?: Partial<PageAnswer>) => void;
}
async function mock(page: Page, o: { live?: boolean; start?: { status: number; code: string } } = {}): Promise<Sent> {
  const mk = await mockKnowledge(page);
  const s: Sent = {
    mk,
    starts: [],
    puts: 0,
    set: (status, over = {}) => {
      const p: Uploaded = {
        ...pageInvoice({
          id: PAGE,
          title: "手順",
          desc: "",
          state: "draft",
          must: false,
          acts: [],
          body: null,
          draft: { doc: EMPTY_DOC, saved_at: new Date().toISOString() },
          ...over,
        }),
        upload: { file_name: "手順.txt", status },
      };
      mk.pages.set(PAGE, p);
    },
  };
  await page.route(/\/api\/v1\/knowledge_uploads(\/rules)?$/, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { data: { ...RULES, ai_live: o.live !== false } } });
    s.starts.push(r.request().postDataJSON() as Record<string, unknown>);
    if (o.start) return r.fulfill({ status: o.start.status, json: { error: "x", code: o.start.code } });
    const at = new URL(r.request().url()).origin;
    return r.fulfill({
      status: 201,
      json: {
        data: {
          id: uid(0xb100),
          upload_url: `${at}/api/uploads/local?k=1`,
          done_url: `${at}/api/uploads/knowledge/t/done`,
          expires_at: new Date(Date.now() + 600_000).toISOString(),
        },
      },
    });
  });
  await page.route(/\/api\/uploads\//, (r) => {
    if (r.request().method() === "PUT") {
      s.puts += 1;
      return r.fulfill({ status: 200, body: "" });
    }
    if (r.request().method() !== "POST") return r.fallback();
    s.set(o.live === false ? "queued" : "reading");
    return r.fulfill({ json: { data: { id: PAGE, size: 5 } } });
  });
  return s;
}
const dlg = (page: Page) => page.getByRole("dialog", { name: "ファイルをアップロードする" });
async function openUpload(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${P_INVOICE}`);
  if (width <= 1023) await page.getByRole("button", { name: "木を開く", exact: true }).click();
  await page.locator(TREE).getByRole("button", { name: "自分の棚にページかフォルダを足す", exact: true }).click();
  await page.getByRole("button", { name: "ファイルをアップロードする", exact: true }).click();
  await expect(dlg(page)).toBeVisible();
}
const pick = (page: Page, ...names: string[]) =>
  dlg(page)
    .locator('input[type="file"]')
    .setInputFiles(names.map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("hello") })));
const submit = (page: Page) => dlg(page).getByRole("button", { name: "アップロードする", exact: true });
const card = (page: Page) => page.locator('article[aria-label="ページを書いている"]');
const finish = (page: Page) => card(page).getByRole("button", { name: "書き終える", exact: true });

test("K2034-UI-001 小窓の入口 → 選ぶ・外す → 押すと閉じ、下書きが開いて「読んでいます」。欄は読むだけ・書き終えるは押せない。読み終わると案が入って押せる", async ({
  page,
}) => {
  const s = await mock(page);
  await openUpload(page);
  await expect(dlg(page)).toContainText("自分の棚");
  await expectDisabled(submit(page));
  await pick(page, "手順.txt", "余り.txt");
  await dlg(page).getByRole("button", { name: "「余り.txt」を外す", exact: true }).click();
  await submit(page).click();
  await expectArrived(page, new RegExp(`/knowledge/${PAGE}$`));
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => s.starts).toEqual([{ shelf: "me", name: "手順.txt", content_type: "text/plain", size: 5 }]);
  await expect.poll(() => s.puts).toBe(1);
  await expect(card(page).getByRole("heading", { level: 1 })).toHaveText("「手順.txt」をアップロードして作った下書き");
  await expect(card(page)).toContainText("が読んでいます");
  await expectDisabled(finish(page));
  await expect(card(page).locator('input[name="kn_title"]')).toHaveAttribute("readonly", "");
  s.set("ready", {
    title: "請求書の送り方",
    desc: "送る前に",
    draft: { doc: doc(H2("目的")), saved_at: new Date().toISOString() },
  });
  await expect(card(page)).toContainText("が読んで作った案です", { timeout: 15_000 });
  await expect(card(page).locator('input[name="kn_title"]')).toHaveValue("請求書の送り方");
  await expect(card(page).locator('input[name="kn_title"]')).toBeEditable();
  await expect(finish(page)).toBeEnabled();
});

test("K2034-UI-002 AI が止まっている：小窓に「AI は止まっています」・下書きは待たずに書ける", async ({ page }) => {
  await mock(page, { live: false });
  await openUpload(page);
  await expect(dlg(page)).toContainText("AI は止まっています");
  await pick(page, "手順.txt");
  await submit(page).click();
  await expect(card(page)).toContainText("AI は止まっています");
  await expect(card(page).locator('input[name="kn_title"]')).toBeEditable();
  await expect(finish(page)).toBeEnabled();
});

test("K2034-UI-003 読めない：赤い知らせと「アップロードし直す」で空の小窓。形式が合わない：台帳の「リストを取り込む」へのリンク", async ({
  page,
}) => {
  const s = await mock(page);
  s.set("failed");
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`/knowledge/${PAGE}`);
  await expect(card(page)).toContainText("このファイルは読めませんでした");
  await card(page).getByRole("button", { name: "アップロードし直す", exact: true }).click();
  await expect(dlg(page)).toBeVisible();
  await expectDisabled(submit(page));
  s.set("mismatch");
  await page.reload();
  await expect(card(page)).toContainText("形式が合いません（顧客リスト）");
  await expect(card(page).getByRole("link", { name: /リストを取り込む/ })).toHaveAttribute("href", "/records");
});

test("K2034-UI-004 選べない物は選んだ時に訳を出す。口が断ったら小窓は開いたまま訳を出し、選んだ物は残る", async ({
  page,
}) => {
  const s = await mock(page, { start: { status: 409, code: "E-KNW-133" } });
  await openUpload(page);
  await pick(page, "道具.exe");
  await expect(dlg(page)).toContainText("道具.exe");
  await expectDisabled(submit(page));
  await pick(page, "手順.txt");
  await submit(page).click();
  await expect.poll(() => s.starts.length).toBe(1);
  await expect(dlg(page)).toContainText("同時にアップロードできる数");
  await expect(dlg(page).getByRole("button", { name: "「手順.txt」を外す", exact: true })).toBeVisible();
  expect(s.puts).toBe(0);
  await expectArrived(page, new RegExp(`/knowledge/${P_INVOICE}$`));
});

test("K2034-UI-005 幅 375：小窓も下書きも横にはみ出さない", async ({ page }) => {
  await mock(page);
  await openUpload(page, 375);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await over()).toBeLessThanOrEqual(0);
  await pick(page, "手順.txt");
  await submit(page).click();
  await expect(card(page)).toContainText("が読んでいます");
  expect(await over()).toBeLessThanOrEqual(0);
});
