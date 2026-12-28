// K-2018「台帳の形 /settings/ledgers を口 listLedgerDefs・updateLedgerDef につなぐ」の画面の試験（実 Chrome・実装より先に積む）。
//   正の絵：下絵 /dev/mock/v2/v2-ledger-def の default・group-other・company-wide・empty・forbidden（apps/web/features/V2/ledger-def/）。
//   ログインと外枠は本物。台帳の形の口（/api/v1/ledger-defs）だけを網の手前で差し替える。口の振る舞いそのもの（版・権限・値が消える）は
//   口の試験 apps/api/test/features/F9/ledger-def.test.ts が持つ。ここは「画面が口の答えをどう出し、何を送るか」を見る。
//   行 ID（K2018-UI-…）は 11_tickets/K-2018.md の行の表に 1 対 1 で結ぶ。待つのは要素と口の数（固定の待ちは使わない）。
//   テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。
import { expect, test, type Page, type Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { openAt, overflowX } from "./f10-kit";
import { msg } from "./settings-mock";

const PATH = "/settings/ledgers";
const WIDTHS = [375, 768, 1440] as const;
const id = (n: number): string => `0193c5a0-0000-7000-8000-${String(0x2018_0000 + n).padStart(12, "0")}`;
const SALES = { id: id(1), name: "営業", color: "blue" };
const DEV = { id: id(2), name: "受託開発", color: "teal" };

interface StageA {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
interface FieldA {
  id: string;
  name: string;
  type: string;
  required: boolean;
  options: string[] | null;
  position: number;
}
interface DefA {
  id: string;
  name: string;
  version: number;
  group: typeof SALES | null;
  count: number;
  can_edit: boolean;
  stages: StageA[];
  fields: FieldA[];
}
const stages = (base: number, rows: [string, string, boolean?][]): StageA[] =>
  rows.map(([name, color_key, done], i) => ({ id: id(base + i), name, color_key, done: done === true, position: i + 1 }));
const fields = (base: number, rows: [string, string, boolean, string[]?][]): FieldA[] =>
  rows.map(([name, type, required, options], i) => ({
    id: id(base + i),
    name,
    type,
    required,
    options: options ?? null,
    position: i + 1,
  }));
/** 下絵の見本と同じ 3 つの台帳（営業の案件・受託開発の制作の進み・会社の全部の問い合わせ） */
const three = (): DefA[] => [
  {
    id: id(10),
    name: "案件",
    version: 4,
    group: SALES,
    count: 6,
    can_edit: true,
    stages: stages(100, [
      ["問い合わせ", "gray"],
      ["提案", "blue"],
      ["見積", "amber"],
      ["受注", "green", true],
      ["失注", "red", true],
    ]),
    fields: fields(200, [
      ["案件名", "text", true],
      ["金額", "money", true],
      ["確度", "percent", false],
      ["出どころ", "select", false, ["紹介", "問い合わせ", "既存のお客様"]],
      ["担当", "member", true],
    ]),
  },
  {
    id: id(11),
    name: "制作の進み",
    version: 1,
    group: DEV,
    count: 3,
    can_edit: true,
    stages: stages(300, [
      ["要件", "gray"],
      ["実装", "indigo"],
      ["納品", "green", true],
    ]),
    fields: fields(400, [
      ["納期", "date", true],
      ["置き場", "link", false],
    ]),
  },
  {
    id: id(12),
    name: "問い合わせ",
    version: 1,
    group: null,
    count: 4,
    can_edit: true,
    stages: stages(500, [
      ["受けた", "gray"],
      ["返した", "green", true],
    ]),
    fields: fields(600, [["件名", "text", true]]),
  },
];

interface Mock {
  defs: DefA[];
  reads: number;
  /** 保存の口に来た体（道の id つき） */
  saves: { id: string; body: Record<string, unknown> }[];
  /** 次の保存の答えを替える（1 回だけ） */
  failNext: { status: number; body: unknown } | null;
  /** 保存の答えを止める（返した関数を呼ぶと答える） */
  hold: (() => void) | null;
  held: Promise<void> | null;
}
/** 台帳の形の口を差し替える。保存は、渡された段階と項目で持っている台帳を替え、version を 1 上げて答える */
async function mockLedgerDefs(page: Page, o: { defs?: DefA[]; canManage?: boolean } = {}): Promise<Mock> {
  const m: Mock = { defs: o.defs ?? three(), reads: 0, saves: [], failNext: null, hold: null, held: null };
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route(/\/api\/v1\/ledger-defs(\/[^/?]+)?(\?.*)?$/, async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      m.reads += 1;
      return json(route, 200, { data: m.defs, meta: { can_manage: o.canManage ?? true } });
    }
    if (req.method() !== "PATCH") return json(route, 405, { error: "method_not_allowed" });
    const target = new URL(req.url()).pathname.split("/").pop()!;
    const body = req.postDataJSON() as Record<string, unknown>;
    m.saves.push({ id: target, body });
    if (m.held) await m.held;
    if (m.failNext) {
      const f = m.failNext;
      m.failNext = null;
      return json(route, f.status, f.body);
    }
    const cur = m.defs.find((d) => d.id === target)!;
    const next: DefA = {
      ...cur,
      version: cur.version + 1,
      stages: (body["stages"] as Partial<StageA>[]).map((x, i) => ({
        id: x.id ?? id(900 + i),
        name: x.name!,
        color_key: x.color_key!,
        done: x.done === true,
        position: i + 1,
      })),
      fields: (body["fields"] as Partial<FieldA>[]).map((x, i) => ({
        id: x.id ?? id(950 + i),
        name: x.name!,
        type: x.type!,
        required: x.required === true,
        options: x.options ?? null,
        position: i + 1,
      })),
    };
    m.defs = m.defs.map((d) => (d.id === target ? next : d));
    return json(route, 200, { data: next });
  });
  return m;
}
const holdSaves = (m: Mock): void => {
  m.held = new Promise<void>((done) => {
    m.hold = done;
  });
};

const stageList = (page: Page) => page.getByRole("list", { name: "段階の並び", exact: true });
const stageRows = (page: Page) => stageList(page).getByRole("listitem");
const fieldTable = (page: Page) => page.getByRole("table", { name: "項目の一覧", exact: true });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const saveBtn = (page: Page) => btn(page, "保存する");
const stageNames = async (page: Page): Promise<string[]> => stageRows(page).locator(".k-color-tag").allInnerTexts();

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("台帳の形 QA 社");
});
/** 口を差し替えて開き、段階の並びが出るまで待つ */
async function openDefs(page: Page, o: Parameters<typeof mockLedgerDefs>[1] = {}, path = PATH, width = 1440) {
  const m = await mockLedgerDefs(page, o);
  await openAt(page, owner.token, path, width);
  return m;
}

test("K2018-UI-001 通常：題「台帳の形」・「どのグループの台帳か」は最初のグループ（営業）・タブ「案件 6 件」・見出し「営業の台帳「案件」の段階」・段階 5 行が口の並びで出て「n 番目」（終わりの段階は「n 番目・終わりの段階」）・項目 5 行に種類の字（文字・金額（円）・割合（%）・選択（紹介／問い合わせ／既存のお客様）・メンバー）と必須の印・「既存への影響」に 6 件・右の箱に 3 つの台帳の段階。口は読む 1 回だけ", async ({
  page,
}) => {
  const m = await openDefs(page);
  await expect(page.getByRole("heading", { level: 1, name: "台帳の形", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "案件 6 件", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "営業の台帳「案件」の段階", exact: true })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(5);
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "見積", "受注", "失注"]);
  await expect(stageRows(page).nth(1)).toContainText("2 番目");
  await expect(stageRows(page).nth(3)).toContainText("4 番目・終わりの段階");
  const rows = fieldTable(page).locator("tbody tr");
  await expect(rows).toHaveCount(5);
  const want: [string, string, string][] = [
    ["案件名", "文字", "必須"],
    ["金額", "金額（円）", "必須"],
    ["確度", "割合（%）", "—"],
    ["出どころ", "選択（紹介／問い合わせ／既存のお客様）", "—"],
    ["担当", "メンバー", "必須"],
  ];
  for (const [i, cells] of want.entries()) for (const c of cells) await expect(rows.nth(i)).toContainText(c);
  await expect(page.getByText("営業の台帳「案件」には 6 件あります", { exact: false })).toBeVisible();
  const all = page.getByRole("list", { name: "グループごとの台帳と段階", exact: true });
  await expect(all.getByRole("listitem")).toHaveCount(3);
  await expect(all.locator('[aria-current="true"]')).toContainText("案件");
  expect(m.reads).toBe(1);
  expect(m.saves.length).toBe(0);
});

test("K2018-UI-002 グループと台帳を選ぶ：「どのグループの台帳か」で受託開発を選ぶと、タブ「制作の進み 3 件」・見出し「受託開発の台帳「制作の進み」の段階」・段階 3 行・項目 2 行（日付・リンク）に替わる。「会社の全部で使う台帳」を選ぶと見出し「会社の全部の台帳「問い合わせ」の段階」。口は読み直さない", async ({
  page,
}) => {
  const m = await openDefs(page);
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /受託開発/ }).click();
  await expect(page.getByRole("tab", { name: "制作の進み 3 件", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "受託開発の台帳「制作の進み」の段階", exact: true })).toBeVisible();
  expect(await stageNames(page)).toEqual(["要件", "実装", "納品"]);
  await expect(fieldTable(page).locator("tbody tr")).toHaveCount(2);
  await expect(fieldTable(page)).toContainText("日付");
  await expect(fieldTable(page)).toContainText("リンク");
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /会社の全部で使う台帳/ }).click();
  await expect(page.getByRole("heading", { name: "会社の全部の台帳「問い合わせ」の段階", exact: true })).toBeVisible();
  expect(m.reads).toBe(1);
});

test("K2018-UI-003 入口：/settings/ledgers?ledger=<制作の進みの id> で開くと、受託開発の「制作の進み」が選ばれている。無い id なら最初の台帳（営業の案件）", async ({
  page,
}) => {
  await openDefs(page, {}, `${PATH}?ledger=${id(11)}`);
  await expect(page.getByRole("heading", { name: "受託開発の台帳「制作の進み」の段階", exact: true })).toBeVisible();
  await page.goto(`${PATH}?ledger=${id(999)}`);
  await expect(page.getByRole("heading", { name: "営業の台帳「案件」の段階", exact: true })).toBeVisible();
});

test("K2018-UI-004 消して保存する：段階「見積」の × と項目「確度」の × を押すと行が消える（口は呼ばない）。「保存する」で、口に version 4 と、残した段階 4 つ・項目 4 つを今の id つきで今の順に 1 回送る。答えが来ると「台帳の形を保存しました」が出て、段階 4 行・項目 4 行のまま", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  await btn(page, "追加項目「確度」を消す").click();
  await expect(stageRows(page)).toHaveCount(4);
  await expect(fieldTable(page).locator("tbody tr")).toHaveCount(4);
  expect(m.saves.length).toBe(0);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  const sent = m.saves[0]!;
  expect(sent.id).toBe(id(10));
  expect(sent.body["version"]).toBe(4);
  expect((sent.body["stages"] as StageA[]).map((x) => [x.id, x.name, x.color_key, x.done])).toEqual([
    [id(100), "問い合わせ", "gray", false],
    [id(101), "提案", "blue", false],
    [id(103), "受注", "green", true],
    [id(104), "失注", "red", true],
  ]);
  expect((sent.body["fields"] as FieldA[]).map((x) => [x.id, x.type])).toEqual([
    [id(200), "text"],
    [id(201), "money"],
    [id(203), "select"],
    [id(204), "member"],
  ]);
  expect((sent.body["fields"] as FieldA[])[2]!.options).toEqual(["紹介", "問い合わせ", "既存のお客様"]);
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "受注", "失注"]);
  expect(m.saves.length).toBe(1);
});

test("K2018-UI-005 続けて保存する：1 回保存した後にもう 1 つ段階を消して保存すると、口に送る version は答えで来た 5", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  await saveBtn(page).click();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  await btn(page, "段階「失注」を消す").click();
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(2);
  expect(m.saves[1]!.body["version"]).toBe(5);
  expect((m.saves[1]!.body["stages"] as StageA[]).length).toBe(3);
});

test("K2018-UI-006 やめる・替える：段階を 1 つ消して「やめる」を押すと 5 行に戻る。段階を 1 つ消したまま別のグループを選んで戻っても 5 行に戻る。どちらも保存の口を呼ばない。変えていない時の「保存する」「やめる」は押せない形", async ({
  page,
}) => {
  const m = await openDefs(page);
  await expect(saveBtn(page)).toHaveAttribute("aria-disabled", "true");
  await expect(btn(page, "やめる")).toHaveAttribute("aria-disabled", "true");
  await btn(page, "段階「見積」を消す").click();
  await expect(stageRows(page)).toHaveCount(4);
  await expect(saveBtn(page)).not.toHaveAttribute("aria-disabled", "true");
  await btn(page, "やめる").click();
  await expect(stageRows(page)).toHaveCount(5);
  await btn(page, "段階「提案」を消す").click();
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /受託開発/ }).click();
  await expect(stageRows(page)).toHaveCount(3);
  await page.getByLabel("どのグループの台帳か", { exact: true }).click();
  await page.getByRole("option", { name: /営業/ }).click();
  await expect(stageRows(page)).toHaveCount(5);
  expect(m.saves.length).toBe(0);
});

test("K2018-UI-007 並べ替える：段階「問い合わせ」のつまみに焦点を置き、Enter でつかみ ↓ を 2 回・Enter で決めると、行が 提案・見積・問い合わせ・受注・失注 の順になる（口は呼ばない）。保存すると、その順で段階を送る。つかんで Esc なら元の順", async ({
  page,
}) => {
  const m = await openDefs(page);
  const grip = () => btn(page, "段階「問い合わせ」をつかんで並べ替える");
  await grip().focus();
  await page.keyboard.press("Enter");
  await expect(grip()).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  expect(await stageNames(page)).toEqual(["問い合わせ", "提案", "見積", "受注", "失注"]);
  await grip().focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect(await stageNames(page)).toEqual(["提案", "見積", "問い合わせ", "受注", "失注"]);
  await expect(stageRows(page).nth(2)).toContainText("3 番目");
  expect(m.saves.length).toBe(0);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  expect((m.saves[0]!.body["stages"] as StageA[]).map((x) => x.id)).toEqual([id(101), id(102), id(100), id(103), id(104)]);
});

test("K2018-UI-008 答えを待つ間：「保存する」を押してから答えが来るまで、「保存する」「やめる」と段階・項目の × は押せない形で、もう一度押しても口は 1 回。答えが来ると押せる形に戻る", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  holdSaves(m);
  await saveBtn(page).click();
  await expect.poll(() => m.saves.length).toBe(1);
  await expect(saveBtn(page)).toHaveAttribute("aria-disabled", "true");
  await expect(btn(page, "やめる")).toHaveAttribute("aria-disabled", "true");
  await expect(btn(page, "段階「提案」を消す")).toHaveAttribute("aria-disabled", "true");
  await saveBtn(page).dispatchEvent("click");
  m.hold!();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  expect(m.saves.length).toBe(1);
  await expect(btn(page, "段階「提案」を消す")).not.toHaveAttribute("aria-disabled", "true");
});

test("K2018-UI-009 版が違う：保存の答えが 409 E-LDG-002 なら、その番号の正本の文が出て、口を読み直し（読む 2 回）、消した行は読み直した形（5 行）に戻る。「台帳の形を保存しました」は出ない", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  m.failNext = { status: 409, body: { error: "conflict", code: "E-LDG-002" } };
  await saveBtn(page).click();
  await expect(page.getByText(msg("E-LDG-002"), { exact: false })).toBeVisible();
  await expect.poll(() => m.reads).toBe(2);
  await expect(stageRows(page)).toHaveCount(5);
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toHaveCount(0);
});

test("K2018-UI-010 保存の失敗：答えが 503 E-PAGE-003 なら正本の文が出て、消した後の形（4 行）は残り、「保存する」をもう一度押せる（2 回目は 200 で「台帳の形を保存しました」）。答えが 403 なら権限が無い文が出て、行は 4 行のまま", async ({
  page,
}) => {
  const m = await openDefs(page);
  await btn(page, "段階「見積」を消す").click();
  m.failNext = { status: 503, body: { error: "dependency", code: "E-PAGE-003" } };
  await saveBtn(page).click();
  await expect(page.getByText(msg("E-PAGE-003"), { exact: false })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(4);
  await saveBtn(page).click();
  await expect(page.getByText("台帳の形を保存しました", { exact: true })).toBeVisible();
  expect(m.saves.length).toBe(2);
  await btn(page, "段階「失注」を消す").click();
  m.failNext = { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
  await saveBtn(page).click();
  await expect(page.getByText("この台帳の形を変える権限がありません", { exact: false })).toBeVisible();
  await expect(stageRows(page)).toHaveCount(3);
});

test("K2018-UI-011 準備中の形：「台帳を足す」「段階を足す」「追加項目を足す」と段階の「名前を変える」は aria-disabled で title に「（準備中）」。押しても口を呼ばず、行は変わらない", async ({
  page,
}) => {
  const m = await openDefs(page);
  for (const name of ["台帳を足す", "段階を足す", "追加項目を足す"]) {
    await expect(btn(page, name)).toHaveAttribute("aria-disabled", "true");
    await expect(btn(page, name)).toHaveAttribute("title", `${name}（準備中）`);
  }
  const rename = btn(page, "段階「提案」の名前を変える");
  await expect(rename).toHaveAttribute("aria-disabled", "true");
  await expect(rename).toHaveAttribute("title", "名前を変える（準備中）");
  await rename.dispatchEvent("click");
  await btn(page, "段階を足す").dispatchEvent("click");
  await expect(stageRows(page)).toHaveCount(5);
  expect([m.reads, m.saves.length]).toEqual([1, 0]);
});

test("K2018-UI-012 0 個：口の data が空で can_manage が true なら「まだ台帳がありません」と準備中の「台帳を足す」だけが出て、グループを選ぶ欄・タブ・「保存する」は無い", async ({
  page,
}) => {
  await openDefs(page, { defs: [] });
  await expect(page.getByText("まだ台帳がありません", { exact: true })).toBeVisible();
  await expect(btn(page, "台帳を足す")).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByLabel("どのグループの台帳か", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);
});

test("K2018-UI-013 形を変えられない人：口の meta.can_manage が false なら「この画面を見る権限がありません」と「台帳へ戻る」（行き先 /records）が出て、段階・項目・「保存する」は出ない。保存の口は呼ばない", async ({
  page,
}) => {
  const m = await openDefs(page, { canManage: false });
  await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "台帳へ戻る", exact: true })).toHaveAttribute("href", "/records");
  await expect(stageList(page)).toHaveCount(0);
  await expect(saveBtn(page)).toHaveCount(0);
  expect(m.saves.length).toBe(0);
});

test("K2018-UI-014 書けない台帳：can_manage は true でも、選んだ台帳の can_edit が false なら、段階と項目は読めて、×・つまみ・「保存する」は押せない形（title「この台帳の形を変える権限がありません」）", async ({
  page,
}) => {
  const defs = three().map((d) => (d.id === id(10) ? { ...d, can_edit: false } : d));
  const m = await openDefs(page, { defs });
  await expect(stageRows(page)).toHaveCount(5);
  for (const name of ["段階「提案」を消す", "段階「提案」をつかんで並べ替える", "追加項目「確度」を消す"]) {
    await expect(btn(page, name)).toHaveAttribute("aria-disabled", "true");
    await expect(btn(page, name)).toHaveAttribute("title", "この台帳の形を変える権限がありません");
  }
  await btn(page, "段階「提案」を消す").dispatchEvent("click");
  await expect(stageRows(page)).toHaveCount(5);
  await expect(saveBtn(page)).toHaveAttribute("aria-disabled", "true");
  expect(m.saves.length).toBe(0);
});

test("K2018-UI-015 まだ無い物：自分のAI の案の札（data-tone が ai の札）と「AI は止まっています」の帯は出ない（AI が過去の分を埋める仕組みは別の葉）。右の札は 既存への影響・グループごとの段階・計算しないが、結果は持つ の 3 つ", async ({
  page,
}) => {
  await openDefs(page);
  await expect(stageRows(page)).toHaveCount(5);
  await expect(page.getByText("AI は止まっています", { exact: false })).toHaveCount(0);
  await expect(page.getByText("計算しないが、結果は持つ", { exact: true })).toBeVisible();
  await expect(page.locator('.k-v2-card[data-tone="ai"]')).toHaveCount(0);
  await expect(page.locator(".k-v2-card-title")).toHaveText(["既存への影響", "グループごとの段階", "計算しないが、結果は持つ"]);
});

test("K2018-UI-016 読めない：読む口が 503 なら、段階も「まだ台帳がありません」も出ず、E-PAGE-003 の正本の文が出る", async ({
  page,
}) => {
  await page.route(/\/api\/v1\/ledger-defs(\?.*)?$/, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "dependency", code: "E-PAGE-003" }),
    }),
  );
  await openAt(page, owner.token, PATH);
  await expect(page.getByText(msg("E-PAGE-003"), { exact: false })).toBeVisible();
  await expect(stageList(page)).toHaveCount(0);
  await expect(page.getByText("まだ台帳がありません", { exact: true })).toHaveCount(0);
});

for (const w of WIDTHS) {
  test(`K2018-UI-017 幅 ${w}：通常・0 個・形を変えられない人のどれも、横にはみ出さない（scrollWidth - clientWidth が 1 以下）`, async ({
    page,
  }) => {
    await openDefs(page, {}, PATH, w);
    await expect(stageRows(page)).toHaveCount(5);
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
    await page.unrouteAll({ behavior: "wait" });
    await mockLedgerDefs(page, { defs: [] });
    await page.reload();
    await expect(page.getByText("まだ台帳がありません", { exact: true })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
    await page.unrouteAll({ behavior: "wait" });
    await mockLedgerDefs(page, { canManage: false });
    await page.reload();
    await expect(page.getByText("この画面を見る権限がありません", { exact: false })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(1);
  });
}
