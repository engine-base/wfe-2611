// 端から端の試験（K-2068）の担当 e2e-3 の道具：請求書払い・退会・会社の AI・使った量・招待・ナレッジのファイルの試験で使う手つき。
//   同じ流れを PC と iPhone の 2 つの形で押すので、押し方（クリック・指）だけを受け取って流れは 1 つにする。
//   口の答えは作らない（page.route で答えを替える物は無い）。固定の待ちは使わない
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { admin, hideRealBridge, loginAs, PW } from "./api";
import { expectArrived } from "./arrive";
import { expectDisabled } from "./hydrated";
import type { Mailbox } from "./mailbox";
import { newcomer, ownIp, type Newcomer } from "./newcomer";
import { asPerson } from "./prep";

export const NET = 73;

/** 押し方：PC はクリック・iPhone は指 */
export type Press = (target: Locator) => Promise<void>;
export const byMouse: Press = (t) => t.click();
export const byTouch: Press = (t) => t.tap();

export const button = (root: Page | Locator, name: string): Locator => root.getByRole("button", { name, exact: true });
export const dialog = (page: Page, name: string): Locator => page.getByRole("dialog", { name, exact: true });
export const h1 = (page: Page, name: string): Locator =>
  page.getByRole("heading", { level: 1, name, exact: true }).first();
export const h2 = (page: Page, name: string): Locator => page.getByRole("heading", { level: 2, name, exact: true });
/** 右下に出る知らせ（読み上げ用の写しが在っても 1 つ目を見る） */
export const toast = (page: Page, text: string): Locator => page.getByText(text).first();
/** ワークスペースの管理の中のメニュー */
export const adminMenu = (page: Page): Locator => page.locator('aside[aria-label="ワークスペースの管理の中"]');

/** 本人確認の小窓にパスワードを入れて通る */
export async function stepUp(page: Page, press: Press = byMouse): Promise<void> {
  const d = dialog(page, "本人か確かめます");
  await expect(d).toBeVisible();
  await d.getByLabel("パスワード", { exact: true }).fill(PW);
  await press(button(d, "確かめる"));
  await expect(d).toHaveCount(0);
}

/** 入り直す（今の画面がログインの画面）。next の付いた道なら、入った後に元の画面へ戻る */
export async function login(page: Page, me: Newcomer, press: Press = byMouse): Promise<void> {
  await expect(h1(page, "ログイン")).toBeVisible();
  await page.getByLabel("メールアドレス", { exact: true }).fill(me.email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await press(button(page, "次へ"));
}

/** 別の端末の画面を 1 つ開く。token を渡すと、その人がログインした形で始まる（ログインの印は端末に結ばれるので、token は PC の Chromium だけ）。
 *  閉じるのは呼んだ側。prepare は iPhone の形の試験が、http の台で開くための支度を渡す所 */
export async function otherPc(
  browser: Browser,
  token?: string,
  prepare?: (ctx: BrowserContext) => Promise<void>,
): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (prepare) await prepare(ctx);
  await ownIp(ctx, NET);
  const page = await ctx.newPage();
  await hideRealBridge(page);
  if (token) await loginAs(page, token);
  return page;
}

export const tenantOf = async (memberId: string): Promise<string> =>
  (await admin<{ t: string }>("select tenant_id as t from members where id = $1", [memberId]))[0]!.t;

// ---------------------------------------------------------------- 請求書払い（P-26）
/** プランと支払い → 請求書 → 支払い方法を変える → 請求書払いで確定 → 読み直して残る。カードは準備中で選べない */
export async function payByInvoice(page: Page, me: Newcomer, press: Press): Promise<void> {
  const out: string[] = [];
  page.on("request", (r) => {
    if (/stripe/i.test(new URL(r.url()).hostname)) out.push(r.url());
  });
  await page.goto("/settings/company");
  await press(page.getByRole("link", { name: "請求書", exact: true }).first());
  await expectArrived(page, /\/billing$/, { message: "プランと支払いの行から請求書の画面へ移る" });
  await expect(h1(page, "請求書")).toBeVisible();
  await press(page.getByRole("link", { name: "支払い方法を変える", exact: true }));
  await expectArrived(page, /\/billing-setup$/, { message: "支払い方法を登録する画面へ移る" });
  await expect(h1(page, "支払い方法を登録する")).toBeVisible();

  // 決済の鍵が無い台：カードは準備中で選べず、請求書払いが選ばれている
  await expectDisabled(page.getByRole("radio", { name: /^カード/ }), "カードは選べない");
  await expect(page.getByText("カードでの支払いは準備中です。", { exact: false })).toBeVisible();
  await press(page.getByRole("radio", { name: /^請求書払い/ }));
  await expect(page.getByRole("radio", { name: /^請求書払い/ })).toBeChecked();
  // プランは今のまま（無料）。プランを変える試験ではない
  await press(page.getByRole("radio", { name: /^無料/ }));
  await expect(page.getByRole("radio", { name: /^無料/ })).toBeChecked();
  await press(button(page, "請求書の宛先へ進む"));

  await expect(h1(page, "請求書の宛先を確かめる")).toBeVisible();
  const attn = "経理の担当 青木";
  await page.locator('input[name="invoice-company"]').fill(me.company);
  await page.locator('input[name="invoice-attn"]').fill(attn);
  await page.locator('input[name="invoice-email"]').fill(me.email);
  await press(button(page, "確認へ進む"));
  await expect(h1(page, "内容を確かめる")).toBeVisible();
  await press(button(page, "確定する"));
  await expect(h1(page, "請求書払いにしました")).toBeVisible();

  await press(page.getByRole("link", { name: "請求書の画面へ戻る", exact: true }));
  await expectArrived(page, /\/billing$/, { message: "請求書の画面へ戻る" });
  const terms = page.locator(".k-ub-terms");
  const kept = async (when: string): Promise<void> => {
    await expect(terms, `${when}：払い方`).toContainText("請求書払い（振込）");
    await expect(terms, `${when}：宛名`).toContainText(attn);
    await expect(terms, `${when}：メール`).toContainText(me.email);
  };
  await kept("確定の後");
  await page.reload();
  await kept("読み直した後");
  expect(out, "決済会社へは 1 回も送らない").toEqual([]);
}

// ---------------------------------------------------------------- 招待・ワークスペース・お気に入り（P-29）
/** 左のメニュー（iPhone の形は、下のタブの「メニュー」で開く引き出し）。閉じていれば開いてから返す */
export type OpenMenu = (page: Page) => Promise<Locator>;
export const menuOnPc: OpenMenu = async (page) => page.locator('nav.k-nav[aria-label="メニュー"]');
export const menuOnPhone: OpenMenu = async (page) => {
  const sheet = page.locator("#k-sheet");
  const tab = page.getByRole("navigation", { name: "下のタブ", exact: true });
  await expect(async () => {
    if (!(await sheet.isVisible())) await button(tab, "メニュー").tap({ timeout: 2_000 });
    await expect(sheet).toBeVisible({ timeout: 2_000 });
  }).toPass();
  return sheet;
};

export interface Shape {
  press: Press;
  menu: OpenMenu;
  /** 外枠に出ている、いまのワークスペースの名前 */
  company: (page: Page) => Locator;
}
export const ON_PC: Shape = {
  press: byMouse,
  menu: menuOnPc,
  company: (page) => page.locator("nav.k-nav .k-ws-name-t"),
};
export const ON_PHONE: Shape = {
  press: byTouch,
  menu: menuOnPhone,
  company: (page) => page.locator(".k-bar-ws-name"),
};

const SWITCH = "ワークスペースを切り替える";
/** 切り替えの箱を開く */
async function openSwitch(page: Page, press: Press): Promise<Locator> {
  await press(button(page, SWITCH).first());
  const box = page.getByRole("menu", { name: SWITCH, exact: true });
  await expect(box).toBeVisible();
  return box;
}

/** 別の会社の管理者が、この人のメールを本物の口で招く（メールの送り先は試験の受け箱） */
export async function inviteFrom(hostPage: Page, box: Mailbox, to: Newcomer): Promise<Newcomer> {
  const host = await newcomer(hostPage, box, "招く側");
  const [m] = await admin<{ s: string }>("select scope_id as s from members where id = $1", [host.memberId]);
  const r = await asPerson(hostPage, host.token, "POST", "/invitations", {
    emails: [to.email],
    role_key: "member",
    scope_id: m!.s,
  });
  if (r.status !== 201) throw new Error(`招待を出す口が ${r.status}（${r.code ?? "code なし"}）`);
  return host;
}

/** 届いた招待で参加する → 新しいワークスペースを作る → グループをお気に入りに入れて外す。どれも読み直して残る */
export async function joinMakeFavorite(page: Page, me: Newcomer, host: Newcomer, name: string, on: Shape) {
  const { press } = on;
  await page.goto("/tickets");
  await expect(on.company(page)).toHaveText(me.company);
  await press((await openSwitch(page, press)).getByRole("menuitem", { name: /^届いた招待 1/ }));
  const invites = dialog(page, "届いた招待");
  await press(button(invites.getByRole("listitem").filter({ hasText: host.company }), "参加する"));
  await expect(on.company(page), "参加するとその会社に切り替わる").toHaveText(host.company);
  await expect(h1(page, "チケット")).toBeVisible();
  await page.reload();
  await expect(on.company(page), "読み直しても参加した会社のまま").toHaveText(host.company);

  await press((await openSwitch(page, press)).getByRole("menuitem", { name: "＋ 新しいワークスペースを作る" }));
  const make = dialog(page, "新しいワークスペースを作る");
  await make.locator('input[name="workspace_name"]').fill(name);
  await press(button(make, "作る"));
  await expect(on.company(page), "作ると切り替わる").toHaveText(name);
  await expect(h1(page, "チケット")).toBeVisible();
  await page.reload();
  await expect(on.company(page), "読み直しても新しいワークスペースのまま").toHaveText(name);
  const all = await openSwitch(page, press);
  await expect(all.locator("[data-now]")).toContainText(name);
  for (const had of [me.company, host.company])
    await expect(all.getByRole("menuitem").filter({ hasText: had }), "前の会社も一覧に残る").toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(all).toBeHidden();

  // お気に入り：後から作ったグループを入れると、いちばん上へ動いて印が付く
  const token = await page.evaluate(() => window.localStorage.getItem("kaname.token"));
  const group = "経理部";
  const r = await asPerson(page, token ?? "", "POST", "/scopes", { name: group, ticket_prefix: "KEI" });
  if (r.status !== 201) throw new Error(`グループを作る口が ${r.status}（${r.code ?? "code なし"}）`);
  await page.reload();
  const rows = async (): Promise<Locator> => (await on.menu(page)).locator(".k-nav-grow");
  const mark = (row: Locator): Locator => row.getByRole("img", { name: "お気に入り", exact: true });
  const pick = async (item: string): Promise<void> => {
    const row = (await rows()).filter({ hasText: group });
    await expect(row).toHaveCount(1);
    if (press === byMouse) await row.hover();
    const more = button(row, `${group}のメニュー`);
    await expect(more, "「…」が見えている（透明のままにしない）").toHaveCSS("opacity", "1");
    await press(more);
    await press(page.getByRole("menuitem", { name: item, exact: true }));
  };
  const first = async (when: string): Promise<void> => {
    const top = (await rows()).first();
    await expect(top, `${when}：いちばん上`).toContainText(group);
    await expect(mark(top), `${when}：印`).toBeVisible();
  };
  await expect((await rows()).first(), "入れる前は先に在ったグループが上").not.toContainText(group);
  await pick("お気に入りに入れる");
  await first("入れた後");
  await page.reload();
  await first("読み直した後");
  await pick("お気に入りから外す");
  await expect(mark(await rows())).toHaveCount(0);
  await page.reload();
  await expect((await rows()).filter({ hasText: group })).toHaveCount(1);
  await expect(mark(await rows()), "外した事も残る").toHaveCount(0);
}
