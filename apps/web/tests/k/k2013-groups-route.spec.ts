// K-2013「グループ（メンバーの中）の道 /workspace/members/groups を、今ある口につないだ本物の入口にする」の画面の試験（実 Chrome・実装より先に積む）。
//   画面 layers は専用の画面を持たない（D-128.47）。道 /workspace/members/groups は、入っている人をメンバーの頁の「グループを足す」の小窓を開いた形
//   （/members?add=group・K-1414）へ置き換えで送る入口。小窓と口（listLayers・createLayer・updateLayer・listScopes・createScope・updateScope）は
//   前からのメンバーの頁（features/F10/invite/members-page.tsx・K-805・K-806）のまま。下絵 /dev/mock/v2/v2-layers の 8 つの状態が、この道から本物の口で出ることを見る。
//   ログイン・外枠・役は本物。メンバーの口・グループと層の口だけを網の手前で差し替える（f10-kit.ts）。固定の待ちは使わない。
//   行 ID は 11_tickets/K-2013.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { ID, WS_NAME, err, mockApi, ok, openAt, overflowX, toast, type Api } from "./f10-kit";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "../..");
const PAGE_DIR = join(WEB, "app/(work)/workspace/members/groups");
const ROUTE = "/workspace/members/groups";

const L = {
  sales: "0193c5a0-0000-7000-8000-00000000c001",
  dev: "0193c5a0-0000-7000-8000-00000000c002",
  acc: "0193c5a0-0000-7000-8000-00000000c003",
};
const ROOT = "0193c5a0-0000-7000-8000-00000000c0ff";
const NEW_G = "0193c5a0-0000-7000-8000-00000000e004";
const NEW_L = "0193c5a0-0000-7000-8000-00000000c004";
interface LayerAns {
  id: string;
  key: string;
  label: string;
  order_no: number;
  group_count: number;
  created_at: string;
}
const layer = (id: string, label: string, n: number, g = 1): LayerAns => ({
  id,
  key: `l_${n}0000000`,
  label,
  order_no: n,
  group_count: g,
  created_at: "2026-04-01T00:00:00Z",
});
interface ScopeAns {
  id: string;
  name: string;
  ticket_prefix: string | null;
  color: string;
  parent_id: string | null;
  layer: { id: string; label: string } | null;
  position: number;
  managers: { id: string; name: string }[];
  member_count: number;
  created_at: string;
}
const scope = (o: Partial<ScopeAns> & Pick<ScopeAns, "id" | "name">): ScopeAns => ({
  ticket_prefix: null,
  color: "teal",
  parent_id: ROOT,
  layer: null,
  position: 1,
  managers: [],
  member_count: 0,
  created_at: "2026-04-01T00:00:00Z",
  ...o,
});
const SATO = { id: ID.sato, name: "佐藤 花子" };
const TANAKA = { id: ID.tanaka, name: "田中 美咲" };

const dlgAdd = (page: Page) => page.getByRole("dialog", { name: "グループを足す", exact: true });
const dlgEdit = (page: Page) => page.getByRole("dialog", { name: "グループを直す", exact: true });
const dlgOrder = (page: Page) => page.getByRole("dialog", { name: "グループの並びを替える", exact: true });
const dlgLayers = (page: Page) => page.getByRole("dialog", { name: "層の名前と並びを直す", exact: true });
const nameF = (page: Page) => dlgAdd(page).locator('input[name="group-name"]');
const codeF = (page: Page) => dlgAdd(page).locator('input[name="group-code"]');
const layerSel = (page: Page) => dlgAdd(page).getByRole("combobox", { name: "層", exact: true });
const mgrSel = (page: Page) => dlgAdd(page).getByRole("combobox", { name: "マネージャー", exact: true });
const search = (page: Page) => dlgAdd(page).locator("#grp-member-search");
const submit = (page: Page) => dlgAdd(page).getByRole("button", { name: "足す", exact: true });
const save = (d: Locator) => d.getByRole("button", { name: "保存する", exact: true });
const groups = (page: Page) => page.locator(".k-f10m-group");
// ▾ は部品 components/k の Select（Base UI）。選び肢は ▾ を押して開く portal の role=option
async function choose(page: Page, sel: Locator, label: string): Promise<void> {
  await sel.click();
  await page.getByRole("option", { name: label, exact: true }).click();
}
/** メンバーの頁に着いて落ち着いた（道は /members・問いは空＝ add は外れている） */
const arrived = (page: Page) =>
  expectArrived(page, (u) => u.pathname === "/members" && u.search === "", {
    message: `${ROUTE} → /members（add は外れる）`,
  });

interface Live {
  layers: LayerAns[];
  scopes: ScopeAns[];
}
/** 口の答え：層 3 つ・グループ 3 つ（会社のいちばん上の下）。直す口は答えの元を書き換える（読み直しが新しい値になる） */
async function mockAll(page: Page): Promise<{ mk: Api; live: Live }> {
  const mk = await mockApi(page);
  const live: Live = {
    layers: [layer(L.sales, "営業", 1), layer(L.dev, "受託開発", 2), layer(L.acc, "経理", 3)],
    scopes: [
      scope({ id: ROOT, name: WS_NAME, parent_id: null, color: "slate" }),
      scope({
        id: ID.EG,
        name: "営業",
        ticket_prefix: "EG",
        layer: { id: L.sales, label: "営業" },
        position: 1,
        managers: [SATO],
        member_count: 4,
      }),
      scope({
        id: ID.JD,
        name: "受託開発",
        ticket_prefix: "JD",
        color: "plum",
        layer: { id: L.dev, label: "受託開発" },
        position: 2,
        managers: [SATO],
        member_count: 2,
      }),
      scope({
        id: ID.KR,
        name: "経理",
        ticket_prefix: "KR",
        color: "amber",
        layer: { id: L.acc, label: "経理" },
        position: 3,
        managers: [TANAKA],
        member_count: 1,
      }),
    ],
  };
  mk.set("layers", () => ok([...live.layers].sort((a, b) => a.order_no - b.order_no)));
  mk.set("scopes", () => ok(live.scopes));
  mk.set("createLayer", (c) => ok(layer(NEW_L, String(c.body!["label"]), 4, 0), 201));
  mk.set("createScope", (c) =>
    ok(
      scope({
        id: NEW_G,
        name: String(c.body!["name"]),
        ticket_prefix: String(c.body!["ticket_prefix"]),
        position: 4,
      }),
      201,
    ),
  );
  mk.set("updateScope", (c) => {
    const s = live.scopes.find((x) => x.id === c.id);
    if (!s) return err(404, "E-GRP-002");
    if (typeof c.body!["name"] === "string") s.name = c.body!["name"];
    return ok(s);
  });
  mk.set("updateLayer", (c) => {
    const l = live.layers.find((x) => x.id === c.id);
    if (!l) return err(404, "E-GRP-007");
    if (typeof c.body!["label"] === "string") l.label = c.body!["label"];
    return ok(l);
  });
  return { mk, live };
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});
/** 管理者で道を開き、メンバーの頁に着いて「グループを足す」の小窓が開くまで */
async function enter(page: Page, width = 1440): Promise<{ mk: Api; live: Live }> {
  const m = await mockAll(page);
  await openAt(page, owner.token, ROUTE, width);
  await arrived(page);
  await expect(dlgAdd(page)).toBeVisible();
  return m;
}
/** /api/auth-ext/me の役を差し替える（見られない役で開く行） */
const asRole = (page: Page, roleId: string) =>
  page.route(/\/api\/auth-ext\/me(\?|$)/, (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: { member_id: "m", tenant_id: "w", display_name: "鈴木", role_id: roleId, scope_id: null },
      }),
    }),
  );

// ---------------------------------------------------------------- 入口
test("K2013-UI-001 管理者で /workspace/members/groups を開く：/members に着き（問いは空）・「グループを足す」の小窓が開いて名前に焦点・後ろはメンバーの並び（グループ 3 つ）。層 ▾ は listLayers の値（営業・受託開発・経理・＋ 層を足す）・マネージャー ▾ は並びの口の人。並びの口 1 回・層の一覧 1 回・書く口 0 回", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await expect(nameF(page)).toBeFocused();
  await expect(groups(page)).toHaveCount(3);
  await layerSel(page).click();
  await expect(page.getByRole("option")).toContainText(["営業", "受託開発", "経理", "＋ 層を足す"]);
  await page.keyboard.press("Escape");
  await mgrSel(page).click();
  await expect(page.getByRole("option")).toContainText(["佐藤 花子", "高本 聖斗", "鈴木 一郎", "田中 美咲"]);
  await page.keyboard.press("Escape");
  await expect.poll(() => mk.count("members")).toBe(1);
  await expect.poll(() => mk.count("layers")).toBe(1);
  expect(mk.count("createScope") + mk.count("createLayer") + mk.count("updateScope") + mk.count("updateLayer")).toBe(0);
});

test("K2013-UI-002 小窓を閉じた形（下絵 closed）：Esc で小窓が消え、メンバーの頁に「＋ グループ」「並びを替える」と見出しの「営業を直す」が押せる形で在る。読み直しても小窓は開かない・道は /members のまま", async ({
  page,
}) => {
  await enter(page);
  await page.keyboard.press("Escape");
  await expect(dlgAdd(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "＋ グループ", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "並びを替える", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "営業を直す", exact: true })).toBeEnabled();
  await page.reload();
  await expect(groups(page).first()).toBeVisible();
  await expect(dlgAdd(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe("/members");
});

test("K2013-UI-003 戻る：/tickets から道を開いて小窓を閉じ、戻るを押すと /tickets に着く（/workspace/members/groups は履歴に残らず、戻るで小窓が開き直さない）", async ({
  page,
}) => {
  await mockAll(page);
  await openAt(page, owner.token, "/tickets");
  await expectArrived(page, (u) => u.pathname === "/tickets");
  await page.goto(ROUTE);
  await arrived(page);
  await expect(dlgAdd(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlgAdd(page)).toHaveCount(0);
  await page.goBack();
  await expectArrived(page, (u) => u.pathname === "/tickets");
  await expect(page.getByRole("dialog", { name: "グループを足す", exact: true })).toHaveCount(0);
});

test("K2013-UI-004 道に問いが付いていても同じ：/workspace/members/groups?tab=guests&add=group&x=1 を開くと /members に着き（問いは空・メンバーのタブ）・「グループを足す」の小窓が 1 つ", async ({
  page,
}) => {
  await mockAll(page);
  await openAt(page, owner.token, `${ROUTE}?tab=guests&add=group&x=1`);
  await arrived(page);
  await expect(dlgAdd(page)).toHaveCount(1);
  await expect(page.locator(".k-inv-tabs .k-inv-tab").first()).toHaveAttribute("aria-current", "page");
});

// ---------------------------------------------------------------- 下絵の状態を本物の口で
test("K2013-UI-005 足す（下絵 default）：名前「カスタマーサポート」・短い名前 cs・層 営業・マネージャー 佐藤 花子・メンバー 鈴木 一郎と田中 美咲 で「足す」→ createScope 1 回・体は { name, ticket_prefix: CS, layer_id: 営業の層, manager_member_ids: [佐藤], member_ids: [鈴木, 田中], color: teal }。小窓が閉じ・知らせ「「カスタマーサポート」を足しました」・並びの口をもう 1 回読む", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await nameF(page).fill("カスタマーサポート");
  await codeF(page).fill("cs");
  await choose(page, layerSel(page), "営業");
  await choose(page, mgrSel(page), "佐藤 花子");
  for (const n of ["鈴木 一郎", "田中 美咲"]) {
    await search(page).fill(n);
    await search(page).press("Enter");
  }
  await submit(page).click();
  await expect(toast(page)).toContainText("「カスタマーサポート」を足しました");
  await expect(dlgAdd(page)).toHaveCount(0);
  await expect
    .poll(() => mk.of("createScope").map((c) => c.body))
    .toEqual([
      {
        name: "カスタマーサポート",
        ticket_prefix: "CS",
        layer_id: L.sales,
        manager_member_ids: [ID.sato],
        member_ids: [ID.suzuki, ID.tanaka],
        color: "teal",
      },
    ]);
  await expect.poll(() => mk.count("members")).toBe(2);
});

test("K2013-UI-006 足す小窓の誤り（下絵 add-error）：口が 409 E-GRP-010 →短い名前の欄の下に「この短い名前は、もう使われています」。名前を消して「足す」→「名前を入れてください」も出る（誤りの字 2 つ）・口は増えない（createScope 1 回のまま）・小窓は開いたまま", async ({
  page,
}) => {
  const { mk } = await enter(page);
  mk.queue("createScope", err(409, "E-GRP-010"));
  await nameF(page).fill("営業企画");
  await codeF(page).fill("EG");
  await submit(page).click();
  await expect(dlgAdd(page).locator(".k-err")).toHaveText(["この短い名前は、もう使われています"]);
  await nameF(page).fill("");
  await submit(page).click();
  await expect(dlgAdd(page).locator(".k-err")).toContainText([
    "名前を入れてください",
    "この短い名前は、もう使われています",
  ]);
  await expect(dlgAdd(page).locator(".k-err")).toHaveCount(2);
  await expect.poll(() => mk.count("createScope")).toBe(1);
  await expect(dlgAdd(page)).toBeVisible();
});

test("K2013-UI-007 新しい層を足す（下絵 layer-add）：層 ▾ で「＋ 層を足す」→ 新しい層の名前「カスタマー」で「足す」→ createLayer { label: カスタマー } を 1 回 → 返った id を layer_id にして createScope を 1 回（この順）。小窓が閉じ・知らせ", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await nameF(page).fill("カスタマーサポート");
  await codeF(page).fill("cs");
  await choose(page, layerSel(page), "＋ 層を足す");
  await dlgAdd(page).locator('input[name="group-new-layer"]').fill("カスタマー");
  await submit(page).click();
  await expect(toast(page)).toContainText("「カスタマーサポート」を足しました");
  await expect(dlgAdd(page)).toHaveCount(0);
  const isWrite = (c: { op: string }) => c.op === "createLayer" || c.op === "createScope";
  await expect.poll(() => mk.calls.filter(isWrite).map((c) => c.op)).toEqual(["createLayer", "createScope"]);
  await expect.poll(() => mk.calls.filter(isWrite)[0]?.body).toEqual({ label: "カスタマー" });
  await expect
    .poll(() => mk.calls.filter(isWrite)[1]?.body)
    .toMatchObject({ name: "カスタマーサポート", ticket_prefix: "CS", layer_id: NEW_L });
});

test("K2013-UI-008 直す（下絵 edit）：小窓を閉じ、見出しの「営業を直す」→「グループを直す」の小窓（名前「営業」・短い名前「EG」は打てない）。名前を「営業企画」にして「保存する」→ updateScope 1 回（営業の id・体は { name: 営業企画 } だけ）・小窓が閉じ・知らせ「「営業企画」を直しました」", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "営業を直す", exact: true }).click();
  const d = dlgEdit(page);
  await expect(d.locator('input[name="group-name"]')).toHaveValue("営業");
  await expect(d.locator('input[name="group-code"]')).toHaveValue("EG");
  await expectDisabled(d.locator('input[name="group-code"]'));
  await d.locator('input[name="group-name"]').fill("営業企画");
  await save(d).click();
  await expect(toast(page)).toContainText("「営業企画」を直しました");
  await expect(d).toHaveCount(0);
  await expect.poll(() => mk.of("updateScope").map((c) => [c.id, c.body])).toEqual([[ID.EG, { name: "営業企画" }]]);
});

test("K2013-UI-009 並びを替える（下絵 order）：小窓を閉じ、「並びを替える」→ 営業・受託開発・経理の順の小窓。「営業を下へ」→「保存する」→ updateScope 1 回（受託開発の id・体は { position: 1 }）・小窓が閉じ・知らせ「並びを替えました」・並びの口をもう 1 回読む", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "並びを替える", exact: true }).click();
  const d = dlgOrder(page);
  await expect(d).toBeVisible();
  await d.getByRole("button", { name: "営業を下へ", exact: true }).click();
  await save(d).click();
  await expect(toast(page)).toContainText("並びを替えました");
  await expect(d).toHaveCount(0);
  await expect.poll(() => mk.of("updateScope").map((c) => [c.id, c.body])).toEqual([[ID.JD, { position: 1 }]]);
  await expect.poll(() => mk.count("members")).toBe(2);
});

test("K2013-UI-010 層の名前と並びを直す（下絵 layers）：開いた足す小窓に名前「書きかけ」→ 層 ▾ の「層の名前と並びを直す」→ 層の小窓（営業・受託開発・経理）。「層の名前（営業）」を「営業部」にして「保存する」→ updateLayer 1 回（営業の層の id・体は { label: 営業部 }）・層の小窓が閉じて足す小窓に戻り・名前は「書きかけ」のまま・層 ▾ に「営業部」", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await nameF(page).fill("書きかけ");
  await choose(page, layerSel(page), "層の名前と並びを直す");
  const d = dlgLayers(page);
  await expect(d).toBeVisible();
  await d.getByLabel("層の名前（営業）", { exact: true }).fill("営業部");
  await save(d).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => mk.of("updateLayer").map((c) => [c.id, c.body])).toEqual([[L.sales, { label: "営業部" }]]);
  await expect(nameF(page)).toHaveValue("書きかけ");
  await layerSel(page).click();
  await expect(page.getByRole("option")).toContainText(["営業部", "受託開発", "経理"]);
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------- 守り・利用者の状態
for (const roleId of ["staff", "viewer"])
  test(`K2013-UI-011 見られない役（${roleId}）で道を直に開く（下絵 no-access）：/members に着き「この画面を見る権限がありません」（E-PAGE-002 の箱）・「グループを足す」の小窓は無い・並びの口とグループと層の口は 0 回`, async ({
    page,
  }) => {
    const { mk } = await mockAll(page);
    await asRole(page, roleId);
    await openAt(page, owner.token, ROUTE);
    await expectArrived(page, (u) => u.pathname === "/members");
    await expect(page.locator('.k-state[data-state="error"][data-code="E-PAGE-002"]')).toBeVisible();
    await expect(page.getByRole("dialog", { name: "グループを足す", exact: true, includeHidden: true })).toHaveCount(0);
    expect(mk.count("members") + mk.count("layers") + mk.count("scopes")).toBe(0);
    expect(mk.count("createScope") + mk.count("createLayer")).toBe(0);
  });

test("K2013-UI-012 入っていない人が道を開く：/login?next=/workspace/members/groups に着く。/members へは一度も移らず・メンバーの口は 0 回・「この画面を見る権限がありません」は一度も出ない", async ({
  page,
}) => {
  const { mk } = await mockAll(page);
  const seen: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) seen.push(new URL(f.url()).pathname);
  });
  await page.addInitScript(() => {
    const look = () => {
      if (document.body?.textContent?.includes("この画面を見る権限がありません"))
        window.sessionStorage.setItem("k2013.forbidden", "1");
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(ROUTE);
  await expectArrived(page, (u) => u.pathname === "/login" && u.searchParams.get("next") === ROUTE, {
    message: `${ROUTE} → /login?next=${ROUTE}`,
  });
  expect(seen.filter((p) => p === "/members")).toEqual([]);
  expect(mk.count("members")).toBe(0);
  expect(await page.evaluate(() => window.sessionStorage.getItem("k2013.forbidden"))).toBeNull();
});

// ---------------------------------------------------------------- 失敗
test("K2013-UI-013 並びの口が 503：/members に着き（問いは空）・並びの所に「メンバーを読み込めませんでした」と「もう一度読む」・「グループを足す」の小窓は開いている。小窓を閉じて「もう一度読む」を押すと、並びの口が 2 回目に 200 を返してグループ 3 つが出る", async ({
  page,
}) => {
  const { mk } = await mockAll(page);
  mk.queue("members", err(503, "E-PAGE-003"));
  await openAt(page, owner.token, ROUTE);
  await arrived(page);
  await expect(page.getByText("メンバーを読み込めませんでした")).toBeVisible();
  await expect(groups(page)).toHaveCount(0);
  // 小窓は並びが読めなくても開く（?add=group は頁が付いた時に 1 回読む・K-1414）。閉じてから「もう一度読む」を押す
  await expect(dlgAdd(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlgAdd(page)).toHaveCount(0);
  await page.getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(groups(page)).toHaveCount(3);
  await expect.poll(() => mk.count("members")).toBe(2);
});

test("K2013-UI-014 足す口が 503：小窓の中に赤い箱（role=alert）・小窓は開いたまま・名前と短い名前は残る。もう一度「足す」で 201 → 小窓が閉じ・知らせ。createScope は 2 回", async ({
  page,
}) => {
  const { mk } = await enter(page);
  mk.queue("createScope", err(503, "E-PAGE-003"));
  await nameF(page).fill("カスタマーサポート");
  await codeF(page).fill("cs");
  await submit(page).click();
  await expect(dlgAdd(page).getByRole("alert")).toBeVisible();
  await expect(nameF(page)).toHaveValue("カスタマーサポート");
  await expect(codeF(page)).toHaveValue("cs");
  await submit(page).click();
  await expect(toast(page)).toContainText("「カスタマーサポート」を足しました");
  await expect(dlgAdd(page)).toHaveCount(0);
  await expect.poll(() => mk.count("createScope")).toBe(2);
});

// ---------------------------------------------------------------- 操作の揺れ・時間
test("K2013-UI-015 同じ道を続けて 2 回開く：1 回目に小窓を閉じ、もう一度道を開くと、また /members に着いて小窓が 1 つ開く（書きかけは無い：名前は空）", async ({
  page,
}) => {
  await enter(page);
  await nameF(page).fill("書きかけ");
  await page.keyboard.press("Escape");
  await expect(dlgAdd(page)).toHaveCount(0);
  await page.goto(ROUTE);
  await arrived(page);
  await expect(dlgAdd(page)).toHaveCount(1);
  await expect(nameF(page)).toHaveValue("");
});

test("K2013-UI-016 「足す」の二度押し：足す口の答えを止めた間、「足す」は押せず口は 1 回。放すと小窓が閉じる", async ({
  page,
}) => {
  const { mk } = await enter(page);
  await nameF(page).fill("カスタマーサポート");
  await codeF(page).fill("cs");
  const release = mk.hold("createScope");
  await submit(page).click();
  await expectDisabled(submit(page));
  await expect.poll(() => mk.count("createScope")).toBe(1);
  release();
  await expect(dlgAdd(page)).toHaveCount(0);
  await expect.poll(() => mk.count("createScope")).toBe(1);
});

// ---------------------------------------------------------------- 幅
for (const w of [375, 768, 1440])
  test(`K2013-UI-017 幅 ${w}：道を開いて小窓が開いた形で横のはみ出し 0（document の scrollWidth − clientWidth）・「足す」が画面の中に在る`, async ({
    page,
  }) => {
    await enter(page, w);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    const box = await submit(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(w);
  });

// ---------------------------------------------------------------- 置き場（ファイルを読む）
test("K2013-SRC-001 道の置き場は page.tsx 1 つだけで、小窓の部品も下絵も写さない：app/(work)/workspace/members/groups は page.tsx だけ・下絵（features/V2）とグループの小窓の部品（group-dialogs）と口の呼び（lib/api）を読み込まない・行き先の字 /members?add=group を持つ。下絵 features/V2/layers/mock.tsx は 8 つの状態のまま残る", () => {
  expect(existsSync(join(PAGE_DIR, "page.tsx")), "page.tsx が無い").toBe(true);
  expect(readdirSync(PAGE_DIR).sort()).toEqual(["page.tsx"]);
  const src = readFileSync(join(PAGE_DIR, "page.tsx"), "utf8");
  expect(src).toContain("/members?add=group");
  for (const bad of ["@/features/V2", "group-dialogs", "@/lib/api", "fetch("])
    expect(src.includes(bad), `page.tsx に ${bad}`).toBe(false);
  const mock = readFileSync(join(WEB, "features/V2/layers/mock.tsx"), "utf8");
  const keys = [...mock.matchAll(/^\s+key: "([a-z-]+)",$/gm)].map((m) => m[1]);
  expect(keys).toEqual(["default", "add-error", "layer-add", "edit", "order", "layers", "closed", "no-access"]);
});
