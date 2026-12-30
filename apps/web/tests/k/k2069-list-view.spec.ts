// K-2069「一覧を状態・担当でまとめる」「グループの全員の既定にする」の画面の試験（実 Chrome・D-220.2・D-220.3）。
//   口は網の手前で差し替える（list-mock.ts の mockList の上に、外枠の口と setScopeListView の口だけを重ねる）。固定の待ちは使わない。
//   行 ID は 11_tickets/K-2069.md の表と 1 対 1
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SALES, item, mockList, ok, open, rowsOf, table, type ListMock, type Reply } from "./list-mock";
import { shellData } from "./shell-answer";

const ALL = "/tickets?view=all";
const SCOPED = `/tickets?scope=${SALES}`;
const GROUP_KEY = "kaname.ticket-list.group";
const DENSITY_KEY = "kaname.f7.list-density";
const SWITCH = "この見え方をグループの全員の既定にする";
const TODO = "55555555-0000-4000-8000-00000000000a";
const DOING = "55555555-0000-4000-8000-00000000000b";
const NINE = ["kind", "number", "title", "stage", "assignee", "scope", "due", "estimate", "updated"];

const settings = async (page: Page): Promise<Locator> => {
  await page.getByRole("button", { name: "表示設定", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  await expect(dlg).toBeVisible();
  return dlg;
};
const groupBtn = (dlg: Locator, name: string): Locator =>
  dlg.getByRole("group", { name: "まとめる", exact: true }).getByRole("button", { name, exact: true });
const heads = (page: Page) => table(page).locator("tr.k-list-section[data-group]");
const last = (m: ListMock, key: string) => m.listCalls.at(-1)?.get(key) ?? null;
const stored = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);
/** 見出しと行を上から順に（見出しは「# 字」・行は題名） */
const layout = (page: Page) =>
  table(page)
    .locator("tbody tr")
    .evaluateAll((trs) =>
      trs
        .filter((tr) => tr.matches("[data-group], [data-ticket]"))
        .map((tr) =>
          tr.matches("[data-group]")
            ? `# ${(tr.textContent ?? "").trim()}`
            : (/チケット \d+/.exec(tr.textContent ?? "")?.[0] ?? "?"),
        ),
    );

const STAGE_HEADS = [
  { id: TODO, name: "未着手", count: 2 },
  { id: DOING, name: "作業中", count: 2 },
  { id: null, name: null, count: 1 },
];
const inStage = (i: number, id: string | null, name: string) =>
  item(i, { group_id: id, stage: id === null ? null : { id, name, key: "k" } });
const PAGE_1 = [inStage(1, TODO, "未着手"), inStage(2, TODO, "未着手"), inStage(3, DOING, "作業中")];
const PAGE_2 = [inStage(4, DOING, "作業中"), inStage(5, null, "")];
/** group_by=stage なら 2 頁に割ったまとまり、ほかは 3 件 */
const byStage = (q: URLSearchParams): Reply => {
  if (q.get("group_by") !== "stage") return ok([item(1), item(2), item(3)], { next_cursor: null });
  return q.get("cursor")
    ? ok(PAGE_2, { next_cursor: null, groups: STAGE_HEADS })
    : ok(PAGE_1, { next_cursor: "c1", groups: STAGE_HEADS });
};

interface GroupMock {
  m: ListMock;
  /** 今の既定（口が覚えている値） */
  look: unknown;
  can: boolean;
  puts: unknown[];
  /** 次の PUT の答え（"cut" は通信が切れる）。空なら成功 */
  next: (Reply | "cut")[];
}
async function mockGroup(page: Page, o: { look?: unknown; can?: boolean } = {}): Promise<GroupMock> {
  const m = await mockList(page, { list: byStage });
  const g: GroupMock = { m, look: o.look ?? null, can: o.can ?? true, puts: [], next: [] };
  await page.route(/\/api\/v1\/shell(\?|$)/, async (route) => {
    const base = shellData();
    const groups = base.groups.map((x) => ({ ...x, list_view: g.look, can_set_list_view: g.can }));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { ...base, groups } }),
    });
  });
  await page.route(/\/api\/v1\/scopes\/[^/]+\/list_view$/, async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    g.puts.push({ method: route.request().method(), path: new URL(route.request().url()).pathname, body });
    const forced = g.next.shift();
    if (forced === "cut") return route.abort();
    if (!forced) {
      const { on, ...look } = body;
      g.look = on === true ? look : null;
    }
    const r = forced ?? ok({ id: SALES, list_view: g.look });
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return g;
}
const LOOK = { group_by: "stage", density: "tight", sort: "due_on", columns: ["number", "title", "stage"] };

test("K2069-UI-001 「状態」でまとめる：口に group_by=stage（tree は付けない）。見出しに名前と全部の件数・状態の無い行は「状態なし」。このブラウザに覚え、開き直しても同じ。「親子」に戻すと見出しが消え group_by も外れる", async ({
  page,
}) => {
  const m = await mockList(page, { list: byStage });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(3);
  let dlg = await settings(page);
  await groupBtn(dlg, "状態").click();
  await expect(groupBtn(dlg, "状態")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => ["group_by", "tree", "limit"].map((k) => last(m, k))).toEqual(["stage", null, "50"]);
  await expect
    .poll(() => layout(page))
    .toEqual(["# 未着手 2 件", "チケット 1", "チケット 2", "# 作業中 2 件", "チケット 3"]);
  expect(await stored(page, GROUP_KEY)).toBe("state");
  await page.reload();
  await expect(heads(page)).toHaveCount(2);
  await expect(table(page)).not.toHaveAttribute("data-tree");
  dlg = await settings(page);
  await groupBtn(dlg, "親子").click();
  await expect(heads(page)).toHaveCount(0);
  await expect.poll(() => [last(m, "group_by"), last(m, "tree")]).toEqual([null, "true"]);
});

test("K2069-UI-002 続きを読んでもまとまりが切れない：「もっと見る」の行は前の分の同じ見出しの下に入り、同じ見出しは 2 つ出ない。続きの問い合わせにも group_by が付く", async ({
  page,
}) => {
  const m = await mockList(page, { list: byStage });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(3);
  await groupBtn(await settings(page), "状態").click();
  await expect(heads(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "もっと見る" }).click();
  await expect(rowsOf(page)).toHaveCount(5);
  await expect.poll(() => [last(m, "cursor"), last(m, "group_by")]).toEqual(["c1", "stage"]);
  expect(await layout(page)).toEqual([
    "# 未着手 2 件",
    "チケット 1",
    "チケット 2",
    "# 作業中 2 件",
    "チケット 3",
    "チケット 4",
    "# 状態なし 1 件",
    "チケット 5",
  ]);
});

test("K2069-UI-003 「担当」でまとめる：口に group_by=assignee。見出しは担当者の名前と件数・担当の無い行は「担当者なし」", async ({
  page,
}) => {
  const who = "33333333-0000-4000-8000-000000000001";
  const m = await mockList(page, {
    list: (q) =>
      q.get("group_by") === "assignee"
        ? ok(
            [
              item(1, { group_id: who, assignee: { id: who, display_name: "鈴木" } }),
              item(2, { group_id: null, assignee: null }),
            ],
            {
              next_cursor: null,
              groups: [
                { id: who, name: "鈴木", count: 1 },
                { id: null, name: null, count: 1 },
              ],
            },
          )
        : ok([item(1), item(2)], { next_cursor: null }),
  });
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(2);
  await groupBtn(await settings(page), "担当").click();
  await expect.poll(() => last(m, "group_by")).toBe("assignee");
  await expect.poll(() => layout(page)).toEqual(["# 鈴木 1 件", "チケット 1", "# 担当者なし 1 件", "チケット 2"]);
});

test("K2069-UI-004 マネージャーが既定にする：今の見え方の 4 つ（まとめる・1 行の高さ・並べ方・列）を口に 1 回送り、入った形になる。開き直しても入ったまま。切ると { on: false } だけを送り、既定が無くなる", async ({
  page,
}) => {
  const g = await mockGroup(page);
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(3);
  let dlg = await settings(page);
  await groupBtn(dlg, "状態").click();
  await dlg.getByRole("button", { name: "詰める", exact: true }).click();
  const sw = () => dlg.getByRole("switch", { name: SWITCH, exact: true });
  await expect(sw()).toHaveAttribute("aria-checked", "false");
  await sw().click();
  const path = `/api/v1/scopes/${SALES}/list_view`;
  await expect
    .poll(() => g.puts)
    .toEqual([
      {
        method: "PUT",
        path,
        body: { on: true, group_by: "stage", density: "tight", sort: "updated_at", columns: NINE },
      },
    ]);
  await expect(sw()).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(heads(page)).toHaveCount(2);
  dlg = await settings(page);
  await expect(sw()).toHaveAttribute("aria-checked", "true");
  await sw().click();
  await expect.poll(() => g.puts.at(-1)).toEqual({ method: "PUT", path, body: { on: false } });
  await expect(sw()).toHaveAttribute("aria-checked", "false");
  expect(g.look).toBeNull();
});

test("K2069-UI-005 自分で何も変えていない人には、グループの既定が効く：まとめる・1 行の高さ・並べ方・列の 4 つとも既定の形で開き、このブラウザには何も覚えない", async ({
  page,
}) => {
  const g = await mockGroup(page, { look: LOOK, can: false });
  await open(page, SCOPED);
  await expect(heads(page)).toHaveCount(2);
  await expect.poll(() => [last(g.m, "group_by"), last(g.m, "sort")]).toEqual(["stage", "due_on"]);
  await expect(page.locator("html")).toHaveAttribute("data-list-density", "tight");
  await expect(table(page).getByRole("columnheader", { name: "担当者" })).toHaveCount(0);
  await expect(table(page).getByRole("columnheader", { name: "状態" })).toHaveCount(1);
  expect([await stored(page, GROUP_KEY), await stored(page, DENSITY_KEY)]).toEqual([null, null]);
});

test("K2069-UI-006 自分で変えた物は自分の物が勝ち（既定の「状態」より自分の「なし」・変えていない高さは既定のまま）、「はじめに戻す」でグループの既定に戻る。自分の操作で既定の口は呼ばない", async ({
  page,
}) => {
  const g = await mockGroup(page, { look: LOOK, can: false });
  await open(page, SCOPED);
  await expect(heads(page)).toHaveCount(2);
  let dlg = await settings(page);
  await groupBtn(dlg, "なし").click();
  await expect(heads(page)).toHaveCount(0);
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(page.locator("html")).toHaveAttribute("data-list-density", "tight");
  await expect(heads(page)).toHaveCount(0);
  dlg = await settings(page);
  await expect(groupBtn(dlg, "なし")).toHaveAttribute("aria-pressed", "true");
  await dlg.getByRole("button", { name: "はじめに戻す", exact: true }).click();
  await expect(groupBtn(dlg, "状態")).toHaveAttribute("aria-pressed", "true");
  await expect(heads(page)).toHaveCount(2);
  expect(await stored(page, GROUP_KEY)).toBeNull();
  expect(g.puts).toEqual([]);
});

test("K2069-UI-007 決められない人には押せない形と訳：マネージャーでない人は「グループの既定にできるのはマネージャーです」。押しても口は呼ばない", async ({
  page,
}) => {
  const g = await mockGroup(page, { can: false });
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(3);
  const sw = (await settings(page)).getByRole("switch", { name: SWITCH, exact: true });
  await expect(sw).toHaveAttribute("aria-disabled", "true");
  await expect(sw).toHaveAttribute("title", "グループの既定にできるのはマネージャーです");
  await sw.click({ force: true });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  expect(g.puts).toEqual([]);
});

test("K2069-UI-008 口が断る（403）・落ちている（503）・通信が切れた：赤い文を箱の中に出し、切れたまま。もう一度押すと通り、文が消える", async ({
  page,
}) => {
  const g = await mockGroup(page);
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(3);
  const dlg = await settings(page);
  const sw = dlg.getByRole("switch", { name: SWITCH, exact: true });
  const bad: (Reply | "cut")[] = [
    { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } },
    { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } },
    "cut",
  ];
  for (const [i, r] of bad.entries()) {
    g.next = [r];
    await sw.click();
    await expect.poll(() => g.puts.length).toBe(i + 1);
    await expect(dlg.getByRole("alert")).not.toBeEmpty();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(sw).not.toHaveAttribute("aria-busy", "true");
  }
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(dlg.getByRole("alert")).toHaveCount(0);
});

test("K2069-UI-009 既定の値に知らない言葉が在っても画面は壊れず、既定が無い時と同じ（親子の一覧）で開く", async ({
  page,
}) => {
  const g = await mockGroup(page, { look: { ...LOOK, group_by: "client" } });
  await open(page, SCOPED);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => [last(g.m, "tree"), last(g.m, "group_by"), last(g.m, "sort")]).toEqual(["true", null, null]);
  await expect(groupBtn(await settings(page), "親子")).toHaveAttribute("aria-pressed", "true");
});
