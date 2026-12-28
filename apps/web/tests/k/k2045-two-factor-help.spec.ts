// K-2045「2 段階認証で入れなくなった時の道」の画面の試験（実 Chrome）。
//   ログイン（/login）：リカバリーコード → それも無い → 運営に問い合わせる → 受け付けた。運営（/ops/support）：①登録のメールの番号 ②会社への確かめ → 理由 → 本人確認 → 外す・断る・要る確かめの設定。
//   正の絵：/dev/mock/f1 の login-help*・/dev/mock/f12-ops2 の oq-2fa-*。口は網の手前で差し替える（口の振る舞いは F1/recovery-help.test.ts・F12/ops-recovery.test.ts が本物の DB で見る）。
//   行 ID は 11_tickets/K-2045.md の表と 1 対 1。数は待つ形（expect.poll・K-1357）、答えは前の頼みが着いてから替える（K-1353）
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import type { TwoFactorHelp } from "../../features/F12/ops2/recovery-shape";
import { expectDisabled } from "../_lib/hydrated";
import { overflowX } from "./f12-mock-kit";
import { detailOf, INBOX_A, ME, mockInbox, SANO } from "./ops-inbox-mock";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { AUTH_PAIRS, MATCH_WIDTHS, matchMock } from "./stage2-match";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

type Reply = { status: number; body: unknown };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}): Reply => ({
  status,
  body: { code, message, ...extra },
});
const answer = (route: Route, r: Reply) =>
  route.fulfill({ status: r.status, headers: CORS, contentType: "application/json", body: JSON.stringify(r.body) });

// ---------------------------------------------------------------- ログイン
const BOX = '[data-part="auth-box"]';
const PENDING = "tf-k2045";
const NOTE = "スマホを機種変更して、認証アプリが開けなくなりました。コードを書いた紙も見つかりません";
const accepted = (): Reply => ({ status: 201, body: { data: { ok: true } } });
const EXPIRED = "時間が過ぎました。最初からログインし直してください";

interface LoginMock {
  /** 運営への問い合わせの口に来た体 */
  helps: unknown[];
  on: { help: () => Reply; verify: () => Reply };
}
async function mockLogin(page: Page): Promise<LoginMock> {
  const m: LoginMock = { helps: [], on: { help: accepted, verify: () => fail(401, "E-AUTH-004", "コードが違います") } };
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS, body: "" });
    if (p === "/api/v1/auth/sign-in")
      return answer(route, { status: 201, body: { data: { token: null, two_factor: true, pending: PENDING } } });
    if (p === "/api/v1/auth/two-factor/verify") return answer(route, m.on.verify());
    if (p === "/api/v1/auth/recovery/help") {
      m.helps.push(req.postDataJSON() as unknown);
      return answer(route, m.on.help());
    }
    if (p === "/api/v1/auth/service-status")
      return answer(route, { status: 200, body: { data: { incidents: [], maintenance: null } } });
    if (p === "/api/auth/get-session") return answer(route, { status: 200, body: { session: null, user: null } });
    return answer(route, fail(404, "NOT_FOUND", "無い"));
  });
  return m;
}
const box = (page: Page) => page.locator(BOX);
const h1 = (page: Page) => page.locator(`${BOX} h1`);
const inBox = (page: Page, name: string) => box(page).getByRole("button", { name, exact: true });
const askOps = (page: Page) => box(page).locator('[data-act="ask-ops"]');

async function toCode(page: Page, width = 1440): Promise<LoginMock> {
  const m = await mockLogin(page);
  await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
  expect((await page.goto("/login"))?.status()).toBe(200);
  await page.getByRole("textbox", { name: "メールアドレス" }).fill("sakura@example.com");
  await page.getByLabel("パスワード", { exact: true }).fill("correct-horse-battery-1");
  await inBox(page, "次へ").click();
  await expect(h1(page)).toHaveText("確認のコード");
  return m;
}
async function toHelp(page: Page, width = 1440): Promise<LoginMock> {
  const m = await toCode(page, width);
  await inBox(page, "リカバリーコードで入る").click();
  await expect(h1(page)).toHaveText("リカバリーコードで入る");
  await inBox(page, "リカバリーコードも無い").click();
  await expect(h1(page)).toHaveText("運営に問い合わせる");
  return m;
}

test.describe("K-2045 ログイン：リカバリーコードも無い時", () => {
  test("K2045-UI-001 確認のコード →「リカバリーコードで入る」→「リカバリーコードも無い」→ 問い合わせの欄 → 送る：口に { pending, note } が 1 回・「問い合わせを受け付けました」。管理者に頼む道はどこにも出ない。戻るとログインの最初から", async ({
    page,
  }) => {
    const m = await toCode(page);
    await expect(inBox(page, "リカバリーコードも無い")).toHaveCount(0);
    await inBox(page, "リカバリーコードで入る").click();
    await expect(box(page)).not.toContainText("再設定を頼む");
    await inBox(page, "リカバリーコードも無い").click();
    await expect(h1(page)).toHaveText("運営に問い合わせる");
    await box(page).locator('textarea[name="note"]').fill(`  ${NOTE}  `);
    await askOps(page).click();
    await expect(h1(page)).toHaveText("問い合わせを受け付けました");
    await expect.poll(() => m.helps).toEqual([{ pending: PENDING, note: NOTE }]);
    await inBox(page, "ログインの画面に戻る").click();
    await expect(h1(page)).toHaveText("ログイン");
    await expect(page.getByLabel("パスワード", { exact: true })).toHaveValue("");
  });

  test("K2045-UI-002 何も書かなくても送れる（体は { pending } だけ）。続けて 2 回押しても口は 1 回", async ({
    page,
  }) => {
    const m = await toHelp(page);
    await askOps(page).dblclick();
    await expect(h1(page)).toHaveText("問い合わせを受け付けました");
    await expect.poll(() => m.helps).toEqual([{ pending: PENDING }]);
  });

  test("K2045-UI-003 送れない（500）：受け付けたとは出さず、赤の文が出て書いた文は残る。もう一度押すと送れる", async ({
    page,
  }) => {
    const m = await toHelp(page);
    m.on.help = () => fail(500, "E-PAGE-003", "落ちています");
    const note = box(page).locator('textarea[name="note"]');
    await note.fill(NOTE);
    await askOps(page).click();
    await expect(box(page).getByRole("alert")).toBeVisible();
    await expect(h1(page)).toHaveText("運営に問い合わせる");
    await expect(note).toHaveValue(NOTE);
    await expect.poll(() => m.helps.length).toBe(1);
    m.on.help = accepted;
    await askOps(page).click();
    await expect(h1(page)).toHaveText("問い合わせを受け付けました");
    await expect.poll(() => m.helps.length).toBe(2);
  });

  test("K2045-UI-004 待ちの印が切れた（401・E-AUTH-013）：「最初からログインし直す」に替わり、問い合わせの道は出ない（だれの分か分からないため）", async ({
    page,
  }) => {
    const m = await toHelp(page);
    m.on.help = () => fail(401, "E-AUTH-013", EXPIRED);
    await askOps(page).click();
    await expect(box(page).getByRole("alert")).toHaveText(EXPIRED);
    await expect(inBox(page, "最初からログインし直す")).toBeVisible();
    await expect(inBox(page, "リカバリーコードも無い")).toHaveCount(0);
    await expect.poll(() => m.helps.length).toBe(1);
  });

  test("K2045-UI-005 送りすぎ（429）：待つ秒の文が出て送るボタンは押せない。その間も戻ってリカバリーコードでは入れる", async ({
    page,
  }) => {
    const m = await toHelp(page);
    m.on.help = () => fail(429, "RATE_LIMITED", "回数の上限です", { retry_after_sec: 42 });
    await askOps(page).click();
    await expect(box(page).getByRole("alert")).toContainText("42秒");
    await expectDisabled(askOps(page));
    await expect.poll(() => m.helps.length).toBe(1);
    await box(page).getByRole("button", { name: "← リカバリーコードで入る" }).click();
    await expect(h1(page)).toHaveText("リカバリーコードで入る");
    await expect(inBox(page, "入る")).toBeEnabled();
  });

  for (const w of [320, 375, 430, 1280])
    test(`K2045-UI-006 幅 ${w}：リカバリーコード・問い合わせ・受け付けた の 3 つの画面で横にはみ出さない`, async ({
      page,
    }) => {
      await toHelp(page, w);
      expect(await overflowX(page), "問い合わせの欄").toBeLessThanOrEqual(0);
      await box(page).getByRole("button", { name: "← リカバリーコードで入る" }).click();
      await expect(h1(page)).toHaveText("リカバリーコードで入る");
      expect(await overflowX(page), "リカバリーコード").toBeLessThanOrEqual(0);
      await inBox(page, "リカバリーコードも無い").click();
      await askOps(page).click();
      await expect(h1(page)).toHaveText("問い合わせを受け付けました");
      expect(await overflowX(page), "受け付けた").toBeLessThanOrEqual(0);
    });

  const LOGIN_PAIRS: FidelityPair[] = [
    ...AUTH_PAIRS,
    {
      name: "note-area",
      role: "note-area",
      canvas: `${BOX} textarea`,
      app: `${BOX} textarea`,
      props: ["width", "height", "x", "y"],
    },
    {
      name: "steps",
      role: "steps",
      canvas: `${BOX} .k-help-steps li`,
      app: `${BOX} .k-help-steps li`,
      props: ["width", "height", "x", "y", "texts"],
    },
  ];
  const STATES: [string, (page: Page) => Promise<void>, string[]][] = [
    [
      "login-help",
      async (page) => {
        await toHelp(page, page.viewportSize()!.width);
        await box(page).locator('textarea[name="note"]').fill(NOTE);
      },
      [],
    ],
    [
      "login-help-error",
      async (page) => {
        const m = await toHelp(page, page.viewportSize()!.width);
        m.on.help = () => fail(429, "RATE_LIMITED", "回数の上限です", { retry_after_sec: 42 });
        await askOps(page).click();
        await expect(box(page).getByRole("alert")).toContainText("42秒");
      },
      ["primary:opacity"],
    ],
    [
      "login-help-sent",
      async (page) => {
        await toHelp(page, page.viewportSize()!.width);
        await askOps(page).click();
        await expect(h1(page)).toHaveText("問い合わせを受け付けました");
      },
      [],
    ],
  ];
  for (const [id, drive, skip] of STATES)
    for (const w of MATCH_WIDTHS)
      test(`K2045-UI-007 ${id} 幅 ${w}：本番の画面がモック /dev/mock/f1/${id} と同じ`, async ({ browser }) => {
        const { bad } = await matchMock(browser, id, w, drive, { pairs: LOGIN_PAIRS, skip, blur: true });
        expect(bad, bad.join("\n")).toEqual([]);
      });
});

// ---------------------------------------------------------------- 運営の受信箱
const ID = INBOX_A[0]!.id;
const ADMIN = { id: "a1", kind: "admin", name: "湊 一郎", email: "ichiro@example.com" } as const;
const REASON = "機種変更で認証アプリが使えず、リカバリーコードも無いため";
const CONTACT_NOTE = "登録の電話にかけ、本人の頼みで、スマホの機種変更が理由だと確かめた";
const BEFORE: TwoFactorHelp = {
  state: "open",
  requested_at: "2026-12-28T00:40:00Z",
  person: { name: "湊 さくら", email: "sakura@example.com", workspaces: ["合同会社ミナト企画"] },
  can_reset: true,
  can_settings: true,
  code: { required: true, state: "none", sent_at: null, checked_at: null, tries_left: 5 },
  contact: { required: true, candidates: [ADMIN], done: null },
  ready: false,
  closed: null,
};
const SENT: TwoFactorHelp = {
  ...BEFORE,
  code: { ...BEFORE.code, state: "sent", sent_at: "2026-12-28T00:52:00Z" },
};
const CODE_OK: TwoFactorHelp = {
  ...SENT,
  code: { ...SENT.code, state: "ok", checked_at: "2026-12-28T01:10:00Z" },
};
const READY: TwoFactorHelp = {
  ...CODE_OK,
  contact: {
    ...BEFORE.contact,
    done: {
      kind: "admin",
      name: ADMIN.name,
      method: "phone",
      note: CONTACT_NOTE,
      at: "2026-12-28T01:18:00Z",
      by_name: "高本",
    },
  },
  ready: true,
};
const DONE: TwoFactorHelp = {
  ...READY,
  state: "reset",
  closed: { at: "2026-12-28T01:22:00Z", by_name: "高本", reason: REASON },
};
const REFUSED: TwoFactorHelp = {
  ...BEFORE,
  state: "refused",
  code: { ...BEFORE.code, state: "locked", sent_at: "2026-12-28T00:52:00Z", tries_left: 0 },
  closed: {
    at: "2026-12-28T02:05:00Z",
    by_name: "高本",
    reason: "番号が合わず、会社の管理者も本人の頼みではないと答えたため",
  },
};

type StepKey = "code" | "check" | "contact" | "reset" | "refuse" | "settings";
interface RecoveryMock {
  /** 今の様子（1 件の読み直しもこれを返す） */
  help: TwoFactorHelp;
  sent: Record<StepKey, unknown[]>;
  stepUps: number;
  on: Record<StepKey, () => Reply>;
}
const STEP_OF: Record<string, StepKey> = {
  code: "code",
  "code/check": "check",
  contact: "contact",
  reset: "reset",
  refuse: "refuse",
};

async function openHelp(
  page: Page,
  baseURL: string | undefined,
  first: TwoFactorHelp = BEFORE,
  o: { width?: number; owner?: { member_id: string; name: string } } = {},
): Promise<RecoveryMock> {
  const to = (next: TwoFactorHelp) => (): Reply => {
    m.help = next;
    return { status: 201, body: { data: { ...next, mail_failed: false } } };
  };
  const m: RecoveryMock = {
    help: first,
    sent: { code: [], check: [], contact: [], reset: [], refuse: [], settings: [] },
    stepUps: 0,
    on: {
      code: to(SENT),
      check: to(CODE_OK),
      contact: to(READY),
      reset: to(DONE),
      refuse: to(REFUSED),
      settings: () => ({ status: 200, body: { data: { code_required: true, contact_required: false } } }),
    },
  };
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: {
      data: shellOf({
        operator: { member_id: ME, caps: ["inquiry", "ops_people"] },
        inbox: { unassigned: 2, mine: 3, waiting: 4, later: 1 },
      }),
    },
  });
  const inbox = await mockInbox(page);
  inbox.on.one = () => {
    const d = detailOf({
      title: "2 段階認証で入れなくなった",
      workspace: { ...INBOX_A[0]!.workspace, name: "合同会社ミナト企画" },
      created_at: "2026-12-28T00:40:00Z",
      last_message_at: "2026-12-28T00:40:00Z",
      ...(o.owner ? { owner: o.owner } : {}),
    });
    const messages = [{ ...d.messages[0]!, body: NOTE, created_at: "2026-12-28T00:40:00Z" }];
    return { status: 200, body: { data: { ...d, context: null, messages, two_factor_help: m.help } } };
  };
  await page.route(/\/api\/v1\/ops\/inquiries\/[^/]+\/recovery\//, async (route: Route, req: Request) => {
    if (req.method() === "OPTIONS") return route.fallback();
    const key = STEP_OF[new URL(req.url()).pathname.split("/recovery/")[1] ?? ""];
    if (!key) return route.fallback();
    m.sent[key].push(req.postDataJSON() as unknown);
    await answer(route, m.on[key]());
  });
  await page.route(/\/api\/v1\/ops\/recovery_settings$/, async (route: Route, req: Request) => {
    if (req.method() === "OPTIONS") return route.fallback();
    if (req.method() === "GET")
      return answer(route, { status: 200, body: { data: { code_required: true, contact_required: true } } });
    m.sent.settings.push(req.postDataJSON() as unknown);
    await answer(route, m.on.settings());
  });
  await page.route(/\/api\/v1\/auth\/step-up$/, async (route: Route, req: Request) => {
    if (req.method() === "OPTIONS") return route.fallback();
    m.stepUps += 1;
    await answer(route, { status: 201, body: { data: { step_up_at: new Date().toISOString() } } });
  });
  await page.clock.setFixedTime(new Date("2026-12-28T03:00:00Z"));
  await signInOps(page, local(baseURL), `/ops/support?box=mine&id=${ID}`, o.width ?? 1440);
  await expect(card(page)).toBeVisible();
  return m;
}
const card = (page: Page) => page.locator('.k-op-card[aria-label="本人確認と 2 段階認証"]');
const btn = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
const reasonBox = (page: Page) => card(page).locator('textarea[name="reason"]');
const codeBox = (page: Page) => card(page).locator('input[name="recovery_code"]');
const dialog = (page: Page, title: string) =>
  page
    .locator("[role='dialog'], [role='alertdialog']")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
async function pick(page: Page, label: string, option: RegExp): Promise<void> {
  await card(page).getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}
const passStepUp = (page: Page) =>
  dialog(page, "本人か確かめます").getByRole("button", { name: "パスキーで確かめる", exact: true }).click();

test.describe("K-2045 運営：本人を確かめて 2 段階認証を外す", () => {
  test("K2045-UI-011 通し：番号を送る → 返ってきた番号（全角・空白つき）→ 会社への確かめ → 理由 → 本人確認 → 外す。確かめがそろうまで外すは押せず、口は順に 1 回ずつ。外した後は だれが・いつ・どう確かめて・理由 が残り、押す物は無い", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL);
    await reasonBox(page).fill(REASON);
    await expect(card(page)).toContainText("まだ外せません。残り：① 登録のメールの番号・② 会社への確かめ");
    await expectDisabled(btn(page, "2 段階認証を外す"));
    await btn(page, "番号を送る").click();
    await codeBox(page).fill("１２３４ 5678");
    await btn(page, "確かめる").click();
    await expect(card(page)).toContainText("番号が合った");
    await expect.poll(() => m.sent.check).toEqual([{ code: "12345678" }]);
    await expect(card(page)).toContainText("まだ外せません。残り：② 会社への確かめ");
    await expectDisabled(btn(page, "2 段階認証を外す"));
    await pick(page, "確かめた相手", /湊 一郎/);
    await pick(page, "確かめ方", /^電話$/);
    await expectDisabled(btn(page, "確かめた事を残す"));
    await card(page).locator('textarea[name="recovery_note"]').fill(CONTACT_NOTE);
    await btn(page, "確かめた事を残す").click();
    await expect.poll(() => m.sent.contact).toEqual([{ contact_id: "a1", method: "phone", note: CONTACT_NOTE }]);
    await expect(card(page)).toContainText("確かめがそろった");
    await btn(page, "2 段階認証を外す").click();
    await expect(dialog(page, "本人か確かめます")).toBeVisible();
    expect(m.sent.reset).toEqual([]);
    await passStepUp(page);
    await expect(card(page)).toContainText("2 段階認証を外しました");
    await expect.poll(() => m.sent.reset).toEqual([{ reason: REASON }]);
    await expect.poll(() => m.stepUps).toBe(1);
    await expect.poll(() => m.sent.code.length).toBe(1);
    for (const t of ["高本 ・ 12/28 10:22", "登録のメールの番号が合った", CONTACT_NOTE, REASON, "どちらも消せません"])
      await expect(card(page)).toContainText(t);
    await expect(card(page).getByRole("button")).toHaveCount(0);
  });

  test("K2045-UI-012 理由が空の間は、確かめがそろっていても外す・断るは押せない。本人確認をやめると口は 0 回", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL, READY);
    await expectDisabled(btn(page, "2 段階認証を外す"));
    await expectDisabled(btn(page, "確かめられないので断る"));
    await reasonBox(page).fill(REASON);
    await btn(page, "2 段階認証を外す").click();
    await dialog(page, "本人か確かめます").getByRole("button", { name: "やめる", exact: true }).click();
    await expect(dialog(page, "本人か確かめます")).toHaveCount(0);
    await expect(reasonBox(page)).toHaveValue(REASON);
    expect(m.sent.reset).toEqual([]);
  });

  test("K2045-UI-013 番号が違う（422・E-OPS-029）：文が出て欄は空に戻り、残りの回数を読み直す", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL, SENT);
    m.on.check = () => {
      m.help = { ...SENT, code: { ...SENT.code, tries_left: 4 } };
      return fail(422, "E-OPS-029", "番号が違います。本人から返ってきたメールの番号を確かめてください");
    };
    await codeBox(page).fill("00000000");
    await btn(page, "確かめる").click();
    await expect(card(page)).toContainText("番号が違います");
    await expect(card(page)).toContainText("あと 4 回まで");
    await expect(codeBox(page)).toHaveValue("");
    await expect.poll(() => m.sent.check.length).toBe(1);
  });

  test("K2045-UI-014 ほかの人が先に外していた（409・E-OPS-032）：上書きせず読み直し、外した後の記録が出る", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL, READY);
    m.on.reset = () => {
      m.help = { ...DONE, closed: { ...DONE.closed!, by_name: "佐野" } };
      return fail(409, "E-OPS-032", "開いた後に様子が変わりました。今の様子を確かめてください");
    };
    await reasonBox(page).fill(REASON);
    await btn(page, "2 段階認証を外す").click();
    await passStepUp(page);
    await expect(card(page)).toContainText("2 段階認証を外しました");
    await expect(card(page)).toContainText("佐野 ・ 12/28 10:22");
    await expect.poll(() => m.sent.reset.length).toBe(1);
  });

  test("K2045-UI-015 ほかの人が担当：番号を送る・断るは押せず、口は 0 回", async ({ page, baseURL }) => {
    const m = await openHelp(page, baseURL, BEFORE, { owner: { member_id: SANO, name: "佐野" } });
    await reasonBox(page).fill(REASON);
    for (const n of ["番号を送る", "確かめられないので断る", "2 段階認証を外す"]) {
      await expectDisabled(btn(page, n));
      await btn(page, n).click({ force: true });
    }
    expect([...m.sent.code, ...m.sent.refuse, ...m.sent.reset]).toEqual([]);
  });

  test("K2045-UI-016 外す権限（運営の人）が無い：確かめは進められるが、外すは押せず訳が出る。設定を変えるボタンも無い", async ({
    page,
    baseURL,
  }) => {
    await openHelp(page, baseURL, { ...READY, can_reset: false, can_settings: false });
    await reasonBox(page).fill(REASON);
    await expect(card(page)).toContainText("外せるのは、できることに「運営の人」を持つ人だけです");
    await expectDisabled(btn(page, "2 段階認証を外す"));
    await expect(btn(page, "要る確かめを変える")).toHaveCount(0);
  });

  test("K2045-UI-017 確かめられないので断る：理由を送り、断った事と理由が残る。知らせのメールが送れなかった時はその事を出す", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL);
    m.on.refuse = () => {
      m.help = REFUSED;
      return { status: 201, body: { data: { ...REFUSED, mail_failed: true } } };
    };
    await reasonBox(page).fill(REFUSED.closed!.reason);
    await btn(page, "確かめられないので断る").click();
    await expect(card(page)).toContainText("断りました（2 段階認証はそのままです）");
    await expect(card(page)).toContainText("知らせのメールを送れなかった宛先があります");
    await expect(card(page)).toContainText(REFUSED.closed!.reason);
    await expect.poll(() => m.sent.refuse).toEqual([{ reason: REFUSED.closed!.reason }]);
  });

  test("K2045-UI-018 要る確かめの設定：片方を任意にして保存できる。残った 1 つは切れない", async ({
    page,
    baseURL,
  }) => {
    const m = await openHelp(page, baseURL);
    await btn(page, "要る確かめを変える").click();
    const d = dialog(page, "2 段階認証を外す前に要る確かめ");
    await d.getByRole("switch", { name: "会社への確かめを必須にする" }).click();
    await expectDisabled(d.getByRole("switch", { name: /^登録のメールの番号を必須にする/ }));
    await d.getByRole("button", { name: "保存する", exact: true }).click();
    await expect(d).toHaveCount(0);
    await expect.poll(() => m.sent.settings).toEqual([{ code_required: true, contact_required: false }]);
  });

  test("K2045-UI-019 登録済みの連絡先が無い会社：その事を出し、確かめる欄は出さない。必須の間は外せない", async ({
    page,
    baseURL,
  }) => {
    await openHelp(page, baseURL, { ...CODE_OK, contact: { required: true, candidates: [], done: null } });
    await reasonBox(page).fill(REASON);
    await expect(card(page)).toContainText("登録済みの連絡先がありません");
    await expect(btn(page, "確かめた事を残す")).toHaveCount(0);
    await expectDisabled(btn(page, "2 段階認証を外す"));
  });

  for (const w of [320, 375, 430, 1280])
    test(`K2045-UI-020 幅 ${w}：確かめる前・そろった・外した後で横にはみ出さない`, async ({ page, baseURL }) => {
      const m = await openHelp(page, baseURL, SENT, { width: w });
      expect(await overflowX(page), "確かめる前").toBeLessThanOrEqual(0);
      for (const [name, next] of [
        ["そろった", READY],
        ["外した後", DONE],
      ] as const) {
        m.help = next;
        await page.reload();
        await expect(card(page)).toContainText(next === READY ? "確かめがそろった" : "2 段階認証を外しました");
        expect(await overflowX(page), name).toBeLessThanOrEqual(0);
      }
    });

  const pair = (role: string, sel: string): FidelityPair => ({
    name: role,
    role,
    canvas: sel,
    app: sel,
    props: ["width", "height", "color", "background-color", "font-size", "texts"],
  });
  const CARD = '.k-op-card[aria-label="本人確認と 2 段階認証"]';
  const PAIRS = [
    pair("head", `${CARD} .k-op-card-head`),
    pair("facts", `${CARD} .k-op-facts > div`),
    pair("step", `${CARD} .k-rc-step`),
    pair("callout", `${CARD} .k-callout`),
    pair("button", `${CARD} button`),
  ];
  const OPS_STATES: [string, TwoFactorHelp, string][] = [
    ["oq-2fa-before", BEFORE, ""],
    ["oq-2fa-ready", READY, REASON],
    ["oq-2fa-done", DONE, ""],
    ["oq-2fa-refused", REFUSED, ""],
  ];
  for (const [id, help, reason] of OPS_STATES)
    for (const w of MATCH_WIDTHS)
      test(`K2045-UI-021 ${id} 幅 ${w}：本番の画面がモック /dev/mock/f12-ops2/${id} と同じ`, async ({
        browser,
        baseURL,
      }) => {
        const { bad } = await matchMock(
          browser,
          id,
          w,
          async (page) => {
            await openHelp(page, baseURL, help, { width: w });
            if (reason) await reasonBox(page).fill(reason);
          },
          { base: "/dev/mock/f12-ops2", pairs: PAIRS, blur: true },
        );
        expect(bad, bad.join("\n")).toEqual([]);
      });
});
