// K-2026「運営が開示資料の版を読む・下書きを入れる・版を出す・前の版に戻す・サブプロセッサを足す（/ops/disclosure）」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ops-disclosure（前からの 3 状態と、この葉が足す 5 状態）。部品は features/V2/ops-disclosure（下絵も同じ部品で描く）。
//   口は網の手前で差し替える（ops-mock.ts → ops-disclosure-mock.ts の順）。今は ops-disclosure-mock.ts の DISC_NOW に止める（page.clock）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-2026.md の行の表と 1 対 1。
//   画面に見えた物から裏の終わりを推さない：書いた後の形は、口に届いた体（bodies）と口の答えで置き換わった行で見る
import { expect, test, type Locator, type Page } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import {
  DISC_A,
  DISC_EMPTY,
  DISC_NO_DRAFT,
  DISC_NOW,
  DISC_PUBLISHED,
  DISC_PATH,
  DISC_READONLY,
  DOWN,
  DRAFT_BODY,
  FORBIDDEN_A,
  MIN_EFFECTIVE,
  NEW_DRAFT,
  NEW_SUB,
  STEP_UP,
  V6,
  V8,
  conflict,
  countDisc,
  hold,
  mockDisclosure,
  type DiscMock,
  type Reply,
} from "./ops-disclosure-mock";

const READONLY_NOTE = "「お知らせ」ができる運営の人だけが変えられます";
const STEP_UP_REASON = "開示資料を全社に出す前に、本人か確かめます";
const GO = "本人確認をして出す";
const ADD = "本人確認をして足す";
const SAVE = "下書きを保存";
const MOCK = "/dev/mock/v2/v2-ops-disclosure";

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
/** 版の表の行（広い幅の表の行だけ） */
const vrow = (page: Page, version: string) =>
  page.locator(".k-f12-rt-table tr:visible").filter({ hasText: version }).first();
const srow = (page: Page, name: string) => page.locator(".k-f12-rt-table tr:visible").filter({ hasText: name }).first();
const dialog = (page: Page, title: string) =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const toast = (page: Page, text: string) => page.locator(".k-toast").filter({ hasText: text });
const stepUp = (page: Page) => page.getByRole("dialog").filter({ hasText: STEP_UP_REASON });
const disabledWithNote = async (b: Locator) => {
  await expect(b).toHaveAttribute("aria-disabled", "true");
  await expect(b).toHaveAttribute("title", READONLY_NOTE);
};

test.describe("K-2026 読む", () => {
  test("K2026-UI-001 下書きつき：h1 が 1 つ・版 3 行（下書き 未送付／公開中／前の版）・2 つのボタンが押せる・流れに「いま」・サブプロセッサ 6 行・読む口は 1 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await expect(page.locator("h1:visible")).toHaveCount(1);
    await expect(page.locator("h1:visible")).toHaveText("開示資料");
    await expect(vrow(page, "第 8 版")).toContainText("下書き");
    await expect(vrow(page, "第 8 版")).toContainText("未送付");
    await expect(vrow(page, "第 8 版")).toContainText("12/26 11:40");
    await expect(vrow(page, "第 8 版")).toContainText("できる操作に決済 2 件を追加");
    await expect(vrow(page, "第 7 版")).toContainText("公開中");
    await expect(vrow(page, "第 7 版")).toContainText("12/16 送付");
    await expect(vrow(page, "第 6 版")).toContainText("前の版");
    await expect(btn(head(page), "新しい版を出す")).toBeEnabled();
    await expect(btn(head(page), "下書きを直す")).toBeEnabled();
    await expect(btn(head(page), "下書きを入れる")).toHaveCount(0);
    const flow = page.locator(".k-f12-rt-table:visible").filter({ hasText: "中身を見て出す" });
    await expect(flow).toContainText("第 8 版の下書きを入れた");
    await expect(flow).toContainText("いま");
    await expect(flow).toContainText("待ち");
    for (const name of ["Railway", "Resend", "Supabase", "Vercel", "Anthropic／OpenAI／Google", "Stripe"])
      await expect(srow(page, name)).toBeVisible();
    await expect(srow(page, "Supabase")).toContainText("2026/7/1");
    await expect(srow(page, "Supabase")).toContainText("済");
    await expect(srow(page, "Stripe")).toContainText("12/16 通知");
    await expect.poll(() => countDisc(m, "GET /api/v1/ops/disclosure")).toBe(1);
  });

  test("K2026-UI-002 下書き無し：「新しい版を出す」は disabled・Callout の字・「下書きを入れる」が押せる", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL, (m) => void (m.on.read = () => ok(DISC_NO_DRAFT)));
    await expect(btn(head(page), "新しい版を出す")).toBeDisabled();
    await expect(
      page.getByText("下書きがありません。「下書きを入れる」から、変えた所の文を入れると新しい版を出せます。", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(btn(head(page), "下書きを入れる")).toBeEnabled();
    await expect(page.locator(".k-f12-rt-table:visible").filter({ hasText: "全社にお知らせを送った" })).toContainText(
      "第 7 版を出した",
    );
  });

  test("K2026-UI-003 まだ何も無い：3 つの空の字・「雛形を置く」は準備中の形", async ({ page, baseURL }) => {
    await open(page, baseURL, (m) => void (m.on.read = () => ok(DISC_EMPTY)));
    await expect(page.getByText("まだ版がありません", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "「下書きを入れる」から第 1 版の文を入れ、「新しい版を出す」で出します。出すと全社にお知らせが出ます。",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByText("まだ雛形がありません。法務の確認が済んだ PDF を置いてください。", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("まだサブプロセッサがありません。", { exact: true })).toBeVisible();
    const dpa = btn(page, "雛形を置く");
    await expect(dpa).toHaveAttribute("aria-disabled", "true");
    await expect(dpa).toHaveAttribute("title", "雛形を置く（準備中）");
    await expect(btn(head(page), "新しい版を出す")).toBeDisabled();
  });

  test("K2026-UI-014 読むだけの人：表は読める・書くボタン 5 つは aria-disabled と title・押しても小窓が開かず口は呼ばれない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_READONLY)));
    await expect(vrow(page, "第 7 版")).toContainText("公開中");
    const all = [
      btn(head(page), "下書きを直す"),
      btn(head(page), "新しい版を出す"),
      vrow(page, "第 8 版").getByRole("button"),
      vrow(page, "第 6 版").getByRole("button"),
      btn(page, "サブプロセッサを足す"),
    ];
    for (const b of all) {
      await disabledWithNote(b);
      await b.click({ force: true });
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(m.calls.filter((c) => !c.startsWith("GET "))).toEqual([]);
  });

  test("K2026-UI-015 読めない：403 は「この権限では見えない」・503 は「もう一度」で 2 回目・401 は運営のログインへ・答えを待つ間は読み込み中", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply | Promise<Reply> = { status: 403, body: FORBIDDEN_A };
    const m = await open(page, baseURL, (x) => void (x.on.read = () => reply));
    await expect(page.locator("h1:visible")).toHaveText("開示資料");
    await expect(page.getByText("この権限では見えない", { exact: true })).toBeVisible();
    await expect(page.locator(".k-f12-rt-table:visible")).toHaveCount(0);

    reply = { status: 503, body: DOWN };
    await page.reload();
    const retry = page.getByRole("button", { name: /もう一度/ });
    await expect(retry).toBeVisible();
    const before = countDisc(m, "GET /api/v1/ops/disclosure");
    reply = ok(DISC_A);
    await retry.click();
    await expect(vrow(page, "第 8 版")).toBeVisible();
    expect(countDisc(m, "GET /api/v1/ops/disclosure")).toBe(before + 1);

    reply = hold();
    await page.reload();
    await expect(page.locator('[aria-busy="true"]:visible').first()).toBeVisible();
    await expect(vrow(page, "第 8 版")).toHaveCount(0);

    reply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    await page.reload();
    await page.waitForURL((u) => `${u.pathname}${u.search}` === "/ops/login?next=%2Fops%2Fdisclosure");
  });
});

test.describe("K-2026 下書き", () => {
  test("K2026-UI-004 下書きを入れる：口に { summary, body, rev: 0 } が 1 回・小窓が閉じ、先頭に下書きの行・「新しい版を出す」が押せる・知らせ・読み直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_NO_DRAFT)));
    await btn(head(page), "下書きを入れる").click();
    const d = dialog(page, "新しい版の下書き");
    await d.getByLabel(/^何が変わった\*?$/).fill(NEW_DRAFT.summary);
    await d.getByLabel(/^文\*?$/).fill(NEW_DRAFT.body);
    await btn(d, SAVE).click();
    await expect.poll(() => m.bodies.draft).toEqual([{ ...NEW_DRAFT, rev: 0 }]);
    await expect(d).toHaveCount(0);
    await expect(vrow(page, "第 8 版")).toContainText(NEW_DRAFT.summary);
    await expect(vrow(page, "第 8 版")).toContainText("下書き");
    await expect(btn(head(page), "新しい版を出す")).toBeEnabled();
    await expect(btn(head(page), "下書きを直す")).toBeVisible();
    await expect(toast(page, "下書きを保存しました")).toBeVisible();
    expect(countDisc(m, "GET /api/v1/ops/disclosure")).toBe(1);
  });

  test("K2026-UI-005 欄：空・空白だけは「下書きを保存」が disabled・「下書きを直す」は今の字が入っている・書き替えて「やめる」→ 開き直すと保存してある字・口は呼ばれない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await btn(head(page), "下書きを直す").click();
    const d = dialog(page, "新しい版の下書き");
    const summary = d.getByLabel(/^何が変わった\*?$/);
    const body = d.getByLabel(/^文\*?$/);
    await expect(summary).toHaveValue("できる操作に決済 2 件を追加");
    await expect(body).toHaveValue(DRAFT_BODY);
    await summary.fill("");
    await expect(btn(d, SAVE)).toBeDisabled();
    await summary.fill("　 ");
    await expect(btn(d, SAVE)).toBeDisabled();
    await summary.fill("書きかけ");
    await body.fill(" \n ");
    await expect(btn(d, SAVE)).toBeDisabled();
    await btn(d, "やめる").click();
    await expect(d).toHaveCount(0);
    await btn(head(page), "下書きを直す").click();
    await expect(summary).toHaveValue("できる操作に決済 2 件を追加");
    await expect(body).toHaveValue(DRAFT_BODY);
    expect(countDisc(m, "PUT ")).toBe(0);
  });

  test("K2026-UI-006 保存の断り：E-DISC-003 は欄の下に文・503 は小窓を閉じず文・E-DISC-004 は小窓を閉じ知らせを出して読み直す", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 409, body: conflict("E-DISC-003") };
    const m = await open(page, baseURL, (x) => void (x.on.draft = () => reply));
    await btn(head(page), "下書きを直す").click();
    const d = dialog(page, "新しい版の下書き");
    await d.getByLabel(/^文\*?$/).fill("公開中と同じ文");
    await btn(d, SAVE).click();
    await expect(d).toContainText("公開中の版と同じ中身です。変えた所があるときだけ新しい版を出せます");
    reply = { status: 503, body: DOWN };
    await btn(d, SAVE).click();
    await expect(d).toContainText("保存できませんでした。何も変わっていません。もう一度押してください");
    await expect(d).toBeVisible();
    reply = { status: 409, body: conflict("E-DISC-004", { by_name: "佐野 美咲", at: "2026-12-27T02:50:00Z" }) };
    await btn(d, SAVE).click();
    await expect(d).toHaveCount(0);
    await expect(toast(page, "ほかの運営の人が先に下書きを変えました")).toBeVisible();
    await expect.poll(() => countDisc(m, "GET /api/v1/ops/disclosure")).toBe(2);
    await expect.poll(() => m.bodies.draft?.length).toBe(3);
    expect((m.bodies.draft?.[0] as { rev: number }).rev).toBe(2);
  });
});

test.describe("K-2026 出す・戻す", () => {
  test("K2026-UI-007 出す：確かめの小窓の題と字・口に { rev } が 1 回・第 8 版が公開中と「12/27 送付」・第 7 版が前の版・「新しい版を出す」は disabled・知らせ", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await vrow(page, "第 8 版").getByRole("button", { name: "第 8 版 を出す（全社にお知らせ）", exact: true }).click();
    const d = dialog(page, "第 8 版を出す");
    await expect(d).toContainText("できる操作に決済 2 件を追加");
    await expect(d).toContainText("出すと、全社にお知らせが出ます。取り消せません");
    await btn(d, GO).click();
    await expect.poll(() => m.bodies.publish).toEqual([{ rev: 2 }]);
    expect(m.calls).toContain(`POST /api/v1/ops/disclosure/versions/${V8}/publish`);
    await expect(d).toHaveCount(0);
    await expect(vrow(page, "第 8 版")).toContainText("公開中");
    await expect(vrow(page, "第 8 版")).toContainText("12/27 送付");
    await expect(vrow(page, "第 7 版")).toContainText("前の版");
    await expect(btn(head(page), "新しい版を出す")).toBeDisabled();
    await expect(toast(page, "第 8 版を出しました")).toBeVisible();
    expect(countDisc(m, "GET /api/v1/ops/disclosure")).toBe(1);
  });

  test("K2026-UI-008 本人確認：403 STEP_UP_REQUIRED → やめると出す口は 1 回・確かめの小窓は開いたまま・下書きのまま。取り直しが通ると同じ体でもう 1 回だけ送り公開中になる", async ({
    page,
    baseURL,
  }) => {
    let n = 0;
    const m = await open(
      page,
      baseURL,
      (x) => void (x.on.publish = () => (++n === 1 ? { status: 403, body: STEP_UP } : ok(DISC_PUBLISHED))),
    );
    const d = dialog(page, "第 8 版を出す");
    await btn(head(page), "新しい版を出す").click();
    await btn(d, GO).click();
    await expect(stepUp(page)).toBeVisible();
    await stepUp(page).getByRole("button", { name: "やめる", exact: true }).click();
    await expect(stepUp(page)).toHaveCount(0);
    await expect(d).toBeVisible();
    expect(countDisc(m, "POST /api/v1/ops/disclosure/versions/")).toBe(1);
    await btn(d, "やめる").click();
    await expect(vrow(page, "第 8 版")).toContainText("下書き");

    // 開き直して、通る道（1 回目 403 → 取り直し → 同じ体で 2 回目）
    n = 0;
    m.bodies.publish = [];
    await page.reload();
    await btn(head(page), "新しい版を出す").click();
    await btn(d, GO).click();
    await stepUp(page).getByRole("button", { name: "パスキーで確かめる", exact: true }).click();
    await expect.poll(() => m.bodies.publish).toEqual([{ rev: 2 }, { rev: 2 }]);
    await expect(d).toHaveCount(0);
    await expect(vrow(page, "第 8 版")).toContainText("公開中");
    await expect.poll(() => countDisc(m, "POST /api/v1/auth/step-up")).toBeGreaterThanOrEqual(1);
  });

  test("K2026-UI-009 2 回押し：答えを待つ間に 2 回押しても出す口は 1 回・ボタンは待つ間押せない。題の帯のボタンでも同じ確かめの小窓", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.publish = () => hold()));
    await btn(head(page), "新しい版を出す").click();
    const d = dialog(page, "第 8 版を出す");
    await expect(d).toBeVisible();
    await btn(d, GO).click();
    await expect.poll(() => countDisc(m, "POST /api/v1/ops/disclosure/versions/")).toBe(1);
    await expect(d.locator('[aria-busy="true"]')).toHaveCount(1);
    await d.getByRole("button", { name: GO }).click({ force: true });
    await d.getByRole("button", { name: GO }).click({ force: true });
    expect(countDisc(m, "POST /api/v1/ops/disclosure/versions/")).toBe(1);
  });

  test("K2026-UI-010 出す断り：E-DISC-005 と 404 と 403 FORBIDDEN は小窓を閉じ知らせを出して読み直す・503 は小窓を閉じず文", async ({
    page,
    baseURL,
  }) => {
    let reply: Reply = { status: 503, body: DOWN };
    const m = await open(page, baseURL, (x) => void (x.on.publish = () => reply));
    const d = dialog(page, "第 8 版を出す");
    await btn(head(page), "新しい版を出す").click();
    await btn(d, GO).click();
    await expect(d).toContainText("出せませんでした。何も変わっていません。もう一度押してください");
    await expect(d).toBeVisible();
    let reads = 1;
    for (const [r, text] of [
      [{ status: 409, body: conflict("E-DISC-005") }, "この版はもう出してあります"],
      [{ status: 404, body: { error: "not_found", code: "NOT_FOUND" } }, "この版はもう出してあります"],
      [{ status: 403, body: FORBIDDEN_A }, READONLY_NOTE],
    ] as const) {
      reply = r;
      if ((await d.count()) === 0) await btn(head(page), "新しい版を出す").click();
      await btn(d, GO).click();
      await expect(d).toHaveCount(0);
      await expect(toast(page, text).last()).toBeVisible();
      reads += 1;
      await expect.poll(() => countDisc(m, "GET /api/v1/ops/disclosure")).toBe(reads);
    }
  });

  test("K2026-UI-011 戻す：確かめの題「第 6 版に戻す」・戻す口が第 6 版の id で 1 回・先頭に公開中の行「第 6 版の中身に戻した」・知らせ", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL, (x) => void (x.on.read = () => ok(DISC_NO_DRAFT)));
    await vrow(page, "第 6 版").getByRole("button", { name: "第 6 版 に戻す", exact: true }).click();
    const d = dialog(page, "第 6 版に戻す");
    await expect(d).toContainText("出すと、全社にお知らせが出ます。取り消せません");
    await btn(d, GO).click();
    await expect.poll(() => countDisc(m, `POST /api/v1/ops/disclosure/versions/${V6}/revert`)).toBe(1);
    expect(m.bodies.revert).toEqual([{}]);
    await expect(d).toHaveCount(0);
    const top = page.locator(".k-f12-rt-table tr:visible").filter({ hasText: "第 6 版の中身に戻した" });
    await expect(top).toContainText("第 8 版");
    await expect(top).toContainText("公開中");
    await expect(toast(page, "第 6 版の中身に戻しました")).toBeVisible();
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

  test("K2026-UI-012 足す：口に 5 欄（data_kinds は 1 個の並び）が 1 回・表に 1 行増え通知が「12/27 通知」・知らせ", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await btn(page, "サブプロセッサを足す").click();
    const d = dialog(page, "サブプロセッサを足す");
    await fill(d, VALUES);
    await btn(d, ADD).click();
    await expect.poll(() => m.bodies.sub).toEqual([NEW_SUB]);
    await expect(d).toHaveCount(0);
    await expect(srow(page, "Cloudflare")).toContainText("2027/2/1");
    await expect(srow(page, "Cloudflare")).toContainText("12/27 通知");
    await expect(toast(page, "サブプロセッサを足しました")).toBeVisible();
    expect(countDisc(m, "GET /api/v1/ops/disclosure")).toBe(1);
  });

  test("K2026-UI-013 日と断り：日の欄の min は今日＋30 日・欄が 1 つでも空なら押せない・E-DISC-006 と E-DISC-007 は小窓を閉じず欄の下に文", async ({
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
    await expect(btn(d, ADD)).toBeDisabled();
    await fill(d, VALUES);
    await btn(d, ADD).click();
    await expect(d).toContainText("有効になる日は、今日から 30 日より後の日にしてください");
    reply = { status: 409, body: conflict("E-DISC-007") };
    await btn(d, ADD).click();
    await expect(d).toContainText("同じ名前のサブプロセッサがもうあります");
    await expect(d).toBeVisible();
    expect(countDisc(m, "GET /api/v1/ops/disclosure")).toBe(1);
  });
});

test.describe("K-2026 幅と下絵", () => {
  for (const width of [375, 768, 1024, 1440]) {
    test(`K2026-UI-016 幅 ${width}：頁と 3 つの小窓で横のはみ出しが 1 以下・小窓が画面の外に出ない${width === 375 ? "・表は 1 行 1 枚の組" : ""}`, async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, undefined, width);
      await expect(page.locator("h1:visible")).toHaveText("開示資料");
      expect(await overflowX(page)).toBeLessThanOrEqual(1);
      if (width === 375) {
        await expect(page.locator(".k-f12-rt-card:visible").filter({ hasText: "第 8 版" })).toHaveCount(1);
        await expect(page.locator(".k-f12-rt-table tr:visible")).toHaveCount(0);
      }
      const opens: [string, () => Promise<void>][] = [
        ["新しい版の下書き", () => btn(head(page), "下書きを直す").click()],
        ["第 8 版を出す", () => btn(head(page), "新しい版を出す").click()],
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

  test("K2026-UI-017 下絵の 8 状態：どれも 200・h1 が 1 つ・ブラウザの誤りが 0・小窓の 4 状態は小窓が 1 つ見える・口は呼ばない", async ({
    page,
  }) => {
    await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
    await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    const states: [string, number][] = [
      ["", 0],
      ["no-diff", 0],
      ["empty", 0],
      ["draft-form", 1],
      ["publish-confirm", 1],
      ["revert-confirm", 1],
      ["sub-form", 1],
      ["readonly", 0],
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
    await page.goto(`${MOCK}?state=readonly`);
    await disabledWithNote(page.locator(".k-page-head").getByRole("button", { name: "新しい版を出す", exact: true }));
  });

  // K2026-UI-018 は人が確かめる行（見た目）。機械では決めない（11_tickets/K-2026.md の judge-skip）
  test.skip("K2026-UI-018 人が確かめる：下絵の足した 5 状態と本物の頁を、決める人が 375 と 1440 で見る", () => undefined);
});
