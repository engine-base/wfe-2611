// K-2021「スキル（/ai/skills）：運営が配ったスキルの一覧を読み、自分のAI で使うかを切り替える」の画面の試験（実 Chrome・実装より先に積む）。
//   的：本物の頁 /ai/skills。下絵 apps/web/features/V2/skills/views.tsx の SkillsView に、口の値を渡した物。
//   口は網の手前で差し替える（口の振る舞いそのものは口の葉の試験 apps/api/test/features/F5/member-skills.test.ts が持つ）：
//     GET   /api/v1/me/skills             → { data: SkillItem[], meta: { count, using, can_manage } }
//     PATCH /api/v1/me/skills/:id         ← { use } → 200 { data: SkillItem }
//     PATCH /api/v1/workspace/skills/:id  ← { off } → 200 { data: SkillItem }
//     GET   /api/v1/me/skills/:id/runs    → { data: SkillRun[] }（そのスキルを自分のAI が最近使ったチケット・新しい順）
//   ここの差し替えは「画面が口の答えをどう出し、何を送るか」を見るための最小の作り：持っている行を替えて答える。
//   ログインと AI の名前の読みは本物（登録した人）。AI の名前は人ごとに変わるので、字は「…のAI」を含む形で見る。
//   待つのは要素と口の数（固定の待ちは使わない）。画面に見えた物から裏の終わりを推さない（口の答えを待ってから見る）。
//   テストの名前の頭の行 ID（K2021-UI-…）は 11_tickets/K-2021.md の表の行に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { loginAs, setupStep, signupViaApi } from "../_lib/api";

const PATH = "/ai/skills";
const WIDTHS = [375, 768, 1024, 1440] as const;
const CREDENTIALS = "/settings/credentials";
/** 断りの文（正は 11_tickets/K-2021.md の「断りの文」・07_qa/test-specs/errors.d/K-2021.json） */
const MSG_WS_OFF = "管理者が、このスキルをワークスペースの全員に使わせない設定にしています";
const MSG_NO_LOGIN = "このスキルを使うには、ログイン情報を預けてください";

interface Item {
  id: string;
  key: string;
  name: string;
  summary: string;
  does: string;
  out: "none" | "approval";
  service: { name: string; linked: boolean } | null;
  version: number;
  released_at: string | null;
  in_use: boolean;
  workspace_off: boolean;
}
/** そのスキルを自分のAI が使った 1 回（口 listMySkillRuns の 1 行・鍵は 5 つ） */
interface Use {
  id: string;
  ticket_id: string;
  ticket_title: string;
  note: string;
  used_at: string;
}
type Reply = { status: number; body: unknown };
const err = (status: number, code: string): Reply => ({ status, body: { error: code.toLowerCase(), code } });
const never = () => new Promise<never>(() => undefined);

const MAIL: Item = {
  id: "5a000000-0000-4000-8000-000000000001",
  key: "mail-send",
  name: "メールを送る",
  summary: "チケットの中身からメールを書き、承認されたら送る",
  does: "チケットの中身と相手とのやりとりから、メールの下書きを作ります。",
  out: "approval",
  service: { name: "Google Workspace", linked: true },
  version: 5,
  released_at: "2026-12-10T03:00:00Z",
  in_use: true,
  workspace_off: false,
};
const ESTIMATE: Item = {
  id: "5a000000-0000-4000-8000-000000000002",
  key: "estimate-draft",
  name: "見積の下書きを作る",
  summary: "聞き取りの控えから作業を並べ、見積の下書きを作る",
  does: "聞き取りの控えから作業を並べ、単価を当てて見積の下書きを作ります。",
  out: "none",
  service: null,
  version: 2,
  released_at: "2026-12-10T03:00:00Z",
  in_use: false,
  workspace_off: false,
};
const XPOST: Item = {
  id: "5a000000-0000-4000-8000-000000000003",
  key: "x-post",
  name: "X に投稿する",
  summary: "チケットで決めた文を、承認されたら X に投稿する",
  does: "チケットで決めた文と画像を、X に投稿します。",
  out: "approval",
  service: { name: "X（旧 Twitter）", linked: false },
  version: 1,
  released_at: "2026-12-20T03:00:00Z",
  in_use: false,
  workspace_off: false,
};
const THREE = [MAIL, ESTIMATE, XPOST];
/** 「メールを送る」を最近使ったチケット 2 件（新しい順。時刻は UTC・画面は日本の時刻で出す） */
const MAIL_USES: Use[] = [
  {
    id: "5b000000-0000-4000-8000-000000000001",
    ticket_id: "5c000000-0000-4000-8000-000000000001",
    ticket_title: "みなと工業 商談の後のお礼",
    note: "承認されて送った",
    used_at: "2026-12-26T00:12:00Z",
  },
  {
    id: "5b000000-0000-4000-8000-000000000002",
    ticket_id: "5c000000-0000-4000-8000-000000000002",
    ticket_title: "あおば商店 納期の確かめ",
    note: "承認待ち",
    used_at: "2026-12-25T06:20:00Z",
  },
];
const NO_RECENT = "まだ、このスキルを使ったチケットはありません。";
const RECENT_FAILED = "このスキルを使ったチケットを読めませんでした。";

interface Mock {
  items: Item[];
  canManage: boolean;
  reads: number;
  uses: { id: string; body: Record<string, unknown> }[];
  offs: { id: string; body: Record<string, unknown> }[];
  /** スキルの id → 最近使ったチケット（無い id は 0 件） */
  recent: Record<string, Use[]>;
  /** 最近使ったチケットを読んだスキルの id（読んだ順） */
  useReads: string[];
  /** 最近使ったチケットの口の答えを差し替える（ずっと） */
  recentReply: Reply | null;
  /** 読む口の答えを差し替える（ずっと） */
  readReply: Reply | "hold" | null;
  /** 切り替えの答えを止める（二度押しを見る） */
  hold: boolean;
  /** 次の切り替えの答えを差し替える（1 回だけ） */
  once: Reply | null;
}

async function mockApi(page: Page, items: Item[], o: Partial<Mock> = {}): Promise<Mock> {
  const m: Mock = {
    items: structuredClone(items),
    canManage: false,
    reads: 0,
    uses: [],
    offs: [],
    recent: {},
    useReads: [],
    recentReply: null,
    readReply: null,
    hold: false,
    once: null,
    ...o,
  };
  const listBody = () => ({
    data: m.items,
    meta: {
      count: m.items.length,
      using: m.items.filter((s) => s.in_use && !s.workspace_off).length,
      can_manage: m.canManage,
    },
  });
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/v1\/(me|workspace)\/skills(\/|\?|$)/, async (route: Route, req: Request) => {
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const id = p.split("/").pop() ?? "";
    const body = () => (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    let r: Reply = err(404, "NOT_FOUND");
    if (method === "GET" && p.endsWith("/runs")) {
      const skillId = p.split("/").at(-2) ?? "";
      m.useReads.push(skillId);
      r = m.recentReply ?? { status: 200, body: { data: m.recent[skillId] ?? [] } };
    } else if (method === "GET" && p === "/api/v1/me/skills") {
      m.reads += 1;
      if (m.readReply === "hold") return never();
      r = m.readReply ?? { status: 200, body: listBody() };
    } else if (method === "PATCH") {
      const mine = p.startsWith("/api/v1/me/skills/");
      (mine ? m.uses : m.offs).push({ id, body: body() });
      if (m.hold) return never();
      const once = m.once;
      m.once = null;
      const row = m.items.find((s) => s.id === id);
      if (once) r = once;
      else if (row) {
        const next: Item = mine
          ? { ...row, in_use: body()["use"] === true }
          : { ...row, workspace_off: body()["off"] === true };
        m.items = m.items.map((s) => (s.id === id ? next : s));
        r = { status: 200, body: { data: next } };
      }
    }
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

type Person = Awaited<ReturnType<typeof signupViaApi>>;
/** 登録の口は 1 分 10 回／IP。どの試験も DB を変えない（スキルの口は網の手前で差し替える）ので、1 人を使い回す */
let shared: Promise<Person> | null = null;
function person(): Promise<Person> {
  shared ??= (async () => {
    const u = await signupViaApi("株式会社ENGINE BASE");
    await setupStep(u.memberId, 6);
    return u;
  })().catch((e: unknown) => {
    shared = null;
    throw e;
  });
  return shared;
}

/** 頁を開き、読む口の答えを待つ */
async function open(page: Page, width = 1440): Promise<void> {
  await loginAs(page, (await person()).token);
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/me/skills");
  const res = await page.goto(PATH);
  expect(res?.status()).toBe(200);
  await answered;
}
const table = (page: Page): Locator => page.getByRole("table", { name: "運営が配っているスキル" });
const rowOf = (page: Page, name: string): Locator => table(page).getByRole("row").filter({ hasText: name });
/** 行の題名を押す（右に中身を開く） */
async function pick(page: Page, name: string): Promise<void> {
  await rowOf(page, name).getByText(name, { exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}
/** 「（名前）のAI で使う」のスイッチ（押せない時は読み上げの名前の後ろに訳が付く） */
const useSwitch = (page: Page, name: string): Locator =>
  page.getByRole("switch", { name: new RegExp(`^${name} を.+のAIで使う`) });
const wsSwitch = (page: Page, name: string): Locator =>
  page.getByRole("switch", { name: new RegExp(`^${name} をワークスペースの全員に使わせない`) });
/** 右の区画「このスキルを最近使ったチケット」の並び */
const recentList = (page: Page): Locator => page.getByRole("list", { name: "このスキルを最近使ったチケット" });
/** そのスキルの最近使ったチケットの口の答えを待つ */
const usesAnswered = (page: Page, id: string) =>
  page.waitForResponse(
    (r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/api/v1/me/skills/${id}/runs`,
  );
/** スイッチが押せる形に戻るまで待つ（切り替えの答えを受けた後） */
const pressable = (sw: Locator) => expect(sw).not.toHaveAttribute("aria-disabled", "true");
const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K2021-UI-001 /ai/skills を開く：読む口を 1 回・h1「スキル」が 1 つ・見出しに（3）・「今使っているのは 1 つです」・表に 3 行・右に 1 つ目の中身・頭のタブ「スキル」がいまの場所", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
  await expect(page.getByText("運営が配っているスキル（3）")).toBeVisible();
  await expect(page.getByText(/のAIが今使っているのは 1 つです/)).toBeVisible();
  for (const s of THREE) {
    await expect(rowOf(page, s.name)).toHaveCount(1);
    await expect(rowOf(page, s.name)).toContainText(s.summary);
  }
  await expect(rowOf(page, MAIL.name)).toContainText("使っている");
  await expect(rowOf(page, MAIL.name)).toContainText("承認が要る");
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使っていない");
  await expect(rowOf(page, ESTIMATE.name)).toContainText("出ない");
  await expect(page.getByRole("heading", { name: MAIL.name, exact: true })).toBeVisible();
  await expect(page.getByText(MAIL.does)).toBeVisible();
  await expect(page.locator('a[aria-current="page"]', { hasText: "スキル" })).toHaveAttribute("href", PATH);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2021-UI-002 行の題名を押す：一覧の口は呼ばずに右の中身が替わる・版「第 2 版」・配った日「2026/12/10」・最近使ったチケットの口をそのスキルで 1 回・0 件なら「まだ、このスキルを使ったチケットはありません。」", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  const answered = usesAnswered(page, ESTIMATE.id);
  await pick(page, ESTIMATE.name);
  expect((await answered).status()).toBe(200);
  await expect(page.getByText(ESTIMATE.does)).toBeVisible();
  await expect(page.getByText("第 2 版", { exact: true })).toBeVisible();
  await expect(page.getByText("2026/12/10", { exact: true })).toBeVisible();
  await expect(page.getByText(NO_RECENT)).toBeVisible();
  await expect(recentList(page)).toHaveCount(0);
  await expect(page.getByText("使わない（Kaname の中だけで動く）")).toBeVisible();
  await expect.poll(() => m.reads).toBe(1);
  await expect.poll(() => m.useReads.filter((id) => id === ESTIMATE.id).length).toBe(1);
  await expect.poll(() => m.uses.length + m.offs.length).toBe(0);
});

test("K2021-UI-003 使っていないスキルのスイッチを押す：PATCH に { use: true } を 1 回・答えの後に札「使っている」・「今使っているのは 2 つです」・知らせ・読む口は増えない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  await pick(page, ESTIMATE.name);
  const answered = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/me/skills/${ESTIMATE.id}`,
  );
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answered).status()).toBe(200);
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "true");
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使っている");
  await expect(page.getByText(/のAIが今使っているのは 2 つです/)).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: /「見積の下書きを作る」を.+のAIで使うにしました/ }),
  ).toBeVisible();
  await expect.poll(() => m.uses).toEqual([{ id: ESTIMATE.id, body: { use: true } }]);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2021-UI-004 答えを待つ間にもう一度押す：スイッチは押せない形・送るのは 1 回だけ・答えの前は札が「使っていない」のまま", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { hold: true });
  await open(page);
  await pick(page, ESTIMATE.name);
  const sent = page.waitForRequest(
    (r) => r.method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/me/skills/${ESTIMATE.id}`,
  );
  await useSwitch(page, ESTIMATE.name).click();
  await sent;
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-disabled", "true");
  await useSwitch(page, ESTIMATE.name).dispatchEvent("click");
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "false");
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使っていない");
  await expect.poll(() => m.uses.length).toBe(1);
});

test("K2021-UI-005 切り替えが断られる：409 E-SKILL-001 と E-SKILL-002 は知らせに断りの文・一覧を 1 回読み直す／503 は知らせ・値は前のまま・読み直さない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  await pick(page, ESTIMATE.name);
  const patched = () =>
    page.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/me/skills/${ESTIMATE.id}`,
    );
  const reread = () =>
    page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/v1/me/skills");

  m.once = err(409, "E-SKILL-001");
  let again = reread();
  let answer = patched();
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answer).status()).toBe(409);
  await again;
  await expect(page.getByRole("alert").filter({ hasText: MSG_WS_OFF })).toBeVisible();
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => m.reads).toBe(2);
  await pressable(useSwitch(page, ESTIMATE.name));

  m.once = err(409, "E-SKILL-002");
  again = reread();
  answer = patched();
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answer).status()).toBe(409);
  await again;
  await expect(page.getByRole("alert").filter({ hasText: MSG_NO_LOGIN })).toBeVisible();
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => m.reads).toBe(3);
  await pressable(useSwitch(page, ESTIMATE.name));

  m.once = err(503, "E-PAGE-003");
  answer = patched();
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answer).status()).toBe(503);
  await expect(
    page.getByRole("alert").filter({ hasNotText: MSG_WS_OFF }).filter({ hasNotText: MSG_NO_LOGIN }).first(),
  ).toBeVisible();
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "false");
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使っていない");
  await expect.poll(() => m.reads).toBe(3);
  await expect.poll(() => m.uses.length).toBe(3);
});

test("K2021-UI-006 ログイン情報が要るスキル：札「ログイン情報が要る」・預ける先のリンクが /settings/credentials・スイッチは押せない形と訳・押しても口を呼ばない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  await pick(page, XPOST.name);
  await expect(page.getByText("ログイン情報が要る", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "X（旧 Twitter） のログイン情報を預ける" })).toHaveAttribute(
    "href",
    CREDENTIALS,
  );
  const sw = useSwitch(page, XPOST.name);
  await expect(sw).toHaveAttribute("aria-disabled", "true");
  await expect(sw).toHaveAttribute("title", "X（旧 Twitter） のログイン情報をまだ預けていません");
  await expect(
    page.getByText("今は切り替えられません：X（旧 Twitter） のログイン情報をまだ預けていません。"),
  ).toBeVisible();
  await sw.dispatchEvent("click");
  await expect(page.getByText("ログイン情報をまだ預けていない", { exact: true })).toBeVisible();
  await expect.poll(() => m.uses.length).toBe(0);
});

test("K2021-UI-007 管理者が使わせないにしたスキルをメンバーが選ぶ：札「使わせない」・スイッチは押せない形・訳の文・全員のスイッチは出ない", async ({
  page,
}) => {
  const m = await mockApi(page, [MAIL, { ...ESTIMATE, in_use: true, workspace_off: true }]);
  await open(page);
  await expect(page.getByText(/のAIが今使っているのは 1 つです/)).toBeVisible();
  await pick(page, ESTIMATE.name);
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使わせない");
  const sw = useSwitch(page, ESTIMATE.name);
  await expect(sw).toHaveAttribute("aria-disabled", "true");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(
    page.getByText("今は切り替えられません：管理者が、ワークスペースの全員に使わせない設定にしています。"),
  ).toBeVisible();
  await expect(wsSwitch(page, ESTIMATE.name)).toHaveCount(0);
  await expect(page.getByText("管理者として見ています")).toHaveCount(0);
  await sw.dispatchEvent("click");
  await expect.poll(() => m.uses.length).toBe(0);
});

test("K2021-UI-008 配られたスキルが 0 件：「運営がまだスキルを配っていません」・表は出ない", async ({ page }) => {
  const m = await mockApi(page, []);
  await open(page);
  await expect(page.getByText("運営がまだスキルを配っていません")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2021-UI-009 管理者：「管理者として見ています」・全員のスイッチを押すと PATCH に { off: true } を 1 回・札「使わせない」・知らせ／403 の時は知らせ・値は前のまま", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { canManage: true });
  await open(page);
  await expect(page.getByText("管理者として見ています")).toBeVisible();
  const patched = () =>
    page.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/workspace/skills/${MAIL.id}`,
    );
  let answer = patched();
  await wsSwitch(page, MAIL.name).click();
  expect((await answer).status()).toBe(200);
  await expect(wsSwitch(page, MAIL.name)).toHaveAttribute("aria-checked", "true");
  await pressable(wsSwitch(page, MAIL.name));
  await expect(rowOf(page, MAIL.name)).toContainText("使わせない");
  await expect(
    page.getByRole("status").filter({ hasText: "「メールを送る」を、ワークスペースの全員に使わせないにしました" }),
  ).toBeVisible();
  await expect.poll(() => m.offs).toEqual([{ id: MAIL.id, body: { off: true } }]);

  m.once = err(403, "FORBIDDEN");
  answer = patched();
  await wsSwitch(page, MAIL.name).click();
  expect((await answer).status()).toBe(403);
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(wsSwitch(page, MAIL.name)).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => m.offs.map((x) => x.body)).toEqual([{ off: true }, { off: false }]);
});

test("K2021-UI-010 読む口が 403（閲覧のみの人）：開けない画面・h1 は 1 つ・表もスイッチも出ない", async ({ page }) => {
  await mockApi(page, THREE, { readReply: err(403, "FORBIDDEN") });
  await open(page);
  await expect(page.locator('[data-state="error"]')).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
});

test("K2021-UI-011 読む口が 503：読めない箱（E-PAGE-003）・表は出ない／答えが来ない間：読み込み中の形・表は出ない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { readReply: err(503, "E-PAGE-003") });
  await open(page);
  await expect(page.locator('[data-state="error"][data-code="E-PAGE-003"]')).toBeVisible();
  await expect(table(page)).toHaveCount(0);

  m.readReply = "hold";
  const asked = page.waitForRequest((r) => r.method() === "GET" && new URL(r.url()).pathname === "/api/v1/me/skills");
  await page.goto(PATH);
  await asked;
  // 題と部屋のタブは出したまま、中身の所だけが棒（K-2046）
  await expect(page.locator(".k-page-loading-body")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(0);
});

test("K2021-UI-012 絞り込み「使っている」は使っている行だけ・検索は名前か説明が合う行だけ・全角の英字やとても長い語でも画面は落ちない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE);
  await open(page);
  await page
    .getByRole("group", { name: "使うで絞る" })
    .getByRole("button", { name: /^使っている/ })
    .click();
  await expect(rowOf(page, MAIL.name)).toHaveCount(1);
  await expect(rowOf(page, ESTIMATE.name)).toHaveCount(0);
  await expect(rowOf(page, XPOST.name)).toHaveCount(0);
  await page.getByRole("button", { name: "条件を消す", exact: true }).click();
  await expect(rowOf(page, ESTIMATE.name)).toHaveCount(1);
  const search = page.getByLabel("スキルの名前・説明で探す");
  await search.fill("見積");
  await expect(rowOf(page, ESTIMATE.name)).toHaveCount(1);
  await expect(rowOf(page, MAIL.name)).toHaveCount(0);
  await search.fill("Ｘ（旧　Ｔｗｉｔｔｅｒ）");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
  await search.fill("あ".repeat(2000));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
  await expect(rowOf(page, MAIL.name)).toHaveCount(0);
  await search.fill("");
  await expect(rowOf(page, MAIL.name)).toHaveCount(1);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2021-UI-013 幅 375・768・1024・1440 で横のはみ出し 0／幅 375 は一覧だけ → 行を押すと中身だけ →「一覧へ」で一覧だけ", async ({
  page,
}) => {
  await mockApi(page, THREE);
  for (const width of WIDTHS) {
    await open(page, width);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("スキル");
    expect(await overflow(page), `幅 ${width}`).toBeLessThanOrEqual(0);
  }
  await open(page, 375);
  await expect(table(page)).toBeVisible();
  await expect(page.getByText(MAIL.does)).toBeHidden();
  await rowOf(page, ESTIMATE.name).getByText(ESTIMATE.name, { exact: true }).click();
  await expect(page.getByText(ESTIMATE.does)).toBeVisible();
  await expect(table(page)).toBeHidden();
  expect(await overflow(page), "幅 375 の中身").toBeLessThanOrEqual(0);
  await page.getByText("一覧へ", { exact: true }).click();
  await expect(table(page)).toBeVisible();
  await expect(page.getByText(ESTIMATE.does)).toBeHidden();
});

test("K2021-UI-015 最近使ったチケット：開いた時に 1 つ目のスキルで口を 1 回・新しい順に題名と「月/日 時:分 · 何をしたか」（日本の時刻）・別のスキルを選ぶとそのスキルで読み直す・戻ると前の答えを使い口は増えない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { recent: { [MAIL.id]: MAIL_USES } });
  const first = usesAnswered(page, MAIL.id);
  await open(page);
  expect((await first).status()).toBe(200);
  const items = recentList(page).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("みなと工業 商談の後のお礼");
  await expect(items.nth(0)).toContainText("12/26 09:12 · 承認されて送った");
  await expect(items.nth(1)).toContainText("あおば商店 納期の確かめ");
  await expect(items.nth(1)).toContainText("12/25 15:20 · 承認待ち");
  await expect(page.getByText(NO_RECENT)).toHaveCount(0);
  const second = usesAnswered(page, ESTIMATE.id);
  await pick(page, ESTIMATE.name);
  await second;
  await expect(page.getByText(NO_RECENT)).toBeVisible();
  await pick(page, MAIL.name);
  await expect(recentList(page).getByRole("listitem")).toHaveCount(2);
  await expect.poll(() => m.useReads).toEqual([MAIL.id, ESTIMATE.id]);
  await expect.poll(() => m.reads).toBe(1);
});

test("K2021-UI-016 最近使ったチケットの口が 503：区画に「このスキルを使ったチケットを読めませんでした。」・「まだ…ありません」は出さない・表と中身とスイッチはそのまま使える", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { recentReply: err(503, "E-PAGE-003") });
  const first = usesAnswered(page, MAIL.id);
  await open(page);
  expect((await first).status()).toBe(503);
  await expect(page.getByText(RECENT_FAILED)).toBeVisible();
  await expect(page.getByText(NO_RECENT)).toHaveCount(0);
  await expect(page.locator('[data-state="error"]')).toHaveCount(0);
  await expect(table(page)).toBeVisible();
  await expect(page.getByText(MAIL.does)).toBeVisible();
  const failedAgain = usesAnswered(page, ESTIMATE.id);
  await pick(page, ESTIMATE.name);
  await failedAgain;
  const answered = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/me/skills/${ESTIMATE.id}`,
  );
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answered).status()).toBe(200);
  await expect(useSwitch(page, ESTIMATE.name)).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => m.uses).toEqual([{ id: ESTIMATE.id, body: { use: true } }]);
});

test("K2021-UI-017 切り替えた後：使うにしても最近使ったチケットの口は読み直さない（切り替えは記録を足さない）・一覧の口も増えない", async ({
  page,
}) => {
  const m = await mockApi(page, THREE, { recent: { [MAIL.id]: MAIL_USES } });
  const first = usesAnswered(page, MAIL.id);
  await open(page);
  await first;
  const second = usesAnswered(page, ESTIMATE.id);
  await pick(page, ESTIMATE.name);
  await second;
  const answered = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/v1/me/skills/${ESTIMATE.id}`,
  );
  await useSwitch(page, ESTIMATE.name).click();
  expect((await answered).status()).toBe(200);
  await expect(rowOf(page, ESTIMATE.name)).toContainText("使っている");
  await expect(page.getByText(NO_RECENT)).toBeVisible();
  await expect.poll(() => m.useReads).toEqual([MAIL.id, ESTIMATE.id]);
  await expect.poll(() => m.reads).toBe(1);
});
