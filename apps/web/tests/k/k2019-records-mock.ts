// K-2019「台帳 /records・台帳の 1 件 /records/:id」の画面の試験の共通の道具。口は網の手前で差し替える：
//   GET    /api/v1/shell                        → 外枠（shell-answer.ts の形）
//   GET    /api/v1/ledger-defs                  → 台帳の形を読む口（K-2018 の listLedgerDefs・形は 11_tickets/K-2018.md の「口の形」）
//       { data: LedgerDef[]（鍵 12）, meta: { can_manage, ai: { name, stopped } | null, field_types, limits } }
//       項目の役の印 role：title＝1 件の名前・sub＝題の下の字・amount＝1 件の金額の列・owner＝担当の列
//   PATCH  /api/v1/ledger-defs/:id              ← { version, stages, fields }（K-2018 の updateLedgerDef・追加項目の小窓）
//   GET    /api/v1/records?ledger_id=           → { data: Row[]（鍵 16）, meta（鍵 13） }（listLedgerRecords）
//   GET    /api/v1/records/:id                  → { data: Detail（鍵 24） }（getLedgerRecord）
//   POST   /api/v1/records/:id/stage            ← { version, stage_id, occurred_on?, amount?, dispatch_ids? } → 200 { data: Detail, meta: { dispatched } }
//   POST   /api/v1/records/:id/tickets          ← { ticket_id, kind } → 201 { data: Detail }（linkLedgerRecordTicket）
//   DELETE /api/v1/records/:id/tickets/:ticket  → 200 { data: Detail }（unlinkLedgerRecordTicket）
//   GET    /api/v1/tickets?q=&view=all&limit=   → チケットを探す口（今ある listTickets・つながりを足す小窓の候補）
//   POST   /api/v1/records/import               ← { ledger_id, rows: [{ title }], draft_id? } → 201 { data: { ledger_id, stage_id, count, ids } }
//   POST   /api/v1/record-import-drafts         ← { ledger_id, file_name, columns, rows } → 201 { data: Draft（state pending） }
//   GET    /api/v1/record-import-drafts/:id     → { data: Draft }（draftStates の順に state を返す。無くなれば ready）
//   POST   /api/v1/record-advice                ← { ledger_id } → 201 { data: { state: "pending" } }
//   POST   /api/v1/record-advice/:id/resolve    ← { action } → 200 { data: { id, action, ticket } }
//   口の振る舞いそのもの（見える範囲・版・番号・自分のAI の仕事）は口の試験（apps/api/test/features/V2/ledger-records-*.test.ts）が持つ。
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
  "E-REC-030": "PC がつながると自分のAI が読めます。PC をつないでから、もう一度お試しください",
  "E-REC-031": "自分のAI がいま作っています。少し待ってから読み直してください",
  "E-REC-034": "この案はもうありません。読み直してください",
  "E-REC-040": "チケットが見つかりませんでした。番号を確かめてください",
  "E-REC-041": "そのチケットはもう付いています",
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
  aiFailed: "高本のAIが読めませんでした。もう一度お試しください",
  aiReading: "高本のAIが読んでいます",
  aiStopped: "AI は止まっています。直ると読ませられます",
  listOnly: "台帳ごとに画面は作りません。グループの台帳ごとに形（項目・段階）が違うだけで、同じ画面です。",
  shared: "渡された範囲だけが見えます。見える範囲は会社の権限者が決めています。質問は担当者へ。",
  readOnly: "閲覧のみです。金額・担当・添付は表示されません。",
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
  key: string;
  name: string;
  type: "text" | "money" | "percent" | "select" | "member" | "date" | "link";
  required: boolean;
  options: string[] | null;
  role: "title" | "sub" | "amount" | "owner" | null;
  position: number;
}
export interface SummaryPart {
  label: string;
  calc: "count" | "sum";
  field_id: string | null;
  stage_ids: string[];
  month_field_id: string | null;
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
  layouts: ("board" | "list")[];
  list_columns: string[];
  summary: SummaryPart[];
  fills: never[];
}
/** 自分のAI の名前（台帳の形の口の meta.ai.name） */
export const AI = "高本のAI";
/** 項目の種類（台帳の形の口の meta.field_types） */
export const FIELD_TYPES = [
  { key: "text", label: "文字", has_options: false },
  { key: "money", label: "金額（円）", has_options: false },
  { key: "percent", label: "割合（%）", has_options: false },
  { key: "select", label: "選択", has_options: true },
  { key: "member", label: "メンバー", has_options: false },
  { key: "date", label: "日付", has_options: false },
  { key: "link", label: "リンク", has_options: false },
];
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
const field = (
  position: number,
  key: string,
  name: string,
  type: FieldApi["type"],
  required = false,
  role: FieldApi["role"] = null,
): FieldApi => ({ id: fieldId(key), key, name, type, required, options: null, role, position });
const sumOf = (label: string, key: string, stageKeys: string[] = []): SummaryPart => ({
  label,
  calc: "sum",
  field_id: fieldId(key),
  stage_ids: stageKeys.map((k) => uid("5a000000", STAGE_NO[k]!)),
  month_field_id: null,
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
  // 役の印：顧客は題の下の字（sub）・金額は 1 件の amount・担当は 1 件の owner（amount と owner は data に入らない）
  fields: [
    field(1, "customer", "顧客", "text", true, "sub"),
    field(2, "amount", "金額", "money", true, "amount"),
    field(3, "chance", "確度", "percent"),
    field(4, "owner", "担当", "member", true, "owner"),
    field(5, "proposed", "提案日", "date"),
  ],
  layouts: ["board", "list"],
  list_columns: [fieldId("amount"), fieldId("owner")],
  summary: [sumOf("見込みの合計", "amount")],
  fills: [],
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
  fields: [
    field(1, "deal", "案件", "text"),
    field(2, "billAmount", "金額", "money", true, "amount"),
    field(3, "due", "期日", "date"),
  ],
  // リストだけの台帳（下絵の状態 other）：見え方の切り替え・絞り込みの札・「止まって」の列が出ない
  layouts: ["list"],
  list_columns: [fieldId("deal"), fieldId("billAmount"), fieldId("due")],
  summary: [sumOf("入金待ち", "billAmount", ["billed"])],
  fills: [],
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
  layouts: ["board", "list"],
  list_columns: [],
  summary: [],
  fills: [],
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
// ---------------------------------------------------------------- 1 件の中身（Detail・鍵 24）
export interface TicketApi {
  ticket_id: string;
  kind: "child" | "related";
  number: string;
  title: string;
  stage: string;
  color_key: string;
  done: boolean;
  waiting: boolean;
  assignee_name: string | null;
}
export interface DispatchApi {
  id: string;
  title: string;
  note: string;
  assignee: { id: string; name: string; kind: "human" | "ai" };
}
const ticket = (n: number, kind: TicketApi["kind"], title: string, stage: string, o: Partial<TicketApi> = {}): TicketApi => ({
  ticket_id: uid("71c00000", n),
  kind,
  number: `EG-${100 + n}`,
  title,
  stage,
  color_key: "indigo",
  done: false,
  waiting: false,
  assignee_name: "高本 聖斗",
  ...o,
});
/** 下絵と同じ：子チケット 2 つ（1 つは承認待ち）とつながり 1 つ */
export const MINATO_TICKETS: TicketApi[] = [
  ticket(1, "child", "追いメールを送る", "承認待ち", { waiting: true, color_key: "amber", assignee_name: "高本のAI" }),
  ticket(2, "child", "見積の内訳を直す", "進行中", { assignee_name: "佐藤 花子" }),
  ticket(3, "related", "みなと食品 キックオフ準備", "完了", { done: true, color_key: "green" }),
];
/** 「受注」にすると配るもの（下絵の move の 2 行） */
export const WON_DISPATCH: DispatchApi[] = [
  {
    id: uid("d15b0000", 1),
    title: "着手金の請求書",
    note: "確認の後、承認待ちへ",
    assignee: { id: uid("a1e00000", 1), name: "経理のAI社員", kind: "ai" },
  },
  {
    id: uid("d15b0000", 2),
    title: "キックオフの日程の候補メール",
    note: "送る前に、承認待ちへ",
    assignee: { id: TAKA.id, name: "高本 聖斗", kind: "human" },
  },
];
export const ASK = "提案のまま 7 日動いていません。追いメールを承認して返事を取りに行くか、受注が決まっていれば「次の段階へ」を押します。";
const LOG = [
  { at: "2026-09-01T01:00:00.000Z", actor_name: "高本 聖斗", kind: "create", from_stage_id: null, to_stage_id: null, note: null },
  {
    at: "2026-09-03T02:00:00.000Z",
    actor_name: "高本 聖斗",
    kind: "stage",
    from_stage_id: uid("5a000000", STAGE_NO["lead"]!),
    to_stage_id: uid("5a000000", STAGE_NO["offer"]!),
    note: null,
  },
  { at: "2026-09-03T02:05:00.000Z", actor_name: "佐藤 花子", kind: "update", from_stage_id: null, to_stage_id: null, note: null },
];
/** 並びで次の段階（終わりの段階・最後の段階・段階なしなら null） */
const nextOf = (l: LedgerApi | undefined, r: RecordApi, dispatch: Record<string, DispatchApi[]>) => {
  const at = l?.stages.findIndex((x) => x.id === r.stage_id) ?? -1;
  const cur = at >= 0 ? l!.stages[at] : undefined;
  const nx = cur && !cur.done ? l!.stages[at + 1] : undefined;
  return r.can_edit && nx ? { stage_id: nx.id, name: nx.name, dispatch: dispatch[nx.id] ?? [] } : null;
};
/** 1 件の中身（一覧の 16 鍵 ＋ body・can_delete・log・advice・tickets・shares・next・read_only） */
export const detailOf = (r: RecordApi, o: Record<string, unknown> = {}) => ({
  ...r,
  body: "みなと食品の商品画像の切り抜きと色合わせを、ブラウザだけでできるようにしたい、という相談。",
  can_delete: true,
  log: LOG,
  advice: null,
  tickets: [] as TicketApi[],
  shares: [],
  next: null,
  read_only: false,
  ...o,
});

// ---------------------------------------------------------------- 自分のAI が読んだ下書き（Draft・鍵 9）
export const DRAFT_ID = uid("d4af0000", 1);
export const DRAFT_NOTE = "8 行のうち 2 組（4 行）は、同じ会社でした。まとめて 6 件の下書きにする案です。";
export const draftOf = (ledgerId: string, state: "pending" | "ready" | "failed" | "used", fileName = "顧客リスト_2026.csv") => {
  const ready = state === "ready" || state === "used";
  return {
    id: DRAFT_ID,
    ledger_id: ledgerId,
    state,
    file_name: fileName,
    line_count: 8,
    found: ready ? ["会社名", "担当", "電話", "最後に連絡した日"] : [],
    rows: ready
      ? [
          { title: "あおば製作所", note: "担当 青木様", lines: [1] },
          { title: "北浜ロジスティクス", note: "担当 北村様", lines: [2, 5] },
          { title: "さくら設計事務所", note: "担当 桜井様", lines: [3] },
          { title: "大地フーズ", note: "担当 大野様", lines: [4, 7] },
          { title: "ひかり印刷", note: "担当 光岡様", lines: [6] },
          { title: "やまと不動産", note: "担当 大和様", lines: [8] },
        ]
      : [],
    merged: ready
      ? [
          { into: "北浜ロジスティクス", lines: [2, 5], titles: ["北浜ロジスティクス", "（株）北浜ロジスティクス"] },
          { into: "大地フーズ", lines: [4, 7], titles: ["大地フーズ", "大地フーズ株式会社"] },
        ]
      : [],
    ai_note: ready ? DRAFT_NOTE : "",
  };
};
/** 止まっている件の案（一覧の meta.advice） */
export const ADVICE_ID = uid("ad1ce000", 1);
export const ADVICE_TEXT = "「みなと食品 画像編集サービス」が提案のまま 7 日動いていません。追いメールの下書きを作って、承認待ちに置きましょうか。";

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
type Op = "ledgers" | "list" | "get" | "move" | "import" | "draftAsk" | "draftGet" | "adviceAsk" | "resolve" | "defSave" | "link" | "unlink";
export interface RecordsMock {
  ledgers: LedgerApi[];
  /** 台帳の id → その台帳の件（取り込む・動かすで替わる） */
  rows: Record<string, RecordApi[]>;
  /** 一覧の meta の、見ている人の形 */
  wide: boolean;
  canAdd: boolean;
  shared: boolean;
  /** 一覧の meta.advice（案の文。null なら案なし）と advice_state */
  advice: string | null;
  adviceState: "none" | "pending" | "ready";
  /** 案を頼む口が通った後、一覧を何回読み直した時に案が入るか（0 なら入らない） */
  adviceAfter: number;
  /** 台帳の形の口の meta.ai */
  ai: { name: string; stopped: boolean } | null;
  /** 1 件の id → 付いているチケット・未決の案の ask／段階の id → 配るもの */
  tickets: Record<string, TicketApi[]>;
  asks: Record<string, string>;
  dispatch: Record<string, DispatchApi[]>;
  /** 下書きを読む口が返す state の順（無くなれば ready） */
  draftStates: ("pending" | "ready" | "failed")[];
  /** 口が呼ばれた数と、送られた体 */
  reads: Record<"ledgers" | "list" | "get" | "draft", number>;
  listed: string[];
  moves: { id: string; body: Record<string, unknown> }[];
  imports: Record<string, unknown>[];
  draftAsks: Record<string, unknown>[];
  adviceAsks: Record<string, unknown>[];
  resolves: { id: string; body: Record<string, unknown> }[];
  defSaves: { id: string; body: Record<string, unknown> }[];
  links: { id: string; body: Record<string, unknown> }[];
  unlinks: { id: string; ticket: string }[];
  /** チケットを探す口に届いた字 */
  searches: string[];
  /** 外枠の役（members.role_id）。既定 owner（管理者）。読み直す前に替えられる */
  roleId: string;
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
  shared?: boolean;
  advice?: string | null;
  ai?: { name: string; stopped: boolean } | null;
  roleId?: string;
}
/** チケットを探す口が返す候補（今ある listTickets の行の形） */
export const FOUND_TICKET = {
  id: uid("71c00000", 7),
  number: "EG-107",
  title: "みなと食品 見積の再提出",
  depth: 1,
  due_on: null,
  assignee: null,
  stage: { id: uid("5e000000", 1), name: "未着手", key: "todo", color_key: "gray" },
  scope: { id: "22222222-0000-4000-8000-000000000001", name: "営業" },
};

export async function mockRecords(page: Page, o: RecordsMockOptions = {}): Promise<RecordsMock> {
  const rows = o.rows ?? { [DEALS.id]: sixDeals(), [INVOICES.id]: oneInvoice(), [INQUIRIES.id]: [] };
  const minato = Object.values(rows)
    .flat()
    .find((r) => r.title === "みなと食品 画像編集サービス");
  const m: RecordsMock = {
    ledgers: o.ledgers ?? [DEALS, INVOICES, INQUIRIES],
    rows,
    wide: o.wide ?? true,
    canAdd: o.canAdd ?? true,
    shared: o.shared ?? false,
    advice: o.advice ?? null,
    adviceState: o.advice ? "ready" : "none",
    adviceAfter: 0,
    ai: o.ai === undefined ? { name: AI, stopped: false } : o.ai,
    tickets: minato ? { [minato.id]: MINATO_TICKETS } : {},
    asks: minato ? { [minato.id]: ASK } : {},
    dispatch: { [stageId(DEALS, "won")]: WON_DISPATCH },
    draftStates: [],
    reads: { ledgers: 0, list: 0, get: 0, draft: 0 },
    listed: [],
    moves: [],
    imports: [],
    draftAsks: [],
    adviceAsks: [],
    resolves: [],
    defSaves: [],
    links: [],
    unlinks: [],
    searches: [],
    roleId: o.roleId ?? "owner",
    strays: [],
    force: { ledgers: [], list: [], get: [], move: [], import: [], draftAsk: [], draftGet: [], adviceAsk: [], resolve: [], defSave: [], link: [], unlink: [] },
    gate: Promise.resolve(),
    hold: () => {
      let open = () => {};
      m.gate = new Promise<void>((r) => (open = r));
      return () => open();
    },
  };
  const find = (id: string) => Object.values(m.rows).flat().find((r) => r.id === id);
  const ledgerOf = (id: string) => m.ledgers.find((x) => x.id === id);
  const full = (r: RecordApi, more: Record<string, unknown> = {}) =>
    detailOf(r, {
      tickets: m.shared ? [] : (m.tickets[r.id] ?? []),
      advice: !m.shared && m.asks[r.id] && r.stuck_days !== null ? { id: ADVICE_ID, text: ADVICE_TEXT, ask: m.asks[r.id] } : null,
      next: m.shared ? null : nextOf(ledgerOf(r.ledger_id), r, m.dispatch),
      shares: m.wide ? [] : null,
      read_only: m.shared,
      ...(m.shared ? { body: "", log: [], can_delete: false } : {}),
      ...more,
    });
  /** 要約の値（口が計算する物をここでまねる：sum は 1 件の金額を、段階で絞って足す） */
  const summaryOf = (l: LedgerApi | undefined, list: RecordApi[]) =>
    m.shared || !l
      ? []
      : l.summary.map((p) => ({
          label: p.label,
          value: list.filter((x) => p.stage_ids.length === 0 || p.stage_ids.includes(x.stage_id ?? "")).reduce((t, x) => t + (x.amount ?? 0), 0),
          unit: "円",
        }));
  let adviceReads = 0;
  await page.addInitScript((t) => window.localStorage.setItem("kaname.token", t), `tok-${WS}`);
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/(v1|auth-ext|auth)\//, async (route: Route, req: Request) => {
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();
    const body = () => req.postDataJSON() as Record<string, unknown>;
    let r: Reply = refuse(404, "NOT_FOUND");
    const one = /^\/api\/v1\/records\/([^/]+)$/.exec(p);
    const move = /^\/api\/v1\/records\/([^/]+)\/stage$/.exec(p);
    const draft = /^\/api\/v1\/record-import-drafts\/([^/]+)$/.exec(p);
    const resolve = /^\/api\/v1\/record-advice\/([^/]+)\/resolve$/.exec(p);
    const def = /^\/api\/v1\/ledger-defs\/([^/]+)$/.exec(p);
    const link = /^\/api\/v1\/records\/([^/]+)\/tickets$/.exec(p);
    const unlink = /^\/api\/v1\/records\/([^/]+)\/tickets\/([^/]+)$/.exec(p);
    if (p === "/api/v1/shell") r = shellReply({ name: "高本", roleId: m.roleId });
    else if (p === "/api/v1/tickets" && method === "GET") {
      m.searches.push(url.searchParams.get("q") ?? "");
      r = { status: 200, body: { data: [FOUND_TICKET], meta: { next_cursor: null } } };
    } else if (link && method === "POST") {
      const sent = body() as { ticket_id: string; kind: TicketApi["kind"] };
      m.links.push({ id: link[1]!, body: sent });
      await m.gate;
      const forced = m.force.link.shift();
      const cur = find(link[1]!);
      if (forced) r = forced;
      else if (cur) {
        const made = { ...ticket(7, sent.kind, FOUND_TICKET.title, "未着手", { color_key: "gray", assignee_name: null }), ticket_id: sent.ticket_id };
        m.tickets[cur.id] = [...(m.tickets[cur.id] ?? []), made];
        r = { status: 201, body: { data: full(cur) } };
      }
    } else if (unlink && method === "DELETE") {
      m.unlinks.push({ id: unlink[1]!, ticket: unlink[2]! });
      await m.gate;
      const forced = m.force.unlink.shift();
      const cur = find(unlink[1]!);
      if (forced) r = forced;
      else if (cur) {
        m.tickets[cur.id] = (m.tickets[cur.id] ?? []).filter((t) => t.ticket_id !== unlink[2]);
        r = { status: 200, body: { data: full(cur) } };
      }
    }
    else if (p === "/api/v1/ledger-defs" && method === "GET") {
      m.reads.ledgers++;
      const meta = {
        can_manage: m.ledgers.some((x) => x.can_edit),
        ai: m.ai,
        field_types: FIELD_TYPES,
        limits: { ledgers: 50, stages: 20, fields: 50, options: 30, name_chars: 40, option_chars: 40, summary_parts: 4 },
      };
      r = m.force.ledgers.shift() ?? { status: 200, body: { data: m.ledgers, meta } };
    } else if (def && method === "PATCH") {
      const sent = body() as { fields: Partial<FieldApi>[] };
      m.defSaves.push({ id: def[1]!, body: sent });
      await m.gate;
      const forced = m.force.defSave.shift();
      const l = ledgerOf(def[1]!);
      if (forced) r = forced;
      else if (l) {
        const fields = sent.fields.map((x, i) => ({
          ...field(i + 1, `f_${i}`, String(x.name), x.type as FieldApi["type"]),
          ...l.fields.find((y) => y.id === x.id),
          ...(x.id ? {} : { id: uid("f1e1d000", 900 + i) }),
          position: i + 1,
        }));
        const next = { ...l, version: l.version + 1, fields };
        m.ledgers = m.ledgers.map((x) => (x.id === l.id ? next : x));
        r = { status: 200, body: { data: next } };
      }
    } else if (p === "/api/v1/records" && method === "GET") {
      m.reads.list++;
      const id = url.searchParams.get("ledger_id") ?? "";
      m.listed.push(id);
      const list = m.rows[id];
      if (m.adviceState === "pending" && m.adviceAfter > 0 && ++adviceReads >= m.adviceAfter) {
        m.advice = ADVICE_TEXT;
        m.adviceState = "ready";
      }
      const stuck = (list ?? []).find((x) => x.stuck_days !== null);
      const meta = {
        count: list?.length ?? 0,
        limit: 500,
        truncated: false,
        amount_total: m.shared ? 0 : (list ?? []).reduce((t, x) => t + (x.amount ?? 0), 0),
        can_add: m.canAdd,
        wide: m.wide,
        shared: m.shared,
        stuck_after_days: 7,
        import_max: 500,
        summary: summaryOf(ledgerOf(id), list ?? []),
        advice: m.advice && stuck ? { id: ADVICE_ID, record_id: stuck.id, text: m.advice } : null,
        advice_state: m.adviceState,
        ledger_counts: Object.fromEntries(m.ledgers.map((x) => [x.id, m.rows[x.id]?.length ?? 0])),
      };
      r = m.force.list.shift() ?? (list ? { status: 200, body: { data: list, meta } } : refuse(404, "NOT_FOUND"));
    } else if (p === "/api/v1/records/import" && method === "POST") {
      const sent = body() as { ledger_id: string; rows: { title: string }[] };
      m.imports.push(sent);
      await m.gate;
      const forced = m.force.import.shift();
      const l = ledgerOf(sent.ledger_id);
      if (forced) r = forced;
      else if (l) {
        const made = sent.rows.map((x) => ({ ...record(l, x.title, "lead"), stage_id: l.stages[0]!.id }));
        m.rows[l.id] = [...made, ...(m.rows[l.id] ?? [])];
        r = {
          status: 201,
          body: { data: { ledger_id: l.id, stage_id: l.stages[0]!.id, count: made.length, ids: made.map((x) => x.id) } },
        };
      }
    } else if (p === "/api/v1/record-import-drafts" && method === "POST") {
      const sent = body();
      m.draftAsks.push(sent);
      await m.gate;
      r = m.force.draftAsk.shift() ?? {
        status: 201,
        body: { data: draftOf(String(sent["ledger_id"]), "pending", String(sent["file_name"])) },
      };
    } else if (draft && method === "GET") {
      m.reads.draft++;
      const asked = m.draftAsks.at(-1) ?? {};
      r = m.force.draftGet.shift() ?? {
        status: 200,
        body: { data: draftOf(String(asked["ledger_id"]), m.draftStates.shift() ?? "ready", String(asked["file_name"])) },
      };
    } else if (p === "/api/v1/record-advice" && method === "POST") {
      m.adviceAsks.push(body());
      const forced = m.force.adviceAsk.shift();
      if (forced) r = forced;
      else {
        m.adviceState = "pending";
        r = { status: 201, body: { data: { state: "pending" } } };
      }
    } else if (resolve && method === "POST") {
      const sent = body();
      m.resolves.push({ id: resolve[1]!, body: sent });
      await m.gate;
      const forced = m.force.resolve.shift();
      if (forced) r = forced;
      else {
        m.advice = null;
        m.adviceState = "none";
        r = {
          status: 200,
          body: { data: { id: resolve[1]!, action: sent["action"], ticket: { id: uid("71c00000", 9), number: "EG-109", title: "追いメールを送る" } } },
        };
      }
    } else if (move && method === "POST") {
      const sent = body() as { version: number; stage_id: string; occurred_on?: string; amount?: number; dispatch_ids?: string[] };
      m.moves.push({ id: move[1]!, body: sent });
      await m.gate;
      const forced = m.force.move.shift();
      const cur = find(move[1]!);
      if (forced) r = forced;
      else if (cur) {
        const next: RecordApi = {
          ...cur,
          stage_id: sent.stage_id,
          stuck_days: null,
          version: cur.version + 1,
          ...(sent.occurred_on ? { occurred_on: sent.occurred_on } : {}),
          ...(sent.amount !== undefined ? { amount: sent.amount } : {}),
        };
        m.rows[cur.ledger_id] = m.rows[cur.ledger_id]!.map((x) => (x.id === cur.id ? next : x));
        const made = (m.dispatch[sent.stage_id] ?? [])
          .filter((d) => (sent.dispatch_ids ?? []).includes(d.id))
          .map((d, i) => ticket(20 + i, "child", d.title, "未着手", { assignee_name: d.assignee.name, color_key: "gray" }));
        m.tickets[cur.id] = [...(m.tickets[cur.id] ?? []), ...made];
        r = {
          status: 200,
          body: {
            data: full(next),
            meta: { dispatched: made.map((t) => ({ id: t.ticket_id, number: t.number, title: t.title })) },
          },
        };
      }
    } else if (one && method === "GET") {
      m.reads.get++;
      const cur = find(one[1]!);
      r = m.force.get.shift() ?? (cur ? { status: 200, body: { data: full(cur) } } : refuse(404, "NOT_FOUND"));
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
