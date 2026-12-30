// K-2026「運営が開示資料の版を読む・新しい版を出す・前の版に戻す・サブプロセッサを足す（/ops/disclosure）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-disclosure（前からの 3 状態と、この葉が足す 5 状態）。部品は features/V2/ops-disclosure（下絵も同じ部品で描く）。
//   口は網の手前で差し替える（ops-mock.ts → ops-disclosure-mock.ts の順）。今は ops-disclosure-mock.ts の DISC_NOW に止める（page.clock）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2026.md の行の表と 1 対 1。
//   画面に見えた物から裏の終わりを推さない：書いた後の形は、口に届いた体（bodies）と口の答えで置き換わった行で見る。
//   版の行は表「開示資料の版」の中、サブプロセッサの行は表「サブプロセッサの一覧」の中だけで拾う（流れの表の行に当てない）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import {
  DISC_A,
  DISC_DAYS_10,
  DISC_EMPTY,
  DISC_FIRST_PUBLISHED,
  DISC_NO_DIFF,
  DISC_NOW,
  DISC_PATH,
  DISC_READONLY,
  DOWN,
  FORBIDDEN_A,
  HASH_1,
  HASH_8,
  MIN_EFFECTIVE,
  MIN_EFFECTIVE_10,
  NEW_SUB,
  NOT_FOUND_A,
  V6,
  conflict,
  countDisc,
  hold,
  mockDisclosure,
  type DiscMock,
  type Reply,
} from "./ops-disclosure-mock";

const READONLY_NOTE = "「お知らせ」ができる運営の人だけが変えられます";
const GO = "出す（全社にお知らせ）";
const ADD = "足す";
const MOCK = "/dev/mock/v2/v2-ops-disclosure";
const VERSIONS = "開示資料の版";
const SUBS = "サブプロセッサの一覧";
const GET = "GET /api/v1/ops/disclosure";

const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function open(page: Page, baseURL: string | undefined, setup?: (m: DiscMock) => void, width = 1440) {
  await page.clock.setFixedTime(DISC_NOW);
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "0193c5a0-0000-7000-8000-000000020260", caps: ["notice"] } }) },
  });
  const m = await mockDisclosure(page);
  setup?.(m);
  await signInOps(page, local(baseURL), DISC_PATH, width);
  return m;
}
const ok = (data: unknown): Reply => ({ status: 200, body: { data } });
const btn = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const head = (page: Page) => page.locator(".k-page-head");
const table = (page: Page, name: string) => page.getByRole("table", { name, exact: true });
/** 版の表の行（広い幅の表「開示資料の版」の中だけ） */
const vrow = (page: Page, version: string) => table(page, VERSIONS).getByRole("row").filter({ hasText: version });
const srow = (page: Page, name: string) => table(page, SUBS).getByRole("row").filter({ hasText: name });
const flowTable = (page: Page) => table(page, "新しい版が全社に届くまで");
const dialog = (page: Page, title: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const toast = (page: Page, text: string) => page.locator(".k-toast").filter({ hasText: text });
const disabledWithNote = async (b: Locator) => {
  await expect(b).toHaveAttribute("aria-disabled", "true");
  await expect(b).toHaveAttribute("title", READONLY_NOTE);
};
const rowPublish = (page: Page) =>
  vrow(page, "第 8 版").getByRole("button", { name: "第 8 版 を出す（全社にお知らせ）", exact: true });
const rowRevert = (page: Page) => vrow(page, "第 6 版").getByRole("button", { name: "第 6 版 に戻す", exact: true });

test.describe("K-2026 読む", () => {
  test("K2026-UI-001 下書きつき：h1 が 1 つ・題の下の字・版 3 行（下書き 未送付／公開中／前の版）・「新しい版を出す」が押せる・流れに「いま」「待ち」・サブプロセッサ 6 行・読む口は 1 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await expect(page.locator("h1:visible")).toHaveCount(1);
    await expect(page.locator("h1:visible")).toHaveText("開示資料");
    await expect(
      page.getByText(
        "会社に見せる開示資料の版を出し、全社に知らせる所です。中身は設計から機械で作り、人が書くのは DPA の雛形だけです。",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(vrow(page, "第 8 版")).toHaveCount(1);
    await expect(vrow(page, "第 8 版")).toContainText("下書き");
    await expect(vrow(page, "第 8 版")).toContainText("未送付");
    await expect(vrow(page, "第 8 版")).toContainText("12/26 11:40");
    await expect(vrow(page, "第 8 版")).toContainText("できる操作に 2 件を追加");
    await expect(vrow(page, "第 7 版")).toContainText("公開中");
    await expect(vrow(page, "第 7 版")).toContainText("12/16 送付");
    await expect(vrow(page, "第 6 版")).toContainText("前の版");
    await expect(btn(head(page), "新しい版を出す")).toBeEnabled();
    await expect(flowTable(page)).toContainText("設計から第 8 版を作った");
    await expect(flowTable(page)).toContainText("中身を見て出す");
    await expect(flowTable(page)).toContainText("いま");
    await expect(flowTable(page)).toContainText("待ち");
    for (const name of ["Supabase", "Railway", "Vercel", "Anthropic／OpenAI／Google", "Stripe", "Resend"])
      await expect(srow(page, name)).toHaveCount(1);
    await expect(srow(page, "Supabase")).toContainText("2026/7/1");
    await expect(srow(page, "Supabase")).toContainText("済");
    await expect(srow(page, "Stripe")).toContainText("12/16 通知");
    await expect(
      page.getByText("足す・変えるときは、有効になる 30 日前に全社へお知らせします。", { exact: true }),
    ).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(1);
  });

  test("K2026-UI-002 差分なし：「新しい版を出す」は押せない・Callout の字・流れは出した後の 3 行・下書きの行は無い", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, (m) => void (m.on.read = () => ok(DISC_NO_DIFF)));
    await expect(vrow(page, "第 7 版")).toContainText("公開中");
    await expectDisabled(btn(head(page), "新しい版を出す"));
    await expect(
      page.getByText("設計から作り直した結果は、公開中の版と同じです。差分があるときだけ新しい版を出せます。", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(flowTable(page)).toContainText("設計から第 7 版を作った");
    await expect(flowTable(page)).toContainText("第 7 版を出した");
    await expect(flowTable(page)).toContainText("全社にお知らせを送った");
    await expect(vrow(page, "下書き")).toHaveCount(0);
  });

  test("K2026-UI-003 まだ何も出していない：3 つの空の字・「雛形を置く」が押せる形（K-2063）・「新しい版を出す」が押せ、確かめの小窓の題は「第 1 版を出す」・出すと第 1 版が公開中", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => {
      x.on.read = () => ok(DISC_EMPTY);
      x.on.publish = () => ok(DISC_FIRST_PUBLISHED);
    });
    await expect(page.getByText("まだ版がありません", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "「新しい版を出す」を押すと、設計から第 1 版を作ります。出すと、全社のお知らせの一覧に載ります。",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText("まだ雛形がありません。法務の確認が済んだ PDF を置いてください。", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("まだサブプロセッサがありません。", { exact: true })).toBeVisible();
    const dpa = btn(page, "雛形を置く");
    await expect(dpa).toBeEnabled();
    await expect(dpa).not.toHaveAttribute("title", /準備中/);
    await btn(head(page), "新しい版を出す").click();
    const d = dialog(page, "第 1 版を出す");
    await expect(d).toContainText("設計から作った最初の版");
    await btn(d, GO).click();
    await expect.poll(() => m.bodies.publish).toEqual([{ content_hash: HASH_1 }]);
    await expect(vrow(page, "第 1 版")).toContainText("公開中");
    await expect(toast(page, "第 1 版を出しました")).toBeVisible();
  });

  test("K2026-UI-011 読むだけの人：表は読める・書くボタン 5 つは aria-disabled と title・押しても小窓が開かず口は呼ばれない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_READONLY)));
    await expect(vrow(page, "第 7 版")).toContainText("公開中");
    const all = [
      btn(head(page), "新しい版を出す"),
      vrow(page, "第 8 版").getByRole("button"),
      vrow(page, "第 6 版").getByRole("button"),
      btn(page, "サブプロセッサを足す"),
      btn(page, "雛形を置く"),
    ];
    for (const b of all) {
      await disabledWithNote(b);
      await b.click({ force: true });
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(m.calls.filter((c) => !c.startsWith("GET "))).toEqual([]);
  });

  test("K2026-UI-012 読めない：403 は「この権限では見えない」・503 は「もう一度」で 2 回目・401 は運営のログインへ・答えを待つ間は読み込み中", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply | Promise<Reply> = { status: 403, body: FORBIDDEN_A };
    const m = await open(page, baseURL, (x) => void (x.on.read = () => reply));
    await expect(page.locator("h1:visible")).toHaveText("開示資料");
    await expect(page.getByText("この権限では見えない", { exact: true })).toBeVisible();
    await expect(table(page, VERSIONS)).toHaveCount(0);

    reply = { status: 503, body: DOWN };
    await page.reload();
    const retry = page.getByRole("button", { name: /もう一度/ });
    await expect(retry).toBeVisible();
    const before = countDisc(m, GET);
    reply = ok(DISC_A);
    await retry.click();
    await expect(vrow(page, "第 8 版")).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(before + 1);

    reply = hold();
    await page.reload();
    await expect(page.locator('[aria-busy="true"]:visible').first()).toBeVisible();
    await expect(table(page, VERSIONS)).toHaveCount(0);

    reply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    await page.reload();
    await page.waitForURL((u) => `${u.pathname}${u.search}` === "/ops/login?next=%2Fops%2Fdisclosure");
  });
});

test.describe("K-2026 出す・戻す", () => {
  test("K2026-UI-004 出す：確かめの小窓の題と字・口に { content_hash } が 1 回・第 8 版が公開中と「12/27 送付」・第 7 版が前の版・「新しい版を出す」は押せない・知らせ・読み直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await rowPublish(page).click();
    const d = dialog(page, "第 8 版を出す");
    await expect(d).toContainText("できる操作に 2 件を追加");
    await expect(d).toContainText("出すと、全社にお知らせが出ます。取り消せません");
    await btn(d, GO).click();
    await expect.poll(() => m.bodies.publish).toEqual([{ content_hash: HASH_8 }]);
    await expect(d).toHaveCount(0);
    await expect(vrow(page, "第 8 版")).toContainText("公開中");
    await expect(vrow(page, "第 8 版")).toContainText("12/27 送付");
    await expect(vrow(page, "第 7 版")).toContainText("前の版");
    await expectDisabled(btn(head(page), "新しい版を出す"));
    await expect(toast(page, "第 8 版を出しました")).toBeVisible();
    await expect(toast(page, "第 8 版を出しました")).toContainText("全社にお知らせを送りました");
    await expect(flowTable(page)).toContainText("第 8 版を出した");
    await expect.poll(() => countDisc(m, GET)).toBe(1);
  });

  test("K2026-UI-005 2 回押し：答えを待つ間はボタンが押せない形になり、2 回押しても出す口は 1 回。題の帯のボタンでも同じ確かめの小窓。「やめる」は口を呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.publish = () => hold()));
    await btn(head(page), "新しい版を出す").click();
    const d = dialog(page, "第 8 版を出す");
    await btn(d, "やめる").click();
    await expect(d).toHaveCount(0);
    expect(countDisc(m, "POST ")).toBe(0);
    await btn(head(page), "新しい版を出す").click();
    await btn(d, GO).click();
    await expect.poll(() => countDisc(m, "POST /api/v1/ops/disclosure/versions")).toBe(1);
    await expect(d.locator('[aria-busy="true"]')).toHaveCount(1);
    const go = d.getByRole("button", { name: GO });
    await go.click({ force: true });
    await go.click({ force: true });
    // 送っている間のまま（答えは止めてある）で、2 本目が後から届いていない事を、押せない形を見てから数える
    await expect(d.locator('[aria-busy="true"]')).toHaveCount(1);
    await expect.poll(() => countDisc(m, "POST /api/v1/ops/disclosure/versions")).toBe(1);
  });

  test("K2026-UI-006 出す断り：503 と E-DISC-006 は小窓を閉じず文・E-DISC-003 と E-DISC-004 と 403 FORBIDDEN は小窓を閉じ知らせを出して読み直す", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 503, body: DOWN };
    const m = await open(page, baseURL, (x) => void (x.on.publish = () => reply));
    const d = dialog(page, "第 8 版を出す");
    await btn(head(page), "新しい版を出す").click();
    await btn(d, GO).click();
    await expect(d).toContainText("出せませんでした。何も変わっていません。もう一度押してください");
    reply = { status: 409, body: conflict("E-DISC-006", { names: ["Cloudflare"] }) };
    await btn(d, GO).click();
    await expect(d).toContainText(
      "有効になる日が近すぎます。全社に知らせる日から、決まった日数より後の日にしてください",
    );
    await expect(d).toContainText("Cloudflare");
    await expect(d).toBeVisible();
    let reads = 1;
    for (const [r, text] of [
      [{ status: 409, body: conflict("E-DISC-003") }, "公開中の版と同じ中身です。差分があるときだけ新しい版を出せます"],
      [{ status: 409, body: conflict("E-DISC-004") }, "見ていた間に中身が変わりました。読み直してから出してください"],
      [{ status: 403, body: FORBIDDEN_A }, READONLY_NOTE],
    ] as const) {
      reply = r;
      if ((await d.count()) === 0) await btn(head(page), "新しい版を出す").click();
      await btn(d, GO).click();
      await expect(d).toHaveCount(0);
      await expect(toast(page, text).last()).toBeVisible();
      reads += 1;
      await expect.poll(() => countDisc(m, GET)).toBe(reads);
    }
  });

  test("K2026-UI-007 戻す：確かめの題「第 6 版に戻す」・戻す口が第 6 版の id で 1 回・公開中の行「第 6 版の中身に戻した」（第 8 版）・設計と違うので第 9 版の下書きが先頭・知らせ「第 8 版を出しました」", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_NO_DIFF)));
    await rowRevert(page).click();
    const d = dialog(page, "第 6 版に戻す");
    await expect(d).toContainText("覚えた操作の再生を追加");
    await expect(d).toContainText("出すと、全社にお知らせが出ます。取り消せません");
    await btn(d, GO).click();
    await expect.poll(() => countDisc(m, `POST /api/v1/ops/disclosure/versions/${V6}/revert`)).toBe(1);
    expect(m.bodies.revert).toEqual([{}]);
    await expect(d).toHaveCount(0);
    const top = table(page, VERSIONS).getByRole("row").filter({ hasText: "第 6 版の中身に戻した" });
    await expect(top).toContainText("第 8 版");
    await expect(top).toContainText("公開中");
    await expect(vrow(page, "第 9 版")).toContainText("下書き");
    await expect(btn(head(page), "新しい版を出す")).toBeEnabled();
    await expect(toast(page, "第 8 版を出しました")).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(1);
  });

  test("K2026-UI-008 戻す断り：503 は小窓を閉じず文・E-DISC-005 と E-DISC-003 と 404 は小窓を閉じ知らせを出して読み直す", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 503, body: DOWN };
    const m = await open(page, baseURL, (x) => void (x.on.revert = () => reply));
    const d = dialog(page, "第 6 版に戻す");
    await rowRevert(page).click();
    await btn(d, GO).click();
    await expect(d).toContainText("戻せませんでした。何も変わっていません。もう一度押してください");
    await expect(d).toBeVisible();
    let reads = 1;
    for (const [r, text] of [
      [{ status: 409, body: conflict("E-DISC-005") }, "この版はいま公開中です。前の版にだけ戻せます"],
      [{ status: 409, body: conflict("E-DISC-003") }, "公開中の版と同じ中身です。差分があるときだけ新しい版を出せます"],
      [{ status: 404, body: NOT_FOUND_A }, "この版は見つかりません"],
    ] as const) {
      reply = r;
      if ((await d.count()) === 0) await rowRevert(page).click();
      await btn(d, GO).click();
      await expect(d).toHaveCount(0);
      await expect(toast(page, text).last()).toBeVisible();
      reads += 1;
      await expect.poll(() => countDisc(m, GET)).toBe(reads);
    }
  });
});

test.describe("K-2026 サブプロセッサ", () => {
  const fill = async (d: Locator, v: { name: string; purpose: string; region: string; data: string; from: string }) => {
    await d.getByLabel(/^会社\*?$/).fill(v.name);
    await d.getByLabel(/^目的\*?$/).fill(v.purpose);
    await d.getByLabel(/^所在\*?$/).fill(v.region);
    await d.getByLabel(/^扱うデータ\*?$/).fill(v.data);
    await d.getByLabel(/^有効になる日\*?$/).fill(v.from);
  };
  const VALUES = {
    name: NEW_SUB.name,
    purpose: NEW_SUB.purpose,
    region: NEW_SUB.region,
    data: NEW_SUB.data_kinds[0]!,
    from: NEW_SUB.effective_from,
  };

  test("K2026-UI-009 足す：口に 5 欄（data_kinds は 1 個の並び）が 1 回・表に 1 行増え通知が「未通知」・第 8 版の下書き「サブプロセッサに Cloudflare を追加」が出て「新しい版を出す」が押せる・知らせ・読み直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_NO_DIFF)));
    await expectDisabled(btn(head(page), "新しい版を出す"));
    await btn(page, "サブプロセッサを足す").click();
    const d = dialog(page, "サブプロセッサを足す");
    await fill(d, VALUES);
    await btn(d, ADD).click();
    await expect.poll(() => m.bodies.sub).toEqual([NEW_SUB]);
    await expect(d).toHaveCount(0);
    await expect(srow(page, "Cloudflare")).toContainText("2027/2/1");
    await expect(srow(page, "Cloudflare")).toContainText("未通知");
    await expect(vrow(page, "第 8 版")).toContainText("サブプロセッサに Cloudflare を追加");
    await expect(btn(head(page), "新しい版を出す")).toBeEnabled();
    await expect(toast(page, "サブプロセッサを足しました")).toContainText("新しい版を出すと、全社に知らせます");
    await expect.poll(() => countDisc(m, GET)).toBe(1);
  });

  test("K2026-UI-010 日と断り：日の欄の min は今日＋運営が決めた日数・欄が 1 つでも空なら押せない・E-DISC-006 と E-DISC-007 と 503 は小窓を閉じず文・403 は閉じて読み直す", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 409, body: conflict("E-DISC-006") };
    const m = await open(page, baseURL, (x) => void (x.on.sub = () => reply));
    await btn(page, "サブプロセッサを足す").click();
    const d = dialog(page, "サブプロセッサを足す");
    await expect(d.getByLabel(/^有効になる日\*?$/)).toHaveAttribute("min", MIN_EFFECTIVE);
    await expect(d).toContainText("有効になる 30 日前に全社へお知らせします");
    await fill(d, { ...VALUES, region: "" });
    await expectDisabled(btn(d, ADD));
    await fill(d, VALUES);
    await btn(d, ADD).click();
    await expect(d).toContainText(
      "有効になる日が近すぎます。全社に知らせる日から、決まった日数より後の日にしてください",
    );
    reply = { status: 409, body: conflict("E-DISC-007") };
    await btn(d, ADD).click();
    await expect(d).toContainText("同じ名前のサブプロセッサが、もう全社に知らせてあります");
    reply = { status: 503, body: DOWN };
    await btn(d, ADD).click();
    await expect(d).toContainText("足せませんでした。何も変わっていません。もう一度押してください");
    await expect(d).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(1);
    reply = { status: 403, body: FORBIDDEN_A };
    await btn(d, ADD).click();
    await expect(d).toHaveCount(0);
    await expect(toast(page, READONLY_NOTE)).toBeVisible();
    await expect.poll(() => countDisc(m, GET)).toBe(2);
  });

  test("K2026-UI-013 日数と最初の版の前：notice_days 10 なら字が「10 日前」で min は今日＋10 日。まだ何も出していない時は min が無く、字は「最初の版を出すと、全社に知らせます」", async ({
    page,
    baseURL,
  }) => {
    let data: unknown = DISC_DAYS_10;
    await open(page, baseURL, (x) => void (x.on.read = () => ok(data)));
    await expect(
      page.getByText("足す・変えるときは、有効になる 10 日前に全社へお知らせします。", { exact: true }),
    ).toBeVisible();
    await btn(page, "サブプロセッサを足す").click();
    const d = dialog(page, "サブプロセッサを足す");
    await expect(d.getByLabel(/^有効になる日\*?$/)).toHaveAttribute("min", MIN_EFFECTIVE_10);
    await expect(d).toContainText("有効になる 10 日前に全社へお知らせします");
    data = DISC_EMPTY;
    await page.reload();
    await btn(page, "サブプロセッサを足す").click();
    await expect(d.getByLabel(/^有効になる日\*?$/)).not.toHaveAttribute("min", /.+/);
    await expect(d).toContainText("最初の版を出すと、全社に知らせます");
  });
});

test.describe("K-2026 幅と下絵", () => {
  for (const width of [375, 768, 1024, 1440]) {
    test(`K2026-UI-014 幅 ${width}：頁と 3 つの小窓で横のはみ出しが 1 以下・小窓が画面の外に出ない${width === 375 ? "・表は 1 行 1 枚の組" : ""}`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, undefined, width);
      await expect(page.locator("h1:visible")).toHaveText("開示資料");
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
      if (width === 375) {
        await expect(
          page.locator(`ul[aria-label="${VERSIONS}"] .k-f12-rt-card:visible`).filter({ hasText: "第 8 版" }),
        ).toHaveCount(1);
        await expect(page.locator(".k-f12-rt-table tr:visible")).toHaveCount(0);
      }
      const opens: [string, () => Promise<void>][] = [
        ["第 8 版を出す", () => btn(head(page), "新しい版を出す").click()],
        ["第 6 版に戻す", () => page.getByRole("button", { name: "第 6 版 に戻す", exact: true }).click()],
        ["サブプロセッサを足す", () => btn(page, "サブプロセッサを足す").click()],
      ];
      for (const [title, openIt] of opens) {
        await openIt();
        const d = dialog(page, title);
        await expect(d).toBeVisible();
        const box = (await d.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await overflowX(page)).toBeLessThanOrEqual(1);
        await btn(d, "やめる").click();
        await expect(d).toHaveCount(0);
      }
    });
  }

  test("K2026-UI-015 下絵の 12 状態：どれも 200・h1 が 1 つ・ブラウザの誤りが 0・小窓の 6 状態は小窓が 1 つ見える・口は呼ばない。前からの 3 状態の字は変わらない", async ({
    page,
  }) => {
    await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
    const apiCalls: string[] = [];
    await page.route(/\/api\//, (route, req) => {
      apiCalls.push(req.url());
      return route.fulfill({ status: 599, body: "モックは口を呼ばない" });
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    const states: [string, number][] = [
      ["", 0],
      ["no-diff", 0],
      ["empty", 0],
      ["publish-confirm", 1],
      ["revert-confirm", 1],
      ["sub-form", 1],
      ["sub-pending", 0],
      ["readonly", 0],
      ["dpa-form", 1],
      ["dpa-uploading", 1],
      ["dpa-refused", 1],
      ["dpa-pending", 0],
    ];
    for (const [state, dialogs] of states) {
      const path = state ? `${MOCK}?state=${state}` : MOCK;
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await expect(page.locator('[data-mock="v2-ops-disclosure"]'), path).toBeVisible();
      await expect(page.locator("h1:visible"), path).toHaveCount(1);
      await expect(page.getByRole("dialog"), path).toHaveCount(dialogs);
      expect(errors, `${path}：${errors.join(" ／ ")}`).toEqual([]);
    }
    expect(apiCalls).toEqual([]);
    await page.goto(MOCK);
    await expect(vrow(page, "第 8 版")).toContainText("できる操作に決済 2 件を追加");
    await expect(page.getByText("第 2 版", { exact: true })).toBeVisible();
    await expect(btn(page, "雛形を差し替える")).toBeEnabled();
    await expect(btn(page, "雛形を差し替える")).not.toHaveAttribute("title", /準備中/);
    await page.goto(`${MOCK}?state=sub-pending`);
    await expect(table(page, SUBS).getByRole("row").filter({ hasText: "未通知" })).toHaveCount(1);
    await page.goto(`${MOCK}?state=readonly`);
    await disabledWithNote(page.locator(".k-page-head").getByRole("button", { name: "新しい版を出す", exact: true }));
  });

  // K2026-UI-016 は人が確かめる行（見た目）。機械では決めない（11_tickets/K-2026.md の judge-skip）
  test.skip("K2026-UI-016 人が確かめる：下絵の足した 5 状態と本物の頁を、決める人が 375 と 1440 で見る", () =>
    undefined);
});
