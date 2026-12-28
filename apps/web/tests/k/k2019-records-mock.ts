// K-2019「台帳 /records・台帳の 1 件 /records/:id」の画面の試験の共通の道具。口は網の手前で差し替える：
//   GET    /api/v1/shell                       → 外枠（shell-answer.ts の形）
//   GET    /api/v1/ledger-defs                 → 台帳の形を読む口（K-2018 の持ち物 listLedgerDefs・形は 11_tickets/K-2018.md の「口の形」）
//       { data: [{ id, name, version, group: { id, name, color } | null, count, can_edit,
//                  stages: [{ id, name, color_key, done, position }], fields: [{ id, name, type, required, options, position }] }], meta: { can_manage } }
//       1 件の data の鍵は項目の id。並びで最初の金額の項目は 1 件の amount・最初のメンバーの項目は 1 件の owner を出す
//   GET    /api/v1/records?ledger_id=          → { data: 1 件[]（鍵 16）, meta: { count, limit, truncated, amount_total, can_add, wide } }（listLedgerRecords）
//   GET    /api/v1/records/:id                 → { data: 鍵 16 ＋ body・can_delete・log }（getLedgerRecord）
//   POST   /api/v1/records/:id/stage           ← { version, stage_id, occurred_on?, amount? } → 200 { data: 1 件の中身 }（moveLedgerRecordStage）
//   POST   /api/v1/records/import              ← { ledger_id, rows: [{ title }] } → 201 { data: { ledger_id, stage_id, count, ids } }（importLedgerRecords）
//   口の振る舞いそのもの（見える範囲・版・番号）は口の試験（apps/api/test/features/V2/ledger-records-*.test.ts）が持つ。
//   ここの差し替えは「画面が口の答えをどう出し、何を送るか」を見るための最小の作り。断りは決めた番号と正本の文のまま返す。
//   見本の値は下絵 apps/web/features/V2/records/sample.ts と同じ（営業の案件 6 件・金額の合計 9,476,000 円・止まっている 2 件）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page, type Request, type Route } from "@playwright/test";
import { shellReply } from "./shell-answer";

export const WS = "aaaaaaaa-0000-4000-8000-000000000001";
export const WIDTHS = [375, 768, 1440] as const;
export const TAKA = { id: "11111111-0000-4000-8000-000000000001", name: "高本 聖斗" };
export const SATO = { id: "11111111-0000-4000-8000-000000000002", name: "佐藤 花子" };
const uid = (head: string, n: number) => `${head}-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** 決めた番号の文（11_tickets/K-2019.md の表）。画面は番号から正本の文を出す */
export const MSG = {
  "E-REC-020": "ほかの人が先に変えました。読み直してから、もう一度やり直してください",
  "E-REC-021": "もうその段階です",
  "E-REC-022": "この台帳にはまだ段階がありません。先に台帳の形で段階を決めてください",
  "E-PAGE-001": "見つかりませんでした。消されたか、見る権限が無いかもしれません",
  "E-PAGE-003": "Kaname の調子が悪くなっています。運営が直しています。あなたの操作や PC の問題ではありません",
  FORBIDDEN: "この操作をする権限がありません。権限が変わったかもしれません。画面を読み直してください",
} as const;
/** 画面だけが出す文（口を呼ぶ前に断る・チケットの「前提と制約」） */
export const UI_TEXT = {
  excel: "Excel のファイルはまだ読めません。CSV で保存してから入れてください",
  notCsv: "入れられるのは CSV の顧客リストです",
  empty: "このファイルには、取り込める行がありません。1 行目に列の名前、2 行目から顧客を書いてください",
  tooMany: "一度に取り込めるのは 500 件までです。ファイルを分けてください",
  tooBig: "ファイルが大きすぎます（2 MB まで）",
} as const;

// ---------------------------------------------------------------- 台帳の形（K-2018 の読む口 listLedgerDefs の答え・11_tickets/K-2018.md の「口の形」）
export interface StageApi {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
export interface FieldApi {
  id: string;
  name: string;
  type: "text" | "money" | "percent" | "select" | "member" | "date" | "link";
  required: boolean;
  options: string[] | null;
  position: number;
}
export interface LedgerApi {
  id: string;
  name: string;
  version: number;
  group: { id: string; name: string; color: string } | null;
  count: number;
  can_edit: boolean;
  stages: StageApi[];
  fields: FieldApi[];
}
/** 試験の中だけの呼び名 → 段階・項目の番号（口の答えに鍵は出ない） */
const STAGE_NO: Readonly<Record<string, number>> = {
  lead: 1,
  talk: 2,
  offer: 3,
  won: 4,
  lost: 5,
  before: 11,
  billed: 12,
  paid: 13,
  open: 21,
  done: 22,
};
const FIELD_NO: Readonly<Record<string, number>> = {
  customer: 1,
  amount: 2,
  chance: 3,
  owner: 4,
  proposed: 5,
  deal: 11,
  billAmount: 12,
  due: 13,
};
/** 段階の id（試験の中だけの呼び名から） */
export const stageId = (_l: LedgerApi, key: string): string => uid("5a000000", STAGE_NO[key]!);
/** 項目の id（試験の中だけの呼び名から）。1 件の data の鍵はこの id */
export const fieldId = (key: string): string => uid("f1e1d000", FIELD_NO[key]!);
const stage = (position: number, key: string, name: string, color_key: string, done = false): StageApi => ({
  id: uid("5a000000", STAGE_NO[key]!),
  name,
  color_key,
  done,
  position,
});
const field = (position: number, key: string, name: string, type: FieldApi["type"], required = false): FieldApi => ({
  id: fieldId(key),
  name,
  type,
  required,
  options: null,
  position,
});
export const DEALS: LedgerApi = {
  id: uid("1e000000", 1),
  name: "案件",
  version: 1,
  group: { id: "22222222-0000-4000-8000-000000000001", name: "営業", color: "teal" },
  count: 6,
  can_edit: true,
  stages: [
    stage(1, "lead", "リード", "gray"),
    stage(2, "talk", "商談", "indigo"),
    stage(3, "offer", "提案", "violet"),
    stage(4, "won", "受注", "green", true),
    stage(5, "lost", "失注", "red", true),
  ],
  // 並びで最初の金額の項目は 1 件の amount、最初のメンバーの項目は 1 件の owner を出す（data には入らない）
  fields: [
    field(1, "customer", "顧客", "text", true),
    field(2, "amount", "金額", "money", true),
    field(3, "chance", "確度", "percent"),
    field(4, "owner", "担当", "member", true),
    field(5, "proposed", "提案日", "date"),
  ],
};
export const INVOICES: LedgerApi = {
  id: uid("1e000000", 2),
  name: "請求",
  version: 1,
  group: { id: "22222222-0000-4000-8000-000000000002", name: "経理", color: "amber" },
  count: 1,
  can_edit: true,
  stages: [
    stage(1, "before", "請求前", "gray"),
    stage(2, "billed", "請求済み", "orange"),
    stage(3, "paid", "入金", "green", true),
  ],
  fields: [field(1, "deal", "案件", "text"), field(2, "billAmount", "金額", "money", true), field(3, "due", "期日", "date")],
};
/** 会社の全部で使う台帳（グループなし） */
export const INQUIRIES: LedgerApi = {
  id: uid("1e000000", 3),
  name: "問い合わせ",
  version: 1,
  group: null,
  count: 0,
  can_edit: true,
  stages: [stage(1, "open", "受付", "gray"), stage(2, "done", "完了", "green", true)],
  fields: [],
};

// ---------------------------------------------------------------- 台帳の 1 件（口の答えの形・鍵 16）
export interface RecordApi {
  id: string;
  ledger_id: string;
  number: string;
  title: string;
  /** 段階の id。台帳の形の保存で段階が消えた 1 件は null（未設定） */
  stage_id: string | null;
  stage_entered_at: string;
  stuck_days: number | null;
  owner: { id: string; name: string } | null;
  amount: number | null;
  occurred_on: string | null;
  data: Record<string, unknown>;
  mine: boolean;
  can_edit: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}
let seq = 0;
export function record(l: LedgerApi, title: string, stageKey: string, o: Partial<RecordApi> = {}): RecordApi {
  seq += 1;
  const at = new Date(Date.UTC(2026, 8, 1, 0, seq)).toISOString();
  return {
    id: uid("4ec00000", seq),
    ledger_id: l.id,
    number: `${l.name}-${String(seq).padStart(3, "0")}`,
    title,
    stage_id: stageId(l, stageKey),
    stage_entered_at: at,
    stuck_days: null,
    owner: null,
    amount: null,
    occurred_on: null,
    data: {},
    mine: false,
    can_edit: true,
    version: 1,
    created_at: at,
    updated_at: at,
    ...o,
  };
}
/** 下絵と同じ 6 件（提案 2・受注 3・リード 1／止まっている 2 件／高本の担当 4 件・佐藤の担当 2 件） */
export function sixDeals(): RecordApi[] {
  const mine = { owner: TAKA, mine: true };
  return [
    record(DEALS, "みなと食品 画像編集サービス", "offer", {
      ...mine,
      amount: 3_300_000,
      stuck_days: 7,
      data: { [fieldId("customer")]: "みなと食品 山田様", [fieldId("chance")]: 70, [fieldId("proposed")]: "2026-09-03" },
    }),
    record(DEALS, "あおば商店 オンライン抽選", "won", { ...mine, amount: 1_826_000 }),
    record(DEALS, "北山大学 画像解析", "won", { ...mine, amount: 2_670_000 }),
    record(DEALS, "ひかり亭 テーブル注文", "lead", mine),
    record(DEALS, "さくら工務店 コーポレートサイト", "won", { owner: SATO, amount: 480_000 }),
    record(DEALS, "東和商事 業務システム", "offer", { owner: SATO, amount: 1_200_000, stuck_days: 12 }),
  ];
}
export const DEALS_TOTAL = 9_476_000;
export const oneInvoice = (): RecordApi[] => [
  record(INVOICES, "INV-0027", "billed", {
    amount: 1_826_000,
    data: { [fieldId("deal")]: "あおば商店 オンライン抽選", [fieldId("due")]: "2026-10-31" },
  }),
];
/** 1 件の中身（一覧の 16 鍵 ＋ body・can_delete・log） */
export const detailOf = (r: RecordApi, o: Record<string, unknown> = {}) => ({
  ...r,
  body: "みなと食品の商品画像の切り抜きと色合わせを、ブラウザだけでできるようにしたい、という相談。",
  can_delete: true,
  log: [
    { at: "2026-09-01T01:00:00.000Z", actor_name: "高本 聖斗", kind: "create", from_stage_id: null, to_stage_id: null },
    {
      at: "2026-09-03T02:00:00.000Z",
      actor_name: "高本 聖斗",
      kind: "stage",
      from_stage_id: stageId(DEALS, "lead"),
      to_stage_id: stageId(DEALS, "offer"),
    },
    { at: "2026-09-03T02:05:00.000Z", actor_name: "佐藤 花子", kind: "update", from_stage_id: null, to_stage_id: null },
  ],
  ...o,
});

// ---------------------------------------------------------------- 断りの答え
export type Reply = { status: number; body: unknown };
const ERROR_OF: Record<number, string> = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "validation_failed" };
export const refuse = (status: number, code: string): Reply => ({
  status,
  body: {
    error: ERROR_OF[status] ?? "dependency",
    code,
    ...(code in MSG && status !== 404 && status !== 403 ? { message: MSG[code as keyof typeof MSG] } : {}),
  },
});

// ---------------------------------------------------------------- 口の差し替え
type Op = "ledgers" | "list" | "get" | "move" | "import";
export interface RecordsMock {
  ledgers: LedgerApi[];
  /** 台帳の id → その台帳の件（取り込む・動かすで替わる） */
  rows: Record<string, RecordApi[]>;
  /** 一覧の meta の、見ている人の形 */
  wide: boolean;
  canAdd: boolean;
  /** 口が呼ばれた数と、送られた体 */
  reads: Record<"ledgers" | "list" | "get", number>;
  listed: string[];
  moves: { id: string; body: Record<string, unknown> }[];
  imports: Record<string, unknown>[];
  /** 知らない道に届いた要求（0 のままであること） */
  strays: string[];
  /** 次に返す答え（空なら普通に答える）。口ごとに先頭から 1 つずつ使う */
  force: Record<Op, Reply[]>;
  /** 書く口の答えを止めておく。返した関数を呼ぶと答える（時間で待たない） */
  hold: () => () => void;
  gate: Promise<void>;
}
export interface RecordsMockOptions {
  ledgers?: LedgerApi[];
  rows?: Record<string, RecordApi[]>;
  wide?: boolean;
  canAdd?: boolean;
}

export async function mockRecords(page: Page, o: RecordsMockOptions = {}): Promise<RecordsMock> {
  const m: RecordsMock = {
    ledgers: o.ledgers ?? [DEALS, INVOICES, INQUIRIES],
    rows: o.rows ?? { [DEALS.id]: sixDeals(), [INVOICES.id]: oneInvoice(), [INQUIRIES.id]: [] },
    wide: o.wide ?? true,
    canAdd: o.canAdd ?? true,
    reads: { ledgers: 0, list: 0, get: 0 },
    listed: [],
    moves: [],
    imports: [],
    strays: [],
    force: { ledgers: [], list: [], get: [], move: [], import: [] },
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      m.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  const find = (id: string) => Object.values(m.rows).flat().find((r) => r.id === id);
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    let r: Reply = refuse(404, "NOT_FOUND");
    const one = /^\/api\/v1\/records\/([^/]+)$/.exec(p);
    const move = /^\/api\/v1\/records\/([^/]+)\/stage$/.exec(p);
    if (p === "/api/v1/shell") r = shellReply({ name: "高本 聖斗" });
    else if (p === "/api/v1/ledger-defs" && method === "GET") {
      m.reads.ledgers++;
      r = m.force.ledgers.shift() ?? { status: 200, body: { data: m.ledgers, meta: { can_manage: m.ledgers.some((x) => x.can_edit) } } };
    } else if (p === "/api/v1/records" && method === "GET") {
      m.reads.list++;
      const id = url.searchParams.get("ledger_id") ?? "";
      m.listed.push(id);
      const rows = m.rows[id];
      const total = (rows ?? []).reduce((s, x) => s + (x.amount ?? 0), 0);
      const meta = { count: rows?.length ?? 0, limit: 500, truncated: false, amount_total: total, can_add: m.canAdd, wide: m.wide };
      r = m.force.list.shift() ?? (rows ? { status: 200, body: { data: rows, meta } } : refuse(404, "NOT_FOUND"));
    } else if (p === "/api/v1/records/import" && method === "POST") {
      const body = req.postDataJSON() as { ledger_id: string; rows: { title: string }[] };
      m.imports.push(body);
      await m.gate;
      const forced = m.force.import.shift();
      const l = m.ledgers.find((x) => x.id === body.ledger_id);
      if (forced) r = forced;
      else if (l) {
        const made = body.rows.map((x) => ({ ...record(l, x.title, "lead"), stage_id: l.stages[0]!.id }));
        m.rows[l.id] = [...made, ...(m.rows[l.id] ?? [])];
        r = {
          status: 201,
          body: { data: { ledger_id: l.id, stage_id: l.stages[0]!.id, count: made.length, ids: made.map((x) => x.id) } },
        };
      }
    } else if (move && method === "POST") {
      const body = req.postDataJSON() as { version: number; stage_id: string; occurred_on?: string; amount?: number };
      m.moves.push({ id: move[1]!, body });
      await m.gate;
      const forced = m.force.move.shift();
      const cur = find(move[1]!);
      if (forced) r = forced;
      else if (cur) {
        const next: RecordApi = {
          ...cur,
          stage_id: body.stage_id,
          stuck_days: null,
          version: cur.version + 1,
          ...(body.occurred_on ? { occurred_on: body.occurred_on } : {}),
          ...(body.amount !== undefined ? { amount: body.amount } : {}),
        };
        m.rows[cur.ledger_id] = m.rows[cur.ledger_id]!.map((x) => (x.id === cur.id ? next : x));
        r = { status: 200, body: { data: detailOf(next) } };
      }
    } else if (one && method === "GET") {
      m.reads.get++;
      const cur = find(one[1]!);
      r = m.force.get.shift() ?? (cur ? { status: 200, body: { data: detailOf(cur) } } : refuse(404, "NOT_FOUND"));
    } else m.strays.push(`${method} ${p}`);
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return m;
}

// ---------------------------------------------------------------- 画面の当て所
export const openRecords = async (page: Page, q = "", width = 1440): Promise<void> => {
  await page.setViewportSize({ width, height: 900 });
  const res = await page.goto(`/records${q}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("台帳");
};
export const openDetail = async (page: Page, id: string, width = 1440): Promise<void> => {
  await page.setViewportSize({ width, height: 900 });
  const res = await page.goto(`/records/${id}`);
  expect(res?.status()).toBe(200);
};
export const toastOf = (page: Page, text: string): Locator => page.getByRole("region", { name: "知らせ" }).getByText(text);
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const dialogOf = (page: Page, name: string): Locator => page.getByRole("dialog", { name });
/** 一覧の表（リストの見え方） */
export const tableOf = (page: Page, ledger: string): Locator => page.getByRole("table", { name: `${ledger}の一覧` });
/** 表の中身の行（頭の行を除く） */
export const bodyRows = (page: Page, ledger: string): Locator => tableOf(page, ledger).locator("tbody tr");
/** カンバンの列（段階の名前と件数） */
export const laneOf = (page: Page, ledger: string, stageLabel: string, n: number): Locator =>
  page.getByRole("group", { name: `${ledger}のカンバン` }).getByRole("region", { name: `${stageLabel} ${n} 件` });
/** 「リスト」の見え方に替える */
export const toList = (page: Page): Promise<void> => page.getByRole("tab", { name: "リスト", exact: true }).click();
/** 取り込む顧客リスト（CSV・8 行。同じ会社が 2 組：北浜ロジスティクス・大地フーズ）。まとめると 6 件 */
export const CUSTOMERS_CSV = [
  "会社名,担当,電話,最後に連絡した日",
  "あおば製作所,青木様,03-0000-0001,12/10",
  "北浜ロジスティクス,北村様,03-0000-0002,12/03",
  "さくら設計事務所,桜井様,03-0000-0003,11/28",
  "大地フーズ,大野様,03-0000-0004,11/20",
  "（株）北浜ロジスティクス,北村様,０３－００００－０００２,11/30",
  "ひかり印刷,光岡様,03-0000-0005,11/12",
  "大地フーズ株式会社,大野様,03-0000-0004,11/01",
  "やまと不動産,大和様,03-0000-0006,10/30",
].join("\r\n");
export const CUSTOMER_TITLES = [
  "あおば製作所",
  "北浜ロジスティクス",
  "さくら設計事務所",
  "大地フーズ",
  "ひかり印刷",
  "やまと不動産",
];
/** 小窓の 1 段目でファイルを選ぶ（落とす所の中の、目に見えない選ぶ欄） */
export const pickFile = (page: Page, name: string, text: string | Buffer, mimeType = "text/csv"): Promise<void> =>
  page
    .getByLabel("顧客リストのファイル")
    .setInputFiles({ name, mimeType, buffer: typeof text === "string" ? Buffer.from(text, "utf8") : text });
