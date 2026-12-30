// K-2068 の端から端の試験（並び P-35）：一覧の「CSV で取り込む」で、CSV の行を本物のチケットにする流れ（PC の形だけ。スマホの幅には入口を出さない決め）
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "./hydrated";
import { admin, uniq } from "./api";
import { md, propRow, sameGroupMate, scopeIdOf, type Hand } from "./e2e-1";
import { colleague } from "./e2e-5";
import { tenantOf } from "./e2e-4";
import { addField, answered, jstDay, makeTicket, openTicket, readBody, ticketRow } from "./f4-flow";
import { noticeRow, notesOf, openBell } from "./f7-flow";
import { kPick } from "./kselect";
import type { Newcomer } from "./newcomer";
import { asPerson } from "./prep";

const NAME = "CSV で取り込む";
const dlg = (page: Page): Locator => page.getByRole("dialog", { name: NAME, exact: true });
const btn = (page: Page, name: string): Locator => dlg(page).getByRole("button", { name, exact: true });
const pick = (page: Page, name: string): Locator => dlg(page).getByRole("combobox", { name: new RegExp(`^${name}`) });
const listOf = (page: Page, name: string): Locator =>
  dlg(page).getByRole("list", { name, exact: true }).getByRole("listitem");
const rowOf = (page: Page, title: string): Locator =>
  page.locator("tbody tr[data-ticket]").filter({ has: page.getByText(title, { exact: true }) });

// ---------------------------------------------------------------- Excel の文字コード（Shift_JIS）の CSV
/** 2 バイトの字 → バイト。ブラウザと同じ読み方（TextDecoder）を逆に引く */
function sjisTable(): ReadonlyMap<string, readonly [number, number]> {
  const read = new TextDecoder("shift_jis");
  const table = new Map<string, readonly [number, number]>();
  for (let hi = 0x81; hi <= 0xfc; hi++) {
    if (hi > 0x9f && hi < 0xe0) continue;
    for (let lo = 0x40; lo <= 0xfc; lo++) {
      if (lo === 0x7f) continue;
      const ch = read.decode(Uint8Array.of(hi, lo));
      if ([...ch].length === 1 && ch !== "�" && !table.has(ch)) table.set(ch, [hi, lo]);
    }
  }
  return table;
}
export function sjis(text: string): Buffer {
  const table = sjisTable();
  return Buffer.from(
    [...text].flatMap((ch): readonly number[] => {
      if (ch.charCodeAt(0) < 0x80) return [ch.charCodeAt(0)];
      const bytes = table.get(ch);
      if (!bytes) throw new Error(`Shift_JIS に無い字：${ch}`);
      return bytes;
    }),
  );
}
const csvOf = (rows: readonly (readonly string[])[]): Buffer => sjis(rows.map((r) => r.join(",")).join("\r\n"));

const countTickets = async (tenant: string): Promise<number> =>
  (await admin<{ n: number }>("select count(*)::int as n from tickets where tenant_id = $1", [tenant]))[0]!.n;

/** 自分のグループの一覧から小窓を開き、CSV を選んで「列を合わせる」の段まで */
async function toMap(page: Page, scope: string, name: string, rows: readonly (readonly string[])[]): Promise<void> {
  expect((await page.goto(`/tickets?scope=${scope}`))?.status()).toBe(200);
  await page.getByRole("button", { name: NAME, exact: true }).click();
  await dlg(page)
    .getByLabel("取り込む CSV のファイル")
    .setInputFiles({ name, mimeType: "text/csv", buffer: csvOf(rows) });
  await expect(dlg(page).getByText(`${name}（${rows.length - 1} 行）`, { exact: true })).toBeVisible();
  await btn(page, "次へ").click();
}
const CHECK_RE = /^\/api\/v1\/ticket_imports$/;
const COMMIT_RE = /^\/api\/v1\/ticket_imports\/[^/]+\/commit$/;
/** 「中身を確かめる」を押す。下見の id を返す */
async function check(page: Page): Promise<string> {
  const made = answered(page, "POST", CHECK_RE);
  await btn(page, "中身を確かめる").click();
  const r = await made;
  expect(r.status(), "下見の口が受ける").toBe(201);
  return ((await r.json()) as { data: { id: string } }).data.id;
}
async function commit(page: Page, n: number): Promise<void> {
  const done = answered(page, "POST", COMMIT_RE);
  await btn(page, `${n} 件を取り込む`).click();
  expect((await done).status(), "取り込む口が受ける").toBe(200);
}
/** 結果の「入ったチケット」のリンクから、題名 → チケットの id */
async function madeId(page: Page, title: string): Promise<string> {
  const link = listOf(page, "入ったチケット").getByRole("link").filter({ hasText: title });
  return ((await link.getAttribute("href")) ?? "").split("/").pop()!;
}
async function closeDialog(page: Page): Promise<void> {
  await dlg(page).locator(".k-dialog-actions").getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(dlg(page)).toHaveCount(0);
}

// ---------------------------------------------------------------- 選ぶ → 合わせる → 確かめる → 取り込む
export async function csvFlow(h: Hand, me: Newcomer, browser: Browser, base: string): Promise<void> {
  const { page } = h;
  const tenant = await tenantOf(me.memberId);
  const scope = await scopeIdOf(me.memberId);
  const mate = await sameGroupMate(me, "担当 花子");
  const tag = uniq();
  const t = (what: string): string => `${what} ${tag}`;
  const day = jstDay(10);
  await makeTicket(page, me, t("前から在る物")); // 0 件の会社の一覧には道具の帯が無い
  const before = await countTickets(tenant);

  await toMap(page, scope, "依頼の一覧.csv", [
    ["題名", "種別", "担当者", "期限", "状態", "メモ"],
    [t("見積の送付"), "タスク", me.name, day, "", "先方へ送る表を作る"],
    [t("請求の確認"), "", "担当 花子", day, "", "税込で出す"],
    [t("調べ物"), "タスク", "山田 太郎", day, "", ""],
    ["", "タスク", me.name, day, "", ""],
    [t("済んだ物"), "タスク", me.name, day, "完了", ""],
    [t("過ぎた物"), "タスク", me.name, "2020-01-05", "", ""],
    [t("納品の準備"), "タスク", "担当 花子", day, "", ""],
  ]);
  // 列：名前の合う物は自動で合い、合わない「メモ」は自分で本文に当てる
  await expect(pick(page, "題名の列")).toContainText("題名");
  await expect(pick(page, "担当者の列")).toContainText("担当者");
  await expect(pick(page, "本文の列")).toContainText("使わない");
  await kPick(page, pick(page, "本文の列"), "メモ");
  await kPick(page, pick(page, "空の時の種別"), "タスク");
  await kPick(page, pick(page, "空の時の担当者"), new RegExp(me.name));

  // 使えない値を替えて入れる形で確かめる → 戻って、入れない形で確かめ直す
  await kPick(page, pick(page, "使えない値が在った時"), "上の値か空に替えて入れる");
  await check(page);
  await expect(listOf(page, "入る行")).toHaveCount(4);
  await expect(listOf(page, "入る行").filter({ hasText: t("調べ物") })).toContainText(
    `担当者「山田 太郎」が見つかりません（「${me.name}」で入れます）`,
  );
  await btn(page, "戻る").click();
  await expect(pick(page, "本文の列"), "戻っても合わせた列は残る").toContainText("メモ");
  await kPick(page, pick(page, "使えない値が在った時"), "その行を入れない");
  const id = await check(page);
  await expect(listOf(page, "入る行")).toHaveText([/2 行目/, /3 行目/, /8 行目/]);
  const bad = listOf(page, "入らない行");
  await expect(bad).toHaveCount(4);
  for (const [n, words] of [
    `4 行目　${t("調べ物")}|担当者「山田 太郎」が見つかりません`,
    "5 行目　（題名なし）|題名がありません",
    `6 行目　${t("済んだ物")}|状態「完了」のチケットは、取り込みでは作れません`,
    `7 行目　${t("過ぎた物")}|期限（2020-01-05）が今日より前です`,
  ].entries())
    for (const w of words.split("|")) await expect(bad.nth(n)).toContainText(w);
  expect(await countTickets(tenant), "確かめるだけでは増えない").toBe(before);

  await commit(page, 3);
  await expect(dlg(page).getByText("3 件を取り込みました。4 件は入りませんでした", { exact: true })).toBeVisible();
  await expect(listOf(page, "入らなかった行")).toHaveCount(4);
  const billId = await madeId(page, t("請求の確認"));
  await closeDialog(page);

  const good = [t("見積の送付"), t("請求の確認"), t("納品の準備")];
  const inList = async (when: string): Promise<void> => {
    for (const title of good) await expect(rowOf(page, title), `${when}：${title}`).toHaveCount(1);
    for (const title of [t("調べ物"), t("済んだ物"), t("過ぎた物")])
      await expect(rowOf(page, title), `${when}：${title} は無い`).toHaveCount(0);
  };
  await inList("取り込んだ後の一覧");
  await page.reload();
  await inList("読み直した一覧");
  await openTicket(page, billId, t("請求の確認"));
  await expect(readBody(page)).toContainText("税込で出す");
  await expect(propRow(page, "assignee")).toContainText("担当 花子");
  await expect(propRow(page, "due")).toContainText(md(day));

  // 確定の押し直し（答えが届かなかった時と同じ、もう 1 度の確定）：前の結果が返り、増えない
  const again = await asPerson(page, me.token, "POST", `/ticket_imports/${id}/commit`, {});
  expect(again.status).toBe(200);
  const rows = (again.data as unknown as { rows: { id: string | null }[] }).rows;
  expect(rows.map((r) => r.id).filter(Boolean)).toHaveLength(3);
  expect(
    rows.some((r) => r.id === billId),
    "同じチケットを指す",
  ).toBe(true);
  expect(await countTickets(tenant), "押し直しても増えない").toBe(before + 3);

  // 知らせ：担当者ごとに 1 行だけ・本人には送らない。取り込みの中身は取り込んだ人だけが読める
  const kinds = async (memberId: string): Promise<string[]> =>
    (await notesOf(memberId)).map((n) => n.kind).filter((k) => k === "ticket.imported" || k === "ticket.assigned");
  expect(await kinds(mate.memberId), "2 件でも 1 行").toEqual(["ticket.imported"]);
  expect((await kinds(me.memberId)).includes("ticket.imported"), "本人には送らない").toBe(false);
  const other = await colleague(browser, false, base, mate.memberId);
  try {
    const at = other.hand.page;
    await openBell(at);
    // お知らせの人の呼び方は姓（表示名の最初の空白の前・features/F7/notice/notice-text.ts の callOf）
    const line = `${me.name.split(/\s/)[0]}さんが CSV で取り込んだチケットの担当者になりました`;
    await expect(noticeRow(at, line)).toHaveCount(1);
    expect((await asPerson(at, mate.token, "GET", `/ticket_imports/${id}`)).status, "ほかの人は読めない").toBe(404);
    expect(other.watch.take(), "2 人目の画面の誤りと 5xx が 0").toEqual([]);
  } finally {
    await other.close();
  }
}

// ---------------------------------------------------------------- Backlog の書き出し・行の数の上限・必ず入れる追加項目
export async function backlogFlow(h: Hand, me: Newcomer): Promise<void> {
  const { page } = h;
  const tenant = await tenantOf(me.memberId);
  const scope = await scopeIdOf(me.memberId);
  const tag = uniq();
  const [parent, child] = [`移す仕事の親 ${tag}`, `移す仕事の子 ${tag}`] as const;
  const day = jstDay(10);
  await makeTicket(page, me, `前から在る物 ${tag}`);
  const head = ["キー", "種別", "件名", "詳細", "状態", "担当者", "期限日", "親課題キー"];
  const one = (key: string, title: string, stage: string, up: string): string[] => [
    ...[key, "タスク", title, "前の道具から移す", stage, me.name, day, up],
  ];
  await admin("insert into ledger_limits (tenant_id, key, value) values ($1, 'ticket_import_max', 2)", [tenant]);
  try {
    // 上限（この会社だけ 2 行）を超えると、訳が出て先へ進まない
    const before = await countTickets(tenant);
    await toMap(page, scope, "backlog-3.csv", [
      head,
      one("OLD-2", child, "未対応", "OLD-1"),
      one("OLD-1", parent, "処理中", ""),
      one("OLD-3", `あふれた行 ${tag}`, "未対応", ""),
    ]);
    await expect(
      dlg(page).getByText("Backlog の書き出しなので、列を自動で合わせました", { exact: true }),
    ).toBeVisible();
    await expect(pick(page, "使えない値が在った時")).toContainText("上の値か空に替えて入れる");
    await btn(page, "中身を確かめる").click();
    await expect(
      dlg(page).getByText("一度に取り込めるのは 2 件までです（このファイルは 3 件）。ファイルを分けてください"),
    ).toBeVisible();
    await expect(btn(page, "中身を確かめる"), "列を合わせる段のまま").toBeVisible();
    expect(await countTickets(tenant)).toBe(before);

    // 2 行に分けると入る。子が先に書いてあっても親につながり、状態を読み替える
    await toMap(page, scope, "backlog-2.csv", [
      head,
      one("OLD-2", child, "未対応", "OLD-1"),
      one("OLD-1", parent, "処理中", ""),
    ]);
    await check(page);
    await expect(listOf(page, "入る行")).toHaveCount(2);
    await commit(page, 2);
    await expect(dlg(page).getByText("2 件を取り込みました", { exact: true })).toBeVisible();
    const [childId, parentId] = [await madeId(page, child), await madeId(page, parent)];
    await closeDialog(page);
    await openTicket(page, childId, child);
    await expect(readBody(page)).toContainText("前の道具から移す");
    expect((await ticketRow(childId)).parent_ticket_id, "親につながる").toBe(parentId);
    expect((await ticketRow(parentId)).stage, "「処理中」は作業中になる").toBe("doing");

    // 必ず入れる追加項目が在る種別の行は、訳つきで外れる
    await addField(me, `お客様番号 ${tag}`, "short_text", { required: true });
    await toMap(page, scope, "backlog-1.csv", [head, one("OLD-9", `項目の要る行 ${tag}`, "未対応", "")]);
    await check(page);
    await expect(listOf(page, "入らない行")).toContainText(["この種別には、必ず入れる追加項目があります"]);
    await expect(dlg(page).getByText(/^入れられる行がありません/)).toBeVisible();
    await expectDisabled(btn(page, "0 件を取り込む"));
  } finally {
    await admin("delete from ledger_limits where tenant_id = $1 and key = 'ticket_import_max'", [tenant]);
  }
}
