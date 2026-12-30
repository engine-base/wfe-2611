// 台帳の形 /settings/ledgers（K-2018）：口 listLedgerDefs の答え → 下絵の部品 LedgerDefView の値。決まった形だけ（口は呼ばない）。
//   種類の字は口の meta.field_types の label から作る（画面に種類の一覧を持たない・足した種類もそのまま出る）。
import { colorOf } from "@/components/k/color-of";
import type { LedgerGroup, LedgerSet } from "@/features/V2/records/ledgers";

export interface LedgerStageA {
  id: string;
  name: string;
  color_key: string;
  done: boolean;
  position: number;
}
export interface LedgerFieldA {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  options: readonly string[] | null;
  role: string | null;
  position: number;
}
export interface LedgerFillA {
  id: string;
  ledger_id: string;
  field_id: string;
  status: string;
  total: number;
  filled: number;
}
/** 台帳を置くグループ（null＝会社の全部で使う台帳） */
export interface LedgerGroupA {
  id: string;
  name: string;
  color: string;
}
export interface LedgerDefA {
  id: string;
  name: string;
  version: number;
  group: LedgerGroupA | null;
  count: number;
  can_edit: boolean;
  stages: readonly LedgerStageA[];
  fields: readonly LedgerFieldA[];
  fills: readonly LedgerFillA[];
}
export interface LedgerTypeA {
  key: string;
  label: string;
  has_options: boolean;
}
export interface LedgerAiA {
  name: string;
  stopped: boolean;
}
export interface LedgerMetaA {
  can_manage: boolean;
  ai: LedgerAiA | null;
  field_types: readonly LedgerTypeA[];
  /** 数と字の上限（口の値。画面に数を持たない） */
  limits?: Readonly<Record<string, number>>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 口の答えの台帳 1 つか（画面が読む欄だけを確かめる。頼みの並びは無ければ空として読む） */
export function isLedgerDef(v: unknown): v is LedgerDefA {
  return (
    isObj(v) &&
    typeof v["id"] === "string" &&
    typeof v["name"] === "string" &&
    typeof v["version"] === "number" &&
    typeof v["count"] === "number" &&
    Array.isArray(v["stages"]) &&
    Array.isArray(v["fields"])
  );
}
/** 頼みの並びを持たない答え（保存の答えの作り物など）にも、空の並びを足して同じ形にする */
export const withFills = (d: LedgerDefA): LedgerDefA => (Array.isArray(d.fills) ? d : { ...d, fills: [] });

export function isLedgerMeta(v: unknown): v is LedgerMetaA {
  return isObj(v) && typeof v["can_manage"] === "boolean" && Array.isArray(v["field_types"]);
}

/** 上限の値（答えに無ければ画面では止めず、口に任せる） */
export const limitOf = (meta: Pick<LedgerMetaA, "limits">, key: string): number =>
  meta.limits?.[key] ?? Number.POSITIVE_INFINITY;

/** 項目の種類の字：表の label。選び肢を持つ種類は「label（選び肢を「／」でつなぐ）」。表に無い種類は鍵の字のまま */
export function typeText(f: Pick<LedgerFieldA, "type" | "options">, types: readonly LedgerTypeA[]): string {
  const t = types.find((x) => x.key === f.type);
  if (!t) return f.type;
  return t.has_options && f.options && f.options.length > 0 ? `${t.label}（${f.options.join("／")}）` : t.label;
}

const groupOf = (g: NonNullable<LedgerDefA["group"]>): LedgerGroup => ({
  id: g.id,
  name: g.name,
  color: colorOf({ color_key: g.color }),
});

/** グループごとの組（口の並びの順。会社の全部で使う台帳は group の無い組） */
export function toSets(defs: readonly LedgerDefA[]): LedgerSet[] {
  const keys = [...new Set(defs.map((d) => d.group?.id ?? null))];
  return keys.map((key) => {
    const mine = defs.filter((d) => (d.group?.id ?? null) === key);
    const group = mine[0]?.group;
    return {
      ...(group ? { group: groupOf(group) } : {}),
      ledgers: mine.map((d) => ({
        id: d.id,
        name: d.name,
        count: d.count,
        stages: d.stages.map((s) => ({ name: s.name, color: colorOf(s), done: s.done })),
      })),
    };
  });
}

/** いま形を見る台帳：在る id ならその台帳・無い id と無しなら頭の台帳 */
export const pickLedger = (defs: readonly LedgerDefA[], id: string | null | undefined): LedgerDefA | undefined =>
  defs.find((d) => d.id === id) ?? defs[0];

/** 自分のAI の札：頼みが在れば埋めている文・無ければ足す前の文。AI が無い・止まっている・0 件なら出さない */
export function adviceOf(ai: LedgerAiA | null, def: LedgerDefA): { ai: string; text: string } | undefined {
  if (!ai || ai.stopped || def.count < 1) return undefined;
  const fill = def.fills.find((f) => f.status !== "done");
  const field = fill ? def.fields.find((f) => f.id === fill.field_id) : undefined;
  const tail = "合っているかは台帳で直せます。";
  const text =
    fill && field
      ? `「${field.name}」は、過去の ${fill.total} 件を私が埋めています（${fill.filled} 件まで済み）。${tail}`
      : `項目を足すなら、過去の ${def.count} 件は私が埋めておきます。${tail}`;
  return { ai: ai.name, text };
}
