// K-2068 の端から端の試験の道具（受け持ち e2e-2・概要と右の列 P-33）。PC の形と iPhone の形が同じ流れを通る。
//   数を合わせるためのチケット（予定時間・マイルストーン・分類つき）は本物の作る口で用意する。移る・作る・読むは全部画面で押す
import { expect, type Locator, type Page } from "@playwright/test";
import { uniq } from "./api";
import { expectArrived } from "./arrive";
import { button, menuOf, press, rootScope, type Hand } from "./e2e-2";
import { addField, docOf, jstDay, makeTicket, para, setDoing, submitCreate, ticketRow } from "./f4-flow";
import type { Newcomer } from "./newcomer";
import { asPerson } from "./prep";

// ---------------------------------------------------------------- 右の列の字から画面へ
const SIDE_FIRST = "はじめての案内";
const SIDE_MINE = "自分に関わるものの右の列";
/** チケットの画面の右の列（iPhone の形では本文の下）の字を押して、その画面に着く */
async function goFromSide(h: Hand, side: string, name: string, path: string): Promise<void> {
  const { page } = h;
  expect((await page.goto("/tickets"))?.status()).toBe(200);
  const link = page.getByRole("complementary", { name: side, exact: true }).getByRole("link", { name, exact: true });
  await press(h, link);
  await expectArrived(page, (u) => u.pathname === path, { message: `「${name}」で ${path} に着く` });
  await expect(page.locator('#k-main section.k-state:is([data-state="error"], [data-state="forbidden"])')).toHaveCount(
    0,
  );
}
/** スマホの自分に関わるものは 1 件 1 行だけで、右の列は出さない（K-478）。承認待ちと分身の部屋へは、下のタブとメニューから着く */
async function phoneWays(h: Hand): Promise<void> {
  const { page } = h;
  const tickets = async (): Promise<void> => {
    expect((await page.goto("/tickets"))?.status()).toBe(200);
    await expect(page.locator(".k-f7-overview-mrow")).toHaveCount(1);
    await expect(page.getByRole("complementary", { name: SIDE_MINE, exact: true, includeHidden: true })).toBeHidden();
  };
  await tickets();
  const tabs = page.getByRole("navigation", { name: "下のタブ", exact: true });
  await press(h, tabs.locator('a[href^="/approvals"]'));
  await expectArrived(page, (u) => u.pathname === "/approvals", { message: "下のタブで承認待ちに着く" });
  await tickets();
  await press(h, (await menuOf(h)).locator('a[href="/ai"]').first());
  await expectArrived(page, (u) => u.pathname === "/ai", { message: "メニューで分身の部屋に着く" });
}
export async function sideFlow(h: Hand, me: Newcomer): Promise<void> {
  await goFromSide(h, SIDE_FIRST, "メンバーを招く", "/members");
  await goFromSide(h, SIDE_FIRST, "ナレッジのページを書く", "/knowledge");
  await goFromSide(h, SIDE_FIRST, "チケットの形を自社に合わせる", "/workspace/ticket-settings");
  await makeTicket(h.page, me, `右の列を見る ${uniq()}`);
  if (h.phone) return phoneWays(h);
  await goFromSide(h, SIDE_MINE, "すべて", "/approvals");
  await goFromSide(h, SIDE_MINE, "分身の部屋へ", "/ai");
}

// ---------------------------------------------------------------- 概要の数と、カレンダーの日の小窓
type Body = Record<string, unknown>;
interface Plan {
  title: string;
  minutes: number;
  milestone?: string;
  /** 分類の項目の id → 選んだ物の id */
  fields: Record<string, string>;
}
/** 予定時間・マイルストーン・分類つきのチケット（期限は今日・担当は本人） */
async function planned(page: Page, me: Newcomer, scope: string, o: Plan): Promise<string> {
  const kinds = await asPerson(page, me.token, "GET", "/ticket_kinds");
  const kind = ((kinds.data as unknown as { id: string; name: string }[] | null) ?? []).find(
    (k) => k.name === "タスク",
  );
  if (!kind) throw new Error(`チケットの種類「タスク」が無い（口は ${kinds.status}）`);
  const r = await asPerson(page, me.token, "POST", "/tickets", {
    scope_id: scope,
    kind_id: kind.id,
    title: o.title,
    assignee_member_id: me.memberId,
    due_on: jstDay(0),
    estimate_minutes: o.minutes,
    ...(o.milestone ? { milestone_id: o.milestone } : {}),
    fields: o.fields,
    body: { doc: docOf(para("端から端の試験の準備")) },
  });
  if (r.status !== 201) throw new Error(`チケットを作る口が ${r.status}（${r.code ?? "code なし"}）`);
  const id = r.data?.["id"] ?? (r.data?.["ticket"] as Body | undefined)?.["id"];
  if (typeof id !== "string") throw new Error("作ったチケットの id が答えに無い");
  return id;
}
/** 分類ごとの行（名前と、完了 / 全部） */
const classRow = (page: Page, name: string): Locator =>
  page
    .getByRole("region", { name: /^分類ごと/ })
    .getByRole("listitem")
    .filter({ hasText: name });

export async function overviewFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const scope = await rootScope(me);
  const mark = uniq();
  const milestone = `秋の納品 ${mark}`;
  const m = await asPerson(page, me.token, "POST", "/ticket_milestones", { name: milestone, due_on: jstDay(10) });
  expect(m.status, "マイルストーンを作る口が受ける").toBe(201);
  const goal = String(m.data?.["id"]);
  const kind = await addField(me, "分類", "select", { options: ["請求", "開発"], position: 0 });
  const as = (name: string): Record<string, string> => ({
    [kind.id]: kind.options.find((o) => o.name === name)!.id,
  });
  // 1h の 1 件は完了、2h の 1 件は残り。もう 1 件はマイルストーンの外
  const done = await planned(page, me, scope, {
    title: `終えた請求 ${mark}`,
    minutes: 60,
    milestone: goal,
    fields: as("請求"),
  });
  const left = `残りの請求 ${mark}`;
  await planned(page, me, scope, { title: left, minutes: 120, milestone: goal, fields: as("請求") });
  await planned(page, me, scope, { title: `外の開発 ${mark}`, minutes: 30, fields: as("開発") });
  await setDoing(done);
  const ended = await asPerson(page, me.token, "POST", `/tickets/${done}/complete`, { conditions_confirmed: true });
  expect(ended.status, `完了の口が受ける（${ended.code ?? "code なし"}）`).toBe(201);

  expect((await page.goto(`/tickets?view=all&scope=${scope}`))?.status()).toBe(200);
  const views = page.getByRole("navigation", { name: "チケットの見え方" });
  await press(h, views.getByRole("link", { name: "概要", exact: true }));
  await expectArrived(page, (u) => u.searchParams.get("view") === "overview", { message: "概要へ移る" });
  const remaining = page.getByRole("region", { name: /^残りの量/ });
  const counts = async (): Promise<void> => {
    await expect(remaining).toContainText(`マイルストーン：${milestone}`);
    await expect(
      remaining.getByRole("img", { name: "残りの量の推移。いまの残り 2h・予定より 1h 早い", exact: true }),
    ).toBeVisible();
    await expect(classRow(page, "請求")).toContainText("1 / 2");
    await expect(classRow(page, "開発")).toContainText("0 / 1");
  };
  await counts();
  await page.reload();
  await counts();
  await press(h, classRow(page, "請求").getByRole("link"));
  await expectArrived(page, (u) => u.searchParams.get("view") === "all" && Boolean(u.searchParams.get("cf")), {
    message: "分類の名前で、その分類に絞った一覧へ移る",
  });
  await expect(page.locator("#k-main").getByRole("link", { name: left }).first()).toBeVisible();
  await expect(page.locator("#k-main").getByRole("link", { name: `外の開発 ${mark}` })).toHaveCount(0);

  await createFromDay(h, me, scope);
}

/** カレンダーの今日の小窓から、題名を入れて作る。作る面に題名と期限が入っている */
async function createFromDay(h: Hand, me: Newcomer, scope: string): Promise<void> {
  const { page } = h;
  const day = jstDay(0);
  const [mm, dd] = [Number(day.slice(5, 7)), Number(day.slice(8, 10))];
  const dow = "日月火水木金土"[new Date(`${day}T00:00:00Z`).getUTCDay()];
  const title = `小窓から作る ${uniq()}`;
  expect((await page.goto(`/tickets?view=calendar&scope=${scope}`))?.status()).toBe(200);
  await press(h, button(page, `${mm}月${dd}日（${dow}）を開く`));
  const d = page.getByRole("dialog", { name: `${mm}/${dd}（${dow}）`, exact: true });
  await d.getByRole("textbox", { name: "この日が期限のチケットを作る", exact: true }).fill(title);
  await press(h, button(d, "作る"));
  await expectArrived(page, (u) => u.searchParams.get("new") === "1" && u.searchParams.get("due") === day, {
    message: "題名と期限を持って、作る面へ移る",
  });
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue(title);
  await expect(
    page
      .locator(".k-datefield")
      .filter({ has: page.locator("#due_on-label") })
      .locator(".k-datefield-trigger"),
    "期限に、押した日が入っている",
  ).toContainText(String(dd));
  await expect(page.getByRole("combobox", { name: "種別", exact: true })).toContainText("タスク");
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option").filter({ hasText: me.name }).click();
  const id = await submitCreate(page, title);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  expect((await ticketRow(id)).due_on, "期限は押した日").toBe(day);
}
