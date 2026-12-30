// K-2067「チケットを CSV で取り込む」の画面の試験（実 Chrome）。口は網の手前で差し替える（list-mock.ts と、この中の mockImport）。固定の待ちは使わない。
//   行 ID（K2067-UI-…）は 11_tickets/K-2067.md の表に 1 対 1。本物の口と DB は apps/api/test/features/F4/ticket-import.test.ts
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectDisabled as expectOff } from "../_lib/hydrated";
import { kPick } from "../_lib/kselect";
import { ME, SALES, TASK, expectDisabled, gate, idOf, items, mockList, ok, open, overflowX, rowsOf } from "./list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const ALL = "/tickets?view=all";
const SCOPED = `/tickets?scope=${SALES}`;
const NAME = "CSV で取り込む";
const IMPORT_ID = "66666666-0000-4000-8000-000000000001";
const OLD = "この下見は古くなりました。ファイルを入れ直してください";

interface Body {
  scope_id: string;
  file_name: string;
  source: string;
  mapping: Record<string, string>;
  defaults: Record<string, string>;
  on_unknown: string;
  rows: ({ line: number } & Record<string, string>)[];
}
type Reply = { status: number; body: unknown } | "cut";
interface Sent {
  checks: Body[];
  commits: number;
  strays: string[];
}
const line = (r: Body["rows"][number], i: number, state: string) => {
  const bad = !r["title"] || r["assignee"] === "山田 太郎";
  return {
    line: r.line,
    title: r["title"] ?? "",
    ok: !bad,
    reason: !r["title"] ? "題名がありません" : bad ? "担当者「山田 太郎」が見つかりません" : null,
    notes: r["kind"] === "雑務" ? ["種別「雑務」が見つかりません（「タスク」で入れます）"] : [],
    kind: bad ? null : "タスク",
    assignee: bad ? null : (r["assignee"] ?? "高本"),
    due_on: bad ? null : "2099-12-01",
    stage: null,
    priority: bad ? null : "中",
    id: !bad && state === "committed" ? idOf(50 + i) : null,
    number: !bad && state === "committed" ? `EG-${150 + i}` : null,
  };
};
const answer = (b: Body, state: string) => {
  const rows = b.rows.map((r, i) => line(r, i, state));
  const good = rows.filter((r) => r.ok).length;
  return {
    id: IMPORT_ID,
    scope_id: b.scope_id,
    file_name: b.file_name,
    state,
    total: rows.length,
    ok_count: good,
    error_count: rows.length - good,
    rows,
  };
};
/** 下見と確定の口。渡した関数が答えを返せばそれを、返さなければ行から作った答えを返す。"cut" は網が切れる */
async function mockImport(
  page: Page,
  o: { check?: (n: number) => Reply | undefined; commit?: (n: number) => Promise<Reply | undefined> | undefined } = {},
): Promise<Sent> {
  const sent: Sent = { checks: [], commits: 0, strays: [] };
  const reply = (route: Route, r: Reply) =>
    r === "cut"
      ? route.abort("connectionreset")
      : route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  await page.route(/\/api\/v1\/ticket_imports/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/ticket_imports") {
      const body = route.request().postDataJSON() as Body;
      sent.checks.push(body);
      return reply(route, o.check?.(sent.checks.length) ?? { status: 201, body: { data: answer(body, "checking") } });
    }
    if (path !== `/api/v1/ticket_imports/${IMPORT_ID}/commit`) {
      sent.strays.push(path);
      return reply(route, { status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
    }
    sent.commits += 1;
    const own = await o.commit?.(sent.commits);
    return reply(route, own ?? { status: 200, body: { data: answer(sent.checks.at(-1)!, "committed") } });
  });
  return sent;
}

const entry = (page: Page) => page.getByRole("button", { name: NAME, exact: true });
const dlg = (page: Page) => page.getByRole("dialog", { name: NAME, exact: true });
const btn = (page: Page, name: string) => dlg(page).getByRole("button", { name, exact: true });
const box = (page: Page, name: string) => dlg(page).getByRole("combobox", { name: new RegExp(`^${name}`) });
const listOf = (page: Page, name: string) => dlg(page).getByRole("list", { name, exact: true }).getByRole("listitem");
const pickCsv = (page: Page, text: string | Buffer, name = "tickets.csv") =>
  dlg(page)
    .getByLabel("取り込む CSV のファイル")
    .setInputFiles({ name, mimeType: "text/csv", buffer: typeof text === "string" ? Buffer.from(text, "utf8") : text });

const CSV = [
  "題名,種別,担当者,期限,メモ",
  "見積の送付,タスク,高本,2099/12/1,先方へ送る",
  "請求の確認,雑務,高本,2099/12/1,",
  "調べ物,タスク,山田 太郎,2099/12/1,",
  ",タスク,高本,2099/12/1,",
].join("\r\n");
/** 入口から「中身を確かめる」の段まで */
async function toCheck(page: Page, csv = CSV): Promise<void> {
  await entry(page).click();
  await pickCsv(page, csv);
  await btn(page, "次へ").click();
  await btn(page, "中身を確かめる").click();
}

test("K2067-UI-001 通しの道：CSV を選ぶ → 列を合わせる → 中身を確かめる → 2 件を取り込む → 結果。下見の口に行の番号つきの値が 1 回・確定の口が 1 回飛び、確定の後に一覧を読み直す", async ({
  page,
}) => {
  const m = await mockList(page);
  const sent = await mockImport(page);
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(3);
  await entry(page).click();
  await expectOff(btn(page, "次へ"));
  await pickCsv(page, CSV);
  await expect(dlg(page).getByText("tickets.csv（4 行）", { exact: true })).toBeVisible();
  await btn(page, "次へ").click();
  await expect(box(page, "入れるグループ")).toContainText("営業");
  await expect(box(page, "題名の列")).toContainText("題名");
  await expect(box(page, "本文の列")).toContainText("使わない");
  await kPick(page, box(page, "本文の列"), "メモ");
  expect(sent.checks).toEqual([]);
  await btn(page, "中身を確かめる").click();
  await expect(listOf(page, "入る行")).toHaveText([
    /2 行目\s*見積の送付.*高本.*2099-12-01/,
    /3 行目\s*請求の確認.*種別「雑務」が見つかりません（「タスク」で入れます）/,
  ]);
  await expect(listOf(page, "入らない行")).toHaveText([
    /4 行目\s*調べ物.*担当者「山田 太郎」が見つかりません/,
    /5 行目\s*（題名なし）.*題名がありません/,
  ]);
  await expect
    .poll(() => sent.checks)
    .toEqual([
      {
        scope_id: SALES,
        file_name: "tickets.csv",
        source: "generic",
        mapping: { title: "題名", kind: "種別", assignee: "担当者", due_on: "期限", body: "メモ" },
        defaults: {},
        on_unknown: "skip",
        rows: [
          { line: 2, title: "見積の送付", kind: "タスク", assignee: "高本", due_on: "2099/12/1", body: "先方へ送る" },
          { line: 3, title: "請求の確認", kind: "雑務", assignee: "高本", due_on: "2099/12/1" },
          { line: 4, title: "調べ物", kind: "タスク", assignee: "山田 太郎", due_on: "2099/12/1" },
          { line: 5, kind: "タスク", assignee: "高本", due_on: "2099/12/1" },
        ],
      },
    ]);
  expect(sent.commits).toBe(0);
  const before = m.listCalls.length;
  await btn(page, "2 件を取り込む").click();
  await expect(dlg(page).getByText("2 件を取り込みました。2 件は入りませんでした", { exact: true })).toBeVisible();
  await expect(listOf(page, "入らなかった行")).toHaveCount(2);
  await expect(dlg(page).getByRole("link", { name: "EG-150 見積の送付", exact: true })).toHaveAttribute(
    "href",
    `/tickets/${idOf(50)}`,
  );
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(before);
  await dlg(page).locator(".k-dialog-actions").getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => sent.commits).toBe(1);
  expect(sent.strays).toEqual([]);
});

test("K2067-UI-002 Backlog の書き出し：列が自動で合い、使えない値は「上の値か空に替えて入れる」が最初から選ばれる。空の時の種別・担当者・期限を決めると defaults で送る", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockImport(page);
  await open(page, ALL);
  await entry(page).click();
  await pickCsv(page, "キー,件名,状態,担当者,親課題キー\nP-1,親の課題,処理中,,\nP-2,子の課題,未対応,高本,P-1");
  await btn(page, "次へ").click();
  await expect(dlg(page).getByText("Backlog の書き出しなので、列を自動で合わせました")).toBeVisible();
  await expect(box(page, "題名の列")).toContainText("件名");
  await expect(box(page, "親のキーの列")).toContainText("親課題キー");
  await expect(box(page, "使えない値が在った時")).toContainText("上の値か空に替えて入れる");
  await kPick(page, box(page, "空の時の種別"), "タスク");
  await kPick(page, box(page, "空の時の担当者"), /高本/);
  await dlg(page).getByLabel("空の時の期限").fill("2099-12-31");
  await btn(page, "中身を確かめる").click();
  await expect(listOf(page, "入る行")).toHaveCount(2);
  await expect
    .poll(() => sent.checks[0])
    .toMatchObject({
      source: "backlog",
      on_unknown: "default",
      defaults: { kind_id: TASK, assignee_member_id: ME, due_on: "2099-12-31" },
      rows: [
        { line: 2, key: "P-1", title: "親の課題", stage: "処理中" },
        { line: 3, key: "P-2", title: "子の課題", stage: "未対応", assignee: "高本", parent_key: "P-1" },
      ],
    });
});

test("K2067-UI-003 読めないファイル：Excel・空の CSV は小窓の中に訳を出し、次へ進めない。Shift_JIS の CSV に選び直すと進める。「やめる」で閉じると、口は 1 回も呼ばない", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockImport(page);
  await open(page, ALL);
  await entry(page).click();
  await pickCsv(page, "x", "tickets.xlsx");
  await expect(dlg(page).getByRole("alert")).toContainText("Excel のファイルはまだ読めません");
  await expectOff(btn(page, "次へ"));
  await pickCsv(page, "件名\n");
  await expect(dlg(page).getByRole("alert")).toContainText("取り込める行がありません");
  // 「件名\r\n見積」の Shift_JIS
  await pickCsv(page, Buffer.from([0x8c, 0x8f, 0x96, 0xbc, 0x0d, 0x0a, 0x8c, 0xa9, 0x90, 0xcf]));
  await expect(dlg(page).getByRole("alert")).toHaveCount(0);
  await btn(page, "次へ").click();
  await expect(box(page, "題名の列")).toContainText("件名");
  await btn(page, "やめる").click();
  await expect(dlg(page)).toHaveCount(0);
  expect(sent).toEqual({ checks: [], commits: 0, strays: [] });
});

test("K2067-UI-004 題名の列が無いと確かめに進めない。1 件も入らない下見では取り込めず、戻って列を合わせ直すともう一度確かめられる", async ({
  page,
}) => {
  await mockList(page);
  const sent = await mockImport(page);
  await open(page, ALL);
  await entry(page).click();
  await pickCsv(page, "空の列,用件\n,見積\n,請求");
  await btn(page, "次へ").click();
  await expectOff(btn(page, "中身を確かめる"));
  await kPick(page, box(page, "題名の列"), "空の列");
  await btn(page, "中身を確かめる").click();
  await expect(dlg(page).getByText("入れられる行がありません", { exact: false })).toBeVisible();
  await expectOff(btn(page, "0 件を取り込む"));
  await btn(page, "戻る").click();
  await kPick(page, box(page, "題名の列"), "用件");
  await btn(page, "中身を確かめる").click();
  await expect(btn(page, "2 件を取り込む")).toBeEnabled();
  await expect.poll(() => sent.checks.length).toBe(2);
});

test("K2067-UI-005 口の断り：行の数の上限（422）の文が出て、選んだ列は残る。古い下見の確定（409）は「入れ直してください」。どちらも結果の段に進まない", async ({
  page,
}) => {
  const MAX = "一度に取り込めるのは 2 件までです（このファイルは 4 件）。ファイルを分けてください";
  await mockList(page);
  await mockImport(page, {
    check: (n) =>
      n === 1
        ? {
            status: 422,
            body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field: "rows", message: MAX }] },
          }
        : undefined,
    commit: async () => ({ status: 409, body: { error: "conflict", code: "E-IMP-001", message: OLD } }),
  });
  await open(page, ALL);
  await toCheck(page);
  await expect(dlg(page).getByRole("alert")).toHaveText(MAX);
  await expect(box(page, "題名の列")).toContainText("題名");
  await btn(page, "中身を確かめる").click();
  await btn(page, "2 件を取り込む").click();
  await expect(dlg(page).getByRole("alert")).toHaveText(OLD);
  await expect(btn(page, "2 件を取り込む")).toBeEnabled();
});

test("K2067-UI-006 重ね押しと途中で切れた時：答えを待つ間は押せず Esc でも閉じない（口は 1 回）。答えが届かなければ「2 回入ることはありません」を出し、同じ取り込みをもう一度確定できる", async ({
  page,
}) => {
  const hold = gate();
  await mockList(page);
  const sent = await mockImport(page, {
    commit: async (n) => {
      if (n > 1) return undefined;
      await hold.wait;
      return "cut";
    },
  });
  await open(page, ALL);
  await toCheck(page);
  await btn(page, "2 件を取り込む").click();
  await expect.poll(() => sent.commits).toBe(1);
  await expectOff(btn(page, "やめる"));
  await btn(page, "2 件を取り込む").click({ force: true });
  await page.keyboard.press("Escape");
  await expect(dlg(page)).toBeVisible();
  await expect.poll(() => sent.commits).toBe(1);
  hold.open();
  await expect(dlg(page).getByRole("alert")).toContainText("同じチケットが 2 回入ることはありません");
  await btn(page, "2 件を取り込む").click();
  await expect(dlg(page).getByText("2 件を取り込みました。2 件は入りませんでした", { exact: true })).toBeVisible();
  await expect.poll(() => sent.commits).toBe(2);
  await expect.poll(() => sent.checks).toHaveLength(1);
});

test("K2067-UI-007 書けない人：書けるグループが無ければ、入口は訳つきの押せない形で、小窓は開かない", async ({
  page,
}) => {
  await mockList(page, { writable: [], list: () => ok(items(1), { next_cursor: null }) });
  await open(page, ALL);
  const off = page.locator('[aria-label="一覧の道具"] [aria-disabled="true"]', { hasText: NAME });
  await expect(off).toHaveAttribute("title", "チケットを足せるグループがありません");
  await expectDisabled(page, off, NAME);
  await expect(entry(page)).toHaveCount(0);
  await expect(dlg(page)).toHaveCount(0);
});

for (const w of [768, 1440])
  test(`K2067-UI-008 幅 ${w}：どの段でも頁が横にあふれず、小窓の左右の端が画面の中`, async ({ page }) => {
    await mockList(page);
    await mockImport(page);
    await open(page, ALL, w);
    const inside = async (step: string) => {
      expect(await overflowX(page), step).toBeLessThanOrEqual(0);
      const b = (await dlg(page).boundingBox())!;
      expect(b.x, step).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, step).toBeLessThanOrEqual(w);
    };
    await entry(page).click();
    await pickCsv(page, CSV, `${"とても長い名前".repeat(12)}.csv`);
    await inside("ファイルを入れる");
    await btn(page, "次へ").click();
    await inside("列を合わせる");
    await btn(page, "中身を確かめる").click();
    await expect(listOf(page, "入る行")).toHaveCount(2);
    await inside("中身を確かめる");
    await btn(page, "2 件を取り込む").click();
    await expect(listOf(page, "入ったチケット")).toHaveCount(2);
    await inside("結果");
  });
