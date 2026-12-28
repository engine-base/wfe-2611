// K-2027「退会する /settings/close」の画面の試験（実 Chrome・実装より先に積む）。行 ID（K2027-UI-…）は 11_tickets/K-2027.md の表と 1 対 1。
//   正の絵：下絵 apps/web/features/V2/account-close/（/dev/mock/v2/v2-account-close）の 5 つの状態（確かめる・名前を入れる前・名前が合った・退会した・見る権限が無い）。
//   ログイン・外枠・本人確認の取り直しは本物。退会の 3 つの口（GET・POST・DELETE /api/v1/workspace/closure）だけを網の手前で差し替える。
//   手続き中・取り消せる日数を過ぎた・前からの消す手続き中 の 3 つの形は下絵に無い（チケットの「書き手の決め」の字。決める人への問い）。
//   取り消せる日数は設定の値（口の答え grace_days・erase_at）。画面の字に日数を埋めない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectDisabled } from "../_lib/hydrated";
import { openAt, overflowX, passStepUp, stepDlg } from "./f10-kit";
import { gate, type Gate } from "./kit";

const PATH = "/settings/close";
const WS = "ENGINE BASE";
const URL_RX = /\/api\/v1\/workspace\/closure(\?.*)?$/;
const WIDTHS = [320, 375, 768, 1024, 1440];
const TEXT_CHECK = "退会すると、このワークスペースのデータは削除されます。削除したデータは元に戻せません。";
const TEXT_DONE = `${WS} を退会しました。このワークスペースのデータは削除されます。`;
const TEXT_PENDING = `${WS} は 01/26 に削除されます。それまでは取り消せます。`;
const TEXT_OVERDUE = "取り消せる期間を過ぎました。まもなく削除されます。";
const TEXT_LEGACY = "ワークスペースを消す手続き中です。取り消すには 設定 を開いてください。";
const TEXT_CANCELLED = "退会の手続きを取り消しました";
const MSG_NAME = "名前が合っていません。ワークスペースの名前をそのまま打ってください";
const MSG_LATE = "取り消せる期間を過ぎました";

type Closure = Record<string, unknown>;
const NONE: Closure = {
  status: "none",
  requested_at: null,
  erase_at: null,
  days_left: null,
  grace_days: 30,
  requested_by: null,
};
// 始めた時刻 2026-12-27 01:30Z（日本時間 12/27 10:30）・消す日 2027-01-26 01:30Z（日本時間 01/26）
const PENDING: Closure = {
  status: "pending",
  requested_at: "2026-12-27T01:30:00.000Z",
  erase_at: "2027-01-26T01:30:00.000Z",
  days_left: 30,
  grace_days: 30,
  requested_by: { id: "0193c5a0-0000-7000-8000-00000000c001", name: "高本 聖斗" },
};
const OVERDUE: Closure = { ...PENDING, status: "overdue", days_left: 0 };
const answer = (closure: Closure, more: Record<string, unknown> = {}) => ({
  data: {
    workspace: { id: "0193c5a0-0000-7000-8000-00000000f001", name: WS },
    closure,
    legacy_deletion: false,
    erased: [{ key: "tickets", label: "チケットとやり取り", when: "after_grace" }],
    kept: [{ key: "invoices", label: "請求書と入金の記録", reason: "法令で残す" }],
    holds: [],
    ...more,
  },
});
interface Reply {
  status: number;
  body: unknown;
  /** 答えを止めておく門（open() で通す） */
  hold?: Gate;
  /** 網を切る */
  abort?: boolean;
}
const ok = (body: unknown): Reply => ({ status: 200, body });
const refuse = (status: number, code: string, message?: string): Reply => ({
  status,
  body: { error: "refused", code, ...(message ? { message } : {}) },
});
interface Stub {
  gets: number;
  posts: unknown[];
  deletes: number;
  /** 次からの答え。並びは 1 つずつ使い、最後の 1 つは使い続ける */
  get: Reply[];
  post: Reply[];
  del: Reply[];
}
async function stub(page: Page, init: Partial<Pick<Stub, "get" | "post" | "del">> = {}): Promise<Stub> {
  const s: Stub = {
    gets: 0,
    posts: [],
    deletes: 0,
    get: init.get ?? [ok(answer(NONE))],
    post: init.post ?? [ok({ data: { closure: PENDING, cut: { sessions: 3, pc_jobs: 0, ai_connections: 1 } } })],
    del: init.del ?? [ok({ data: { closure: NONE } })],
  };
  const take = (list: Reply[]): Reply => (list.length > 1 ? list.shift()! : list[0]!);
  await page.route(URL_RX, async (route: Route) => {
    const m = route.request().method();
    let r: Reply;
    if (m === "GET") {
      s.gets += 1;
      r = take(s.get);
    } else if (m === "POST") {
      s.posts.push(route.request().postDataJSON());
      r = take(s.post);
    } else {
      s.deletes += 1;
      r = take(s.del);
    }
    if (r.abort) return route.abort("failed");
    if (r.hold) await r.hold.wait;
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return s;
}

const section = (page: Page, name: string) => page.getByRole("heading", { level: 2, name, exact: true });
const next = (page: Page) => page.getByRole("button", { name: "退会の手続きへ進む", exact: true });
const dlg = (page: Page) => page.getByRole("dialog", { name: "退会する", exact: true });
const field = (page: Page) =>
  dlg(page).getByLabel("確かめのため、ワークスペースの名前を入れてください", { exact: true });
const go = (page: Page) => dlg(page).getByRole("button", { name: "退会する", exact: true });
const undo = (page: Page) => page.getByRole("button", { name: "本人確認して取り消す", exact: true });
/** 進みの棒の箱（features/V2/parts.tsx の Meter：題「手続きの進み」と「N / 3」の字と progress） */
const meter = (page: Page) => page.locator(".k-v2-meter").filter({ hasText: "手続きの進み" });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(`株式会社K2027 ${Date.now()}`);
});
async function open(page: Page, init: Parameters<typeof stub>[1] = {}, width = 1440): Promise<Stub> {
  const s = await stub(page, init);
  await openAt(page, owner.token, PATH, width);
  await expect(page.getByRole("heading", { level: 1, name: "退会する", exact: true })).toBeVisible();
  await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
  return s;
}
async function typeName(page: Page, text = WS): Promise<void> {
  await next(page).click();
  await expect(dlg(page)).toBeVisible();
  await field(page).fill(text);
}

test("K2027-UI-001 手続きの無い会社で開く：題「退会する」・添えの字・区画「退会の手続き」・進み 1 / 3・確かめの文・［退会の手続きへ進む］・［やめる］は /members へのリンク。読む口は 1 回・申し込む口と取り消す口は 0 回。h1 は 1 つ", async ({
  page,
}) => {
  const s = await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByText("このワークスペースを退会する手続きをします", { exact: true })).toBeVisible();
  await expect(section(page, "退会の手続き")).toBeVisible();
  await expect(meter(page)).toHaveText(/1 \/ 3/);
  await expect(page.getByText(TEXT_CHECK, { exact: true })).toBeVisible();
  await expect(next(page)).toBeEnabled();
  await expect(page.getByRole("link", { name: "やめる", exact: true })).toHaveAttribute("href", "/members");
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => s.gets).toBe(1);
  await expect.poll(() => s.posts.length).toBe(0);
  await expect.poll(() => s.deletes).toBe(0);
});

for (const width of WIDTHS) {
  test(`K2027-UI-002 幅 ${width}：確かめる・名前を入れる小窓・退会した の 3 つの形で、横のはみ出しが 0`, async ({
    page,
  }) => {
    await open(page, {}, width);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await typeName(page);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await go(page).click();
    await expect(section(page, "退会しました")).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}

test("K2027-UI-003 名前を入れる小窓：題「退会する」・「ENGINE BASE を退会する」・文・欄の下「名前が合うと押せる」・［退会する］は押せない。途中まで・全角・後ろに空白では押せないまま。ちょうど同じ字で「名前が合いました」になり押せる。開いて打つだけでは申し込む口を呼ばない", async ({
  page,
}) => {
  const s = await open(page);
  await next(page).click();
  await expect(dlg(page)).toBeVisible();
  await expect(dlg(page).getByText(`${WS} を退会する`, { exact: true })).toBeVisible();
  await expect(
    dlg(page).getByText("退会すると、このワークスペースのデータは削除されます。", { exact: true }),
  ).toBeVisible();
  await expect(dlg(page).getByText("名前が合うと押せる", { exact: true })).toBeVisible();
  await expectDisabled(go(page));
  await expect(meter(page)).toHaveText(/2 \/ 3/);
  for (const bad of ["ENGINE", "ＥＮＧＩＮＥ　ＢＡＳＥ", `${WS} `, "engine base"]) {
    await field(page).fill(bad);
    await expectDisabled(go(page));
  }
  await field(page).fill(WS);
  await expect(dlg(page).getByText("名前が合いました", { exact: true })).toBeVisible();
  await expect(go(page)).toBeEnabled();
  await expect.poll(() => s.posts.length).toBe(0);
});

test("K2027-UI-004 小窓をやめる：［やめる］でも Esc でも小窓が閉じて 1 段目（進み 1 / 3）に戻る。開き直すと欄は空で［退会する］は押せない。申し込む口は 0 回", async ({
  page,
}) => {
  const s = await open(page);
  await typeName(page);
  await dlg(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect(meter(page)).toHaveText(/1 \/ 3/);
  await next(page).click();
  await expect(field(page)).toHaveValue("");
  await expectDisabled(go(page));
  await field(page).fill(WS);
  await page.keyboard.press("Escape");
  await expect(dlg(page)).toHaveCount(0);
  await next(page).click();
  await expect(field(page)).toHaveValue("");
  await expect.poll(() => s.posts.length).toBe(0);
});

test("K2027-UI-005 退会する：申し込む口を 1 回・体は { confirm_name: 打った名前 } だけ。200 の後に小窓が閉じ、区画「退会しました」・進み 3 / 3・「ENGINE BASE を退会しました。このワークスペースのデータは削除されます。」。［退会の手続きへ進む］も［やめる］も無い。読み直さない", async ({
  page,
}) => {
  const s = await open(page);
  await typeName(page);
  await go(page).click();
  await expect(section(page, "退会しました")).toBeVisible();
  await expect(dlg(page)).toHaveCount(0);
  await expect(meter(page)).toHaveText(/3 \/ 3/);
  await expect(page.getByText(TEXT_DONE, { exact: true })).toBeVisible();
  await expect(next(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "やめる", exact: true })).toHaveCount(0);
  await expect.poll(() => s.posts).toEqual([{ confirm_name: WS }]);
  await expect.poll(() => s.gets).toBe(1);
});

test("K2027-UI-006 本人確認の取り直し：口が 403 STEP_UP_REQUIRED なら「本人か確かめます」の小窓。通ると同じ体で 1 回だけ送り直して「退会しました」（申し込む口は計 2 回）", async ({
  page,
}) => {
  const s = await open(page, {
    post: [
      refuse(403, "STEP_UP_REQUIRED"),
      ok({ data: { closure: PENDING, cut: { sessions: 1, pc_jobs: 0, ai_connections: 0 } } }),
    ],
  });
  await typeName(page);
  await go(page).click();
  await passStepUp(page);
  await expect(section(page, "退会しました")).toBeVisible();
  await expect.poll(() => s.posts).toEqual([{ confirm_name: WS }, { confirm_name: WS }]);
});

test("K2027-UI-007 取り直しをやめる：本人確認の小窓の［やめる］で名前の小窓に戻り、打った字は残る・退会していない（進み 2 / 3）。もう一度［退会する］を押すと口を呼ばずに本人確認の小窓から", async ({
  page,
}) => {
  const s = await open(page, { post: [refuse(403, "STEP_UP_REQUIRED")] });
  await typeName(page);
  await go(page).click();
  await expect(stepDlg(page)).toBeVisible();
  await stepDlg(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(dlg(page)).toBeVisible();
  await expect(field(page)).toHaveValue(WS);
  await expect(meter(page)).toHaveText(/2 \/ 3/);
  await go(page).click();
  await expect(stepDlg(page)).toBeVisible();
  await expect.poll(() => s.posts.length).toBe(1);
});

test("K2027-UI-008 二度押し・答えを待つ間：答えが遅い時、［退会する］は処理中（aria-busy）で押せず、欄は直せず、続けて押しても申し込む口は 1 回。答えの後に「退会しました」", async ({
  page,
}) => {
  const hold = gate();
  const s = await open(page, {
    post: [{ ...ok({ data: { closure: PENDING, cut: { sessions: 1, pc_jobs: 0, ai_connections: 0 } } }), hold }],
  });
  await typeName(page);
  await go(page).dblclick();
  await expect(go(page)).toHaveAttribute("aria-busy", "true");
  await expectDisabled(go(page));
  await expect(field(page)).toHaveAttribute("readonly", "");
  hold.open();
  await expect(section(page, "退会しました")).toBeVisible();
  await expect.poll(() => s.posts.length).toBe(1);
});

test("K2027-UI-009 口が名前を断る（409 E-WS-030）：小窓は開いたまま・欄の下に口の文「名前が合っていません。…」・退会していない。字を直すと文が消える", async ({
  page,
}) => {
  await open(page, { post: [refuse(409, "E-WS-030", MSG_NAME)] });
  await typeName(page);
  await go(page).click();
  await expect(dlg(page).getByText(MSG_NAME, { exact: true })).toBeVisible();
  await expect(section(page, "退会しました")).toHaveCount(0);
  await field(page).fill("ENGINE BAS");
  await expect(dlg(page).getByText(MSG_NAME, { exact: true })).toHaveCount(0);
});

test("K2027-UI-010 ほかの人が先に申し込んでいた（409 E-WS-040）：小窓が閉じ、読み直して（読む口 2 回目）「退会の手続き中」の形になる", async ({
  page,
}) => {
  const s = await open(page, {
    get: [ok(answer(NONE)), ok(answer(PENDING))],
    post: [refuse(409, "E-WS-040", "すでに退会の手続き中です")],
  });
  await typeName(page);
  await go(page).click();
  await expect(section(page, "退会の手続き中")).toBeVisible();
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => s.gets).toBe(2);
});

test("K2027-UI-011 口が落ちた（503 E-PAGE-003）・網が切れた：小窓の中に赤い知らせ（role alert）・打った字は残る・退会していない。もう一度押すと送り直せて「退会しました」", async ({
  page,
}) => {
  const s = await open(page, {
    post: [
      refuse(503, "E-PAGE-003"),
      { status: 0, body: null, abort: true },
      ok({ data: { closure: PENDING, cut: { sessions: 1, pc_jobs: 0, ai_connections: 0 } } }),
    ],
  });
  await typeName(page);
  for (const _ of [1, 2]) {
    await go(page).click();
    await expect(dlg(page).getByRole("alert")).toBeVisible();
    await expect(dlg(page).getByRole("alert")).not.toHaveText("");
    await expect(field(page)).toHaveValue(WS);
    await expect(section(page, "退会しました")).toHaveCount(0);
  }
  await go(page).click();
  await expect(section(page, "退会しました")).toBeVisible();
  await expect.poll(() => s.posts.length).toBe(3);
});

test("K2027-UI-012 押した時には権限が外れていた（申し込む口が 403 FORBIDDEN）：小窓が閉じ「この画面を見る権限がありません」の形になる・［退会の手続きへ進む］は無い", async ({
  page,
}) => {
  await open(page, { post: [refuse(403, "FORBIDDEN")] });
  await typeName(page);
  await go(page).click();
  await expect(page.locator('.k-state[data-state="error"]')).toBeVisible();
  await expect(dlg(page)).toHaveCount(0);
  await expect(next(page)).toHaveCount(0);
});

test("K2027-UI-013 読めない：読む口が 403 なら題と「この画面を見る権限がありません」の形だけ（区画もボタンも無い）。503 なら誤りの形と［もう一度読む］で、押すと読み直して 1 段目が出る", async ({
  page,
}) => {
  await open(page, { get: [refuse(403, "FORBIDDEN")] });
  await expect(page.locator('.k-state[data-state="error"]')).toBeVisible();
  await expect(section(page, "退会の手続き")).toHaveCount(0);
  await expect(next(page)).toHaveCount(0);
  await page.unroute(URL_RX);
  const s = await open(page, { get: [refuse(503, "E-PAGE-003"), ok(answer(NONE))] });
  await expect(page.locator('.k-state[data-state="error"]')).toBeVisible();
  await page.getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(next(page)).toBeVisible();
  await expect.poll(() => s.gets).toBe(2);
});

test("K2027-UI-014 手続き中の会社で開く：区画「退会の手続き中」・進み 2 / 3・「ENGINE BASE は 01/26 に削除されます。それまでは取り消せます。」（消す日は日本時間）・「高本 聖斗 が 12/27 10:30 に始めました」・［本人確認して取り消す］。［退会の手続きへ進む］は無い", async ({
  page,
}) => {
  await open(page, { get: [ok(answer(PENDING))] });
  await expect(section(page, "退会の手続き中")).toBeVisible();
  await expect(meter(page)).toHaveText(/2 \/ 3/);
  await expect(page.getByText(TEXT_PENDING, { exact: true })).toBeVisible();
  await expect(page.getByText("高本 聖斗 が 12/27 10:30 に始めました", { exact: true })).toBeVisible();
  await expect(undo(page)).toBeEnabled();
  await expect(next(page)).toHaveCount(0);
});

test("K2027-UI-015 取り消す：取り消す口を 1 回。403 STEP_UP_REQUIRED なら本人確認を通って 1 回だけ送り直す。200 の後に読み直して 1 段目に戻り、知らせ「退会の手続きを取り消しました」が出る", async ({
  page,
}) => {
  const s = await open(page, {
    get: [ok(answer(PENDING)), ok(answer(NONE))],
    del: [refuse(403, "STEP_UP_REQUIRED"), ok({ data: { closure: NONE } })],
  });
  await undo(page).click();
  await passStepUp(page);
  await expect(next(page)).toBeVisible();
  await expect(page.getByText(TEXT_CANCELLED, { exact: true })).toBeVisible();
  await expect(section(page, "退会の手続き")).toBeVisible();
  await expect.poll(() => s.deletes).toBe(2);
  await expect.poll(() => s.gets).toBe(2);
});

test("K2027-UI-016 取り消せなかった：409 E-WS-041 なら口の文「取り消せる期間を過ぎました」を出して読み直す（取り消せる期間を過ぎた形になり取り消すボタンが無い）。503 なら赤い知らせを出し、手続き中の形のまま・もう一度押せる", async ({
  page,
}) => {
  await open(page, { get: [ok(answer(PENDING)), ok(answer(OVERDUE))], del: [refuse(409, "E-WS-041", MSG_LATE)] });
  await undo(page).click();
  await expect(page.getByText(MSG_LATE, { exact: true })).toBeVisible();
  await expect(page.getByText(TEXT_OVERDUE, { exact: true })).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  await page.unroute(URL_RX);
  const s = await open(page, { get: [ok(answer(PENDING))], del: [refuse(503, "E-PAGE-003")] });
  await undo(page).click();
  // Next の読み上げの部品（next-route-announcer）も role=alert なので外す（k1003 と同じ）
  await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toBeVisible();
  await expect(section(page, "退会の手続き中")).toBeVisible();
  await expect(undo(page)).toBeEnabled();
  await expect.poll(() => s.deletes).toBe(1);
});

test("K2027-UI-017 取り消せる日数を過ぎた会社で開く：「取り消せる期間を過ぎました。まもなく削除されます。」・［本人確認して取り消す］も［退会の手続きへ進む］も無い", async ({
  page,
}) => {
  await open(page, { get: [ok(answer(OVERDUE))] });
  await expect(section(page, "退会の手続き中")).toBeVisible();
  await expect(page.getByText(TEXT_OVERDUE, { exact: true })).toBeVisible();
  await expect(undo(page)).toHaveCount(0);
  await expect(next(page)).toHaveCount(0);
});

test("K2027-UI-018 前からの「ワークスペースを消す手続き」が進んでいる会社で開く：「ワークスペースを消す手続き中です。取り消すには 設定 を開いてください。」と /settings/company へのリンク「設定を開く」。［退会の手続きへ進む］は無い", async ({
  page,
}) => {
  await open(page, { get: [ok(answer(NONE, { legacy_deletion: true }))] });
  await expect(page.getByText(TEXT_LEGACY, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "設定を開く", exact: true })).toHaveAttribute(
    "href",
    "/settings/company",
  );
  await expect(next(page)).toHaveCount(0);
});

test("K2027-UI-019 打ちかけで再読み込み：小窓は閉じて 1 段目に戻り、開き直すと欄は空（戻せない操作の確かめの字は持ち越さない）。申し込む口は 0 回", async ({
  page,
}) => {
  const s = await open(page);
  await typeName(page);
  await page.reload();
  await expect(next(page)).toBeVisible();
  await expect(dlg(page)).toHaveCount(0);
  await next(page).click();
  await expect(field(page)).toHaveValue("");
  await expect.poll(() => s.posts.length).toBe(0);
});

test("K2027-UI-020 キーボードだけで：［退会の手続きへ進む］に焦点を当てて Enter で小窓が開き、焦点は名前の欄に入る。名前を打ち、［退会する］に焦点を当てて Enter で申し込む（口 1 回）", async ({
  page,
}) => {
  const s = await open(page);
  await next(page).focus();
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeFocused();
  await page.keyboard.type(WS);
  await go(page).focus();
  await page.keyboard.press("Enter");
  await expect(section(page, "退会しました")).toBeVisible();
  await expect.poll(() => s.posts.length).toBe(1);
});
