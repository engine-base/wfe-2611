// 台帳の 1 件の口（K-2019）の答えの形と、見た目に写す時の小さい道具。口は呼ばない。
//   台帳の形は K-2018 の listLedgerDefs の答え（LedgerDefA）に、見え方（layouts・list_columns）が付いた物
import type { LedgerDefA, LedgerFieldA } from "@/features/V2/ledger-def/to-view";

export type LayoutA = "board" | "list";
export interface LedgerA extends LedgerDefA {
  layouts: readonly LayoutA[];
  list_columns: readonly string[];
}
export interface PersonA {
  id: string;
  name: string;
}
/** 一覧の 1 件（鍵 16） */
export interface RecordA {
  id: string;
  ledger_id: string;
  number: string;
  title: string;
  stage_id: string | null;
  stage_entered_at: string;
  stuck_days: number | null;
  owner: PersonA | null;
  amount: number | null;
  occurred_on: string | null;
  data: Readonly<Record<string, unknown>>;
  mine: boolean;
  can_edit: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}
export interface AdviceA {
  id: string;
  record_id: string;
  text: string;
}
export interface ListMetaA {
  count: number;
  can_add: boolean;
  wide: boolean;
  shared: boolean;
  import_max: number;
  summary: readonly { label: string; value: number; unit: string }[];
  advice: AdviceA | null;
  advice_state: "none" | "pending" | "ready";
  ledger_counts: Readonly<Record<string, number>>;
}
export interface RecordList {
  rows: readonly RecordA[];
  meta: ListMetaA;
}
export interface TicketA {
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
export interface DispatchA {
  id: string;
  title: string;
  note: string;
  assignee: { id: string; name: string; kind: string };
}
export interface LogA {
  at: string;
  actor_name: string | null;
  kind: string;
  from_stage_id: string | null;
  to_stage_id: string | null;
  note: string | null;
}
/** 1 件の中身（鍵 24） */
export interface DetailA extends RecordA {
  body: string;
  can_delete: boolean;
  log: readonly LogA[];
  advice: { id: string; text: string; ask: string } | null;
  tickets: readonly TicketA[];
  next: { stage_id: string; name: string; dispatch: readonly DispatchA[] } | null;
  read_only: boolean;
}
/** 自分のAI が読んだ下書き */
export interface DraftA {
  id: string;
  ledger_id: string;
  state: "pending" | "ready" | "failed" | "used";
  file_name: string;
  line_count: number;
  found: readonly string[];
  rows: readonly { title: string; note: string; lines: readonly number[] }[];
  merged: readonly { into: string; lines: readonly number[]; titles: readonly string[] }[];
  ai_note: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const LAYOUTS: readonly LayoutA[] = ["board", "list"];

/** 台帳の形に見え方を付ける（答えに無ければ、カンバンとリストの両方・列は全部の項目） */
export function ledgerOf(d: LedgerDefA): LedgerA {
  const more = d as LedgerDefA & { layouts?: unknown; list_columns?: unknown };
  const layouts = Array.isArray(more.layouts)
    ? LAYOUTS.filter((l) => (more.layouts as unknown[]).includes(l))
    : LAYOUTS;
  const cols = Array.isArray(more.list_columns)
    ? more.list_columns.filter((x): x is string => typeof x === "string")
    : [];
  return { ...d, layouts: layouts.length > 0 ? layouts : LAYOUTS, list_columns: cols };
}
export function isRecord(v: unknown): v is RecordA {
  return (
    isObj(v) &&
    typeof v["id"] === "string" &&
    typeof v["ledger_id"] === "string" &&
    typeof v["title"] === "string" &&
    typeof v["version"] === "number" &&
    isObj(v["data"])
  );
}
export function isListMeta(v: unknown): v is ListMetaA {
  return (
    isObj(v) &&
    typeof v["count"] === "number" &&
    typeof v["wide"] === "boolean" &&
    typeof v["shared"] === "boolean" &&
    typeof v["can_add"] === "boolean" &&
    typeof v["import_max"] === "number" &&
    Array.isArray(v["summary"]) &&
    isObj(v["ledger_counts"])
  );
}
export function isDetail(v: unknown): v is DetailA {
  return (
    isRecord(v) && Array.isArray((v as { log?: unknown }).log) && Array.isArray((v as { tickets?: unknown }).tickets)
  );
}
export function isDraft(v: unknown): v is DraftA {
  return isObj(v) && typeof v["id"] === "string" && typeof v["state"] === "string" && Array.isArray(v["rows"]);
}

/** 桁区切りの数 */
export const numText = (n: number): string => n.toLocaleString("ja-JP");
/** 月/日（日本時間） */
export function monthDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const jst = new Date(d.getTime() + 9 * 3600_000);
  return `${jst.getUTCMonth() + 1}/${jst.getUTCDate()}`;
}
/** 今日（日本時間）の YYYY-MM-DD */
export const todayJst = (now: Date = new Date()): string =>
  new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
/** 自分のAI の名前（名前を持たない人には「自分のAI」） */
export const aiNameOf = (ai: { name: string } | null): string => ai?.name ?? "自分のAI";

/** 項目の値の字（無い値は undefined）。金額の項目は桁区切り（unit を渡すと後ろに付ける）・割合は % */
export function valueText(f: Pick<LedgerFieldA, "type">, v: unknown, unit = ""): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (Array.isArray(v)) return v.length > 0 ? v.map(String).join("・") : undefined;
  if (f.type === "percent") return `${String(v)}%`;
  if (f.type === "money" && typeof v === "number") return `${numText(v)}${unit}`;
  return isObj(v) ? undefined : String(v);
}
/** メンバーの id → 名前（まだ読んでいなければ undefined） */
export type MemberNames = ReadonlyMap<string, string> | undefined;
/** 担当でない「メンバー」の項目か（値は人の id なので、名前に直して出す） */
export const isMemberField = (f: Pick<LedgerFieldA, "type" | "role">): boolean =>
  f.type === "member" && f.role !== "owner";
/** 項目の値の字：「メンバー」は名前に直す（id の字は出さない。読めるまでは無い値と同じ・並びに居ない人は「いまは選べない人」） */
export function fieldText(
  f: Pick<LedgerFieldA, "type" | "role">,
  v: unknown,
  names: MemberNames,
  unit = "",
): string | undefined {
  if (!isMemberField(f)) return valueText(f, v, unit);
  if (typeof v !== "string" || v === "" || !names) return undefined;
  return names.get(v) ?? "いまは選べない人";
}
/** 項目を並びの順に */
export const inOrder = (fields: readonly LedgerFieldA[]): LedgerFieldA[] =>
  [...fields].sort((a, b) => a.position - b.position);
