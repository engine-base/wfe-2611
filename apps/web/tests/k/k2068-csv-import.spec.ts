// K-2068（並び P-35）：チケットの一覧の「CSV で取り込む」（PC の Chromium。スマホの幅には入口を出さない決め）。
//   流れと確かめの中身は _lib/e2e-5-csv.ts。行は 11_tickets/K-2068.md
import { expect, test } from "@playwright/test";
import { BASE, prepare } from "../_lib/e2e-5";
import { backlogFlow, csvFlow } from "../_lib/e2e-5-csv";
import { Mailbox } from "../_lib/mailbox";
import { newcomer } from "../_lib/newcomer";
import { watchPage, type Watch } from "../_lib/screen-watch";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 180000 });
const box = new Mailbox();
let watch: Watch;
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.beforeEach(async ({ page, baseURL }) => {
  await prepare(page, false, baseURL ?? BASE);
  watch = watchPage(page);
});
test.afterEach(() => {
  if (test.info().status === "passed") expect(watch.take(), "ブラウザの誤りと 5xx が 0").toEqual([]);
});

test("K2068-UI-511 Excel の文字コードの CSV を選び、列を合わせ、入らない行と訳を確かめて取り込むと、入る行だけが一覧に出て読み直しても残る。確定を押し直しても増えず、担当者への知らせは 1 行", async ({
  page,
  browser,
  baseURL,
}) => {
  const me = await newcomer(page, box, "取り込み");
  await csvFlow({ page, phone: false }, me, browser, baseURL ?? BASE);
});

test("K2068-UI-512 Backlog の書き出しは列が自動で合い、親子がつながって入る。会社の行の数の上限を超えた物と、必ず入れる追加項目の在る種別の行は訳つきで入らない", async ({
  page,
}) => {
  const me = await newcomer(page, box, "引っ越し");
  await backlogFlow({ page, phone: false }, me);
});
