// K-2068 の端から端の試験の道具（受け持ち e2e-2・台帳 P-14）。PC の形と iPhone の形が同じ流れを通る。
//   台帳も 1 件も、全部画面から作る（作り物の口は使わない）。取り込みの読みだけは、JSON を返す偽の CLI（e2e-2-claude.mjs）が答える
import { expect, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "./arrive";
import { button, choose, dialog, menuOf, openTalkAt, press, toast, type Hand } from "./e2e-2";
import type { Newcomer } from "./newcomer";

const LEDGER = "案件";
interface Stage {
  name: string;
  color: string;
  done?: boolean;
}
const FIRST: Stage = { name: "見込み", color: "青緑" };
const LAST: Stage = { name: "受注", color: "青", done: true };
const box = (at: Locator, name: string): Locator => at.getByRole("textbox", { name, exact: true });
const stageRows = (page: Page): Locator =>
  page.getByRole("list", { name: "段階の並び", exact: true }).getByRole("listitem");
/** カンバンの列（「見込み 1 件」） */
const lane = (page: Page, name: string): Locator =>
  page.getByRole("group", { name: `${LEDGER}のカンバン`, exact: true }).getByRole("region", { name, exact: true });

async function addStage(h: Hand, s: Stage): Promise<void> {
  await press(h, button(h.page, "段階を足す"));
  const d = dialog(h.page, "段階を足す");
  await box(d, "名前").fill(s.name);
  await d.getByRole("radio", { name: s.color, exact: true }).check();
  if (s.done) await d.getByRole("checkbox").check();
  await press(h, button(d, "足す"));
  await expect(d).toHaveCount(0);
}
async function save(h: Hand): Promise<void> {
  await press(h, button(h.page, "保存する"));
  await expect(toast(h.page, "台帳の形を保存しました")).toBeVisible();
}
/** 台帳の形の画面で、会社の全部で使う台帳「案件」を足す（段階も項目もまだ無い） */
async function addLedger(h: Hand): Promise<void> {
  const { page } = h;
  expect((await page.goto("/settings/ledgers"))?.status()).toBe(200);
  await press(h, button(page, "台帳を足す"));
  const d = dialog(page, "台帳を足す");
  await box(d, "名前").fill(LEDGER);
  await press(h, button(d, "足す"));
  await expect(toast(page, `台帳「${LEDGER}」を足しました`)).toBeVisible();
  await expect(page.getByRole("heading", { name: `会社の全部の台帳「${LEDGER}」の段階`, exact: true })).toBeVisible();
}

/** 台帳の形を決める → 左のメニューから開いて 1 件を足す → 直す → 段階を動かす。どれも読み直して残る */
export async function ledgerFlow(h: Hand): Promise<void> {
  const { page } = h;
  await addLedger(h);
  await addStage(h, FIRST);
  await addStage(h, LAST);
  await press(h, button(page, "追加項目を足す"));
  const kind = dialog(page, "追加項目を足す");
  await box(kind, "名前").fill("区分");
  await choose(page, kind, "種類", "選択");
  await box(kind, "選ぶ物 1").fill("新規");
  await press(h, button(kind, "選ぶ物を足す"));
  await box(kind, "選ぶ物 2").fill("継続");
  await press(h, button(kind, "足す"));
  await expect(kind).toHaveCount(0);
  await press(h, button(page, "追加項目を足す"));
  const money = dialog(page, "追加項目を足す");
  await box(money, "名前").fill("見積額");
  await choose(page, money, "種類", "金額（円）");
  await press(h, button(money, "足す"));
  await expect(money).toHaveCount(0);
  await save(h);
  await page.reload();
  await expect(stageRows(page), "読み直しても段階が残る").toHaveCount(2);
  await expect(stageRows(page).nth(0)).toContainText(FIRST.name);
  await expect(stageRows(page).nth(1)).toContainText(LAST.name);
  await expect(stageRows(page).nth(1)).toContainText("終わりの段階");
  const fields = page.getByRole("table", { name: "項目の一覧", exact: true });
  await expect(fields).toContainText("選択（新規／継続）");
  await expect(fields).toContainText("見積額");

  // 台帳でない画面から、左のメニューの「台帳」を開いて行く
  expect((await page.goto("/approvals"))?.status()).toBe(200);
  const menu = await menuOf(h);
  const group = button(menu, "台帳");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await press(h, group);
  await expect(group).toHaveAttribute("aria-expanded", "true");
  const inside = menu.getByRole("list", { name: "台帳の中", exact: true });
  await press(h, inside.getByRole("link", { name: LEDGER, exact: true }));
  await expectArrived(page, (u) => u.pathname === "/records" && Boolean(u.searchParams.get("ledger")), {
    message: "左のメニューの台帳の名前で一覧へ行く",
  });

  await expect(page.getByRole("heading", { name: `まだ${LEDGER}がありません`, exact: true })).toBeVisible();
  await press(h, button(page, `${LEDGER}を足す`));
  const add = dialog(page, `${LEDGER}を足す`);
  const [before, after] = ["あおば商店の予約の画面", "あおば商店の予約と会計の画面"];
  await expect(add.getByRole("combobox", { name: "段階", exact: true })).toContainText(FIRST.name);
  await box(add, "名前").fill(before);
  await choose(page, add, "区分", "新規");
  await box(add, "見積額（円）").fill("300000");
  await box(add, "本文").fill("電話の予約を減らしたい");
  await press(h, button(add, "足す"));
  await expect(toast(page, `${LEDGER}を足しました`)).toBeVisible();
  await press(h, lane(page, `${FIRST.name} 1 件`).getByRole("link", { name: before, exact: true }));
  await expectArrived(page, /\/records\/[0-9a-f-]{36}$/, { message: "題を押すと 1 件の画面へ移る" });

  const h1 = (title: string): Locator => page.getByRole("heading", { level: 1, name: title, exact: true });
  const facts = page.locator("dl.k-v2d-facts");
  await expect(h1(before)).toBeVisible();
  for (const text of [FIRST.name, "新規", "300,000 円"]) await expect(facts).toContainText(text);
  await press(h, button(page, "直接編集"));
  const edit = dialog(page, "直接編集");
  await box(edit, "名前").fill(after);
  await box(edit, "見積額（円）").fill("450000");
  await press(h, button(edit, "保存する"));
  await expect(toast(page, "中身を直しました")).toBeVisible();
  await expect(h1(after)).toBeVisible();
  await press(h, button(page, `次の段階へ（${LAST.name}）`));
  await press(h, button(dialog(page, "次の段階へ"), `${LAST.name}にする`));
  await expect(toast(page, `段階を「${LAST.name}」にしました`)).toBeVisible();
  await page.reload();
  await expect(h1(after), "読み直しても直した名前が残る").toBeVisible();
  for (const text of [LAST.name, "新規", "450,000 円"]) await expect(facts).toContainText(text);
  expect((await page.goto("/records"))?.status()).toBe(200);
  await expect(lane(page, `${LAST.name} 1 件`).getByRole("link", { name: after, exact: true })).toBeVisible();
  await expect(lane(page, `${FIRST.name} 0 件`)).toBeVisible();
}

/** 顧客リスト（CSV）を自分のAI に読ませ、下書きを確かめて台帳に入れる。PC はつないである事 */
export async function importFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  await addLedger(h);
  await addStage(h, FIRST);
  await save(h);
  // つないだ PC が画面に出る（＝仕事を頼める）まで待つ
  await openTalkAt(h, me, "/ai/talk?new=1", "main");
  expect((await page.goto("/records"))?.status()).toBe(200);
  await press(h, button(page, "リストを取り込む"));
  const d = dialog(page, "リストを取り込む");
  const csv = "会社名,担当\nみなと食品,山田\nあおば商店,田中\nみなと食品,鈴木\n";
  await d
    .locator('input[aria-label="顧客リストのファイル"]')
    .setInputFiles({ name: "kokyaku.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(d).toContainText("kokyaku.csv");
  await press(h, button(d, "次へ"));
  await expect(d).toContainText("いま見ている台帳が最初から選ばれています");
  await press(h, button(d, `${me.name}のAIに読ませる`));
  const rows = d.getByRole("list", { name: "台帳の下書き", exact: true }).getByRole("listitem");
  await expect(rows, "同じ会社の行をまとめた 2 件").toHaveCount(2, { timeout: 60_000 });
  await expect(d).toContainText("同じ会社の行をまとめました");
  await expect(d.getByRole("list", { name: "まとめる行", exact: true })).toContainText("みなと食品");
  await press(h, button(d, "台帳に入れる"));
  await expect(toast(page, `台帳「${LEDGER}」に 2 件入れました`)).toBeVisible();
  for (const again of [false, true]) {
    if (again) await page.reload();
    for (const name of ["みなと食品", "あおば商店"])
      await expect(
        lane(page, `${FIRST.name} 2 件`).getByRole("link", { name, exact: true }),
        again ? "読み直しても残る" : "台帳に並ぶ",
      ).toBeVisible();
  }
}
