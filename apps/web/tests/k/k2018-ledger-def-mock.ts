// K-2018「台帳の形 /settings/ledgers」の画面の試験 2 本（k2018-ledger-def.spec.ts・k2018-ledger-def-more.spec.ts）が分け合う作り物の口と的。
//   ログインと外枠は本物。台帳の形の口（/api/v1/ledger-defs とその下）だけを網の手前で差し替える。口の振る舞いそのもの（版・権限・値が消える・頼み）は
//   口の試験 apps/api/test/features/F9/ledger-def*.test.ts が持つ。
//   テストはチケットを作る人が書き、実装する人は変えない。
import type { Page, Route } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { openAt } from "./f10-kit";

export const PATH = "/settings/ledgers";
export const WIDTHS = [375, 768, 1440] as const;
export const id = (n: number): string => `0193c5a0-0000-7000-8000-${String(0x2018_0000 + n).padStart(12, "0")}`;
export const SALES = { id: id(1), name: "営業", color: "blue" };
export const DEV = { id: id(2), name: "受託開発", color: "teal" };

export const ACCT = { id: id(3), name: "経理", color: "amber" };
/** グループの口の答え（会社のいちばん上は parent_id が null） */
export const SCOPES = [
  { id: id(9), name: "会社", color: "gray", parent_id: null, position: 1 },
  { ...SALES, parent_id: id(9), position: 1 },
  { ...DEV, parent_id: id(9), position: 2 },
  { ...ACCT, parent_id: id(9), position: 3 },
];

export interface StageA {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
export interface FieldA {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  options: string[] | null;
  role: string | null;
  position: number;
}
export interface FillA {
  id: string;
  ledger_id: string;
  field_id: string;
  status: string;
  total: number;
  filled: number;
}
export interface DefA {
  id: string;
  name: string;
  version: number;
  group: typeof SALES | null;
  count: number;
  can_edit: boolean;
  stages: StageA[];
  fields: FieldA[];
  layouts: string[];
  list_columns: string[];
  summary: unknown[];
  fills: FillA[];
}
export interface MetaA {
  can_manage: boolean;
  ai: { name: string; stopped: boolean } | null;
  field_types: { key: string; label: string; has_options: boolean }[];
  limits: Record<string, number>;
}
export const FIELD_TYPES: MetaA["field_types"] = [
  { key: "text", label: "文字", has_options: false },
  { key: "money", label: "金額（円）", has_options: false },
  { key: "percent", label: "割合（%）", has_options: false },
  { key: "select", label: "選択", has_options: true },
  { key: "member", label: "メンバー", has_options: false },
  { key: "date", label: "日付", has_options: false },
  { key: "link", label: "リンク", has_options: false },
];
export const metaOf = (o: Partial<MetaA> = {}): MetaA => ({
  can_manage: true,
  ai: null,
  field_types: FIELD_TYPES,
  limits: { ledgers: 50, stages: 20, fields: 50, options: 30, name_chars: 40, option_chars: 40, summary_parts: 4 },
  ...o,
});
const stages = (base: number, rows: [string, string, boolean?][]): StageA[] =>
  rows.map(([name, color_key, done], i) => ({
    id: id(base + i),
    name,
    color_key,
    done: done === true,
    position: i + 1,
  }));
const fields = (base: number, rows: [string, string, boolean, (string[] | null)?, (string | null)?][]): FieldA[] =>
  rows.map(([name, type, required, options, role], i) => ({
    id: id(base + i),
    key: `f_${String(base + i).padStart(8, "0")}`,
    name,
    type,
    required,
    options: options ?? null,
    role: role ?? null,
    position: i + 1,
  }));
const REST = { layouts: ["board", "list"], list_columns: [], summary: [], fills: [] };
/** 下絵の見本と同じ 3 つの台帳（営業の案件・受託開発の制作の進み・会社の全部の問い合わせ） */
export const three = (): DefA[] => [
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
      ["案件名", "text", true, null, "title"],
      ["金額", "money", true, null, "amount"],
      ["確度", "percent", false],
      ["出どころ", "select", false, ["紹介", "問い合わせ", "既存のお客様"]],
      ["担当", "member", true, null, "owner"],
    ]),
    ...REST,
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
    ...REST,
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
    ...REST,
  },
];

export interface Reply {
  status: number;
  body: unknown;
}
export interface Mock {
  defs: DefA[];
  meta: MetaA;
  reads: number;
  /** 保存の口に来た体（道の id つき） */
  saves: { id: string; body: Record<string, unknown> }[];
  /** 頼む口に来た体 */
  asks: unknown[];
  /** 台帳を足す口に来た体（K-2064） */
  creates: Record<string, unknown>[];
  /** グループの口（listScopes）を読んだ回数と、次の答え（1 回だけ） */
  scopeReads: number;
  scopesNext: Reply | null;
  /** 次の保存・次の頼むの答えを替える（1 回だけ） */
  failNext: Reply | null;
  createNext: Reply | null;
  askNext: Reply | null;
  /** 書く口（保存・頼む）の答えを止める（hold を呼ぶと答える） */
  hold: (() => void) | null;
  held: Promise<void> | null;
}
/** 台帳の形の口を差し替える。保存は、渡された段階と項目で持っている台帳を替え、version を 1 上げて答える */
export async function mockLedgerDefs(page: Page, o: { defs?: DefA[]; meta?: Partial<MetaA> } = {}): Promise<Mock> {
  const m: Mock = {
    defs: o.defs ?? three(),
    meta: metaOf(o.meta),
    reads: 0,
    saves: [],
    asks: [],
    creates: [],
    scopeReads: 0,
    scopesNext: null,
    failNext: null,
    createNext: null,
    askNext: null,
    hold: null,
    held: null,
  };
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  // 「台帳を足す」小窓のグループ（K-2064）：会社のいちばん上 1 つと、その下の 3 つ
  await page.route(/\/api\/v1\/scopes(\?.*)?$/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    m.scopeReads += 1;
    const f = m.scopesNext;
    m.scopesNext = null;
    return f ? json(route, f.status, f.body) : json(route, 200, { data: SCOPES, meta: {} });
  });
  await page.route(/\/api\/v1\/ledger-defs(\/[^/?]+)?(\?.*)?$/, async (route) => {
    const req = route.request();
    const target = new URL(req.url()).pathname.split("/").pop()!;
    if (req.method() === "GET") {
      m.reads += 1;
      return json(route, 200, { data: m.defs, meta: m.meta });
    }
    if (req.method() === "POST" && target === "ask") {
      m.asks.push(req.postDataJSON());
      if (m.held) await m.held;
      const f = m.askNext;
      m.askNext = null;
      return f ? json(route, f.status, f.body) : json(route, 200, { data: { asked: 1 } });
    }
    if (req.method() === "POST" && target === "ledger-defs") {
      const sent = req.postDataJSON() as Record<string, unknown>;
      m.creates.push(sent);
      if (m.held) await m.held;
      const f = m.createNext;
      m.createNext = null;
      if (f) return json(route, f.status, f.body);
      const scope = SCOPES.find((x) => x.id === sent["scope_id"]);
      const made: DefA = {
        id: id(20 + m.creates.length),
        name: String(sent["name"]),
        version: 1,
        group: scope ? { id: scope.id, name: scope.name, color: scope.color } : null,
        count: 0,
        can_edit: true,
        stages: [],
        fields: [],
        ...REST,
      };
      m.defs = [...m.defs, made];
      return json(route, 201, { data: made });
    }
    if (req.method() !== "PATCH") return json(route, 405, { error: "method_not_allowed" });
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
        key: cur.fields.find((f) => f.id === x.id)?.key ?? `f_${String(950 + i).padStart(8, "0")}`,
        name: x.name!,
        type: x.type!,
        required: x.required === true,
        options: x.options ?? null,
        role: x.role ?? null,
        position: i + 1,
      })),
    };
    m.defs = m.defs.map((d) => (d.id === target ? next : d));
    return json(route, 200, { data: next });
  });
  return m;
}
export const holdWrites = (m: Mock): void => {
  m.held = new Promise<void>((done) => {
    m.hold = done;
  });
};

export const stageList = (page: Page) => page.getByRole("list", { name: "段階の並び", exact: true });
export const stageRows = (page: Page) => stageList(page).getByRole("listitem");
export const fieldTable = (page: Page) => page.getByRole("table", { name: "項目の一覧", exact: true });
export const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const saveBtn = (page: Page) => btn(page, "保存する");
export const stageNames = async (page: Page): Promise<string[]> =>
  stageRows(page).locator(".k-color-tag").allInnerTexts();
export const aiCard = (page: Page) => page.locator('.k-v2-card[data-tone="ai"]');
export const cardTitles = (page: Page) => page.locator(".k-v2-card-title");

export type Owner = Awaited<ReturnType<typeof signupViaApi>>;
export const signupOwner = (): Promise<Owner> => signupViaApi("台帳の形 QA 社");
/** 口を差し替えて開く */
export async function openDefs(
  page: Page,
  owner: Owner,
  o: Parameters<typeof mockLedgerDefs>[1] = {},
  path = PATH,
  width = 1440,
): Promise<Mock> {
  const m = await mockLedgerDefs(page, o);
  await openAt(page, owner.token, path, width);
  return m;
}
