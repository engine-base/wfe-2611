// 台帳の 1 件を足す・直接編集の小窓（K-2064・record-form.tsx）の、決まった形だけの関数：台帳の形 → 欄の並び・今の値・入力の確かめ・送る体。口は呼ばない。
//   値の決まりは口（app.ledger_rec_data・ledger_value_ok）と同じ。項目の値は data[項目の id]、担当は owner_id、1 件の金額は amount に分けて送る。
//   必須は口が確かめないので、ここで断る（取り込んだ 1 件には必須の空が在りうるので、直す時は「在った値を空にした」時だけ断る）
import { CATALOG } from "@kaname/errors/catalog";
import type { ColorKey } from "@/components/k";
import { colorOf } from "@/components/k/color-of";
import { inOrder, type DetailA, type LedgerA } from "./answer";

export interface FormField {
  /** 項目の id */
  id: string;
  name: string;
  /** 種類の鍵（text・money・percent・select・member・date・link。表に後から足した種類は字として扱う） */
  type: string;
  required: boolean;
  options: readonly string[] | null;
  /** 1 件の列に結ぶ項目（owner＝担当・amount＝1 件の金額）。ほかは null */
  column: "owner" | "amount" | null;
}
export interface FormSpec {
  /** 名前の欄の字（題の役の項目が在れば、その名前） */
  titleLabel: string;
  stages: readonly { id: string; name: string; color: ColorKey }[];
  fields: readonly FormField[];
}
/** 小窓の中の値（どれも字。空は ""） */
export interface FormValues {
  title: string;
  stage: string;
  body: string;
  /** 項目の id → 値の字 */
  fields: Readonly<Record<string, string>>;
}
/** 欄の誤り：欄の鍵（title・stage・body・項目の id）→ 文 */
export type FormErrors = Readonly<Record<string, string>>;

const TITLE_MAX = 200;
const BODY_MAX = 20_000;
const TEXT_MAX = 2000;
const FREE_SELECT_MAX = 200;
const AMOUNT_MAX = 999_999_999_999;
const MONEY_LIMIT = 1e15;
const len = (s: string): number => [...s].length;
const words = (code: string): string => CATALOG[code]?.message ?? "";
/** 台帳にまだ段階が無い時の正本の文 */
export const noStageText = (): string => words("E-REC-022");

export function formSpecOf(ledger: LedgerA): FormSpec {
  const fields = inOrder(ledger.fields);
  return {
    titleLabel: fields.find((f) => f.role === "title")?.name ?? "名前",
    stages: ledger.stages.map((s) => ({ id: s.id, name: s.name, color: colorOf(s) })),
    fields: fields
      .filter((f) => f.role !== "title")
      .map((f) => ({
        id: f.id,
        name: f.name,
        type: f.type,
        required: f.required,
        options: f.options,
        column: f.role === "owner" || f.role === "amount" ? f.role : null,
      })),
  };
}

const textOf = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** 最初の値：足す時は空（段階は最初の段階）・直す時は今の値 */
export function initValues(spec: FormSpec, now?: DetailA): FormValues {
  const of = (f: FormField): string => {
    if (!now) return "";
    if (f.column === "owner") return now.owner?.id ?? "";
    return textOf(f.column === "amount" ? now.amount : now.data[f.id]);
  };
  return {
    title: now?.title ?? "",
    stage: now?.stage_id ?? spec.stages[0]?.id ?? "",
    body: now?.body ?? "",
    fields: Object.fromEntries(spec.fields.map((f) => [f.id, of(f)])),
  };
}

const isNumber = (f: FormField): boolean => f.column === "amount" || f.type === "money" || f.type === "percent";
/** 選び肢の決まった「選択」か（決まっていなければ自由な字） */
export const hasOptions = (f: FormField): boolean => f.type === "select" && (f.options?.length ?? 0) > 0;

/** 比べる・送る前のそろえ：数は全角・桁区切り・単位を外す。字は前後の空白を落とす */
function clean(f: FormField, raw: string): string {
  const v = raw.normalize("NFC").trim();
  return isNumber(f)
    ? v
        .normalize("NFKC")
        .replace(/[,\s]/g, "")
        .replace(/^[¥\\]/, "")
        .replace(/[円%]$/, "")
    : v;
}

function fieldError(f: FormField, v: string): string | undefined {
  if (f.column === "amount")
    return /^\d+$/.test(v) && Number(v) <= AMOUNT_MAX
      ? undefined
      : `${f.name}は 0 以上の整数（12 桁まで）で入れてください`;
  if (f.type === "money")
    return /^-?\d+$/.test(v) && Math.abs(Number(v)) < MONEY_LIMIT
      ? undefined
      : `${f.name}は整数（15 桁まで）で入れてください`;
  if (f.type === "percent")
    return /^\d+(\.\d+)?$/.test(v) && Number(v) <= 100 ? undefined : `${f.name}は 0 から 100 の数で入れてください`;
  if (f.type === "date")
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? undefined : `${f.name}は年・月・日をそろえて入れてください`;
  if (f.type === "link")
    return /^https?:\/\//.test(v) && len(v) <= TEXT_MAX
      ? undefined
      : `${f.name}は https:// か http:// で始まるリンクを入れてください`;
  if (hasOptions(f)) return f.options?.includes(v) ? undefined : `${f.name}を選び直してください`;
  const max = f.type === "select" ? FREE_SELECT_MAX : TEXT_MAX;
  return len(v) <= max ? undefined : `${f.name}は ${max} 字までで入れてください`;
}

/** 入力の確かめ。before を渡すと直す時の確かめ（変えていない欄は断らない・段階は見ない） */
export function checkForm(spec: FormSpec, v: FormValues, before?: FormValues): FormErrors {
  const out: Record<string, string> = {};
  const title = v.title.normalize("NFC").trim();
  if (!title) out["title"] = words("E-REC-001");
  else if (/\p{Cc}/u.test(title)) out["title"] = words("E-REC-002");
  else if (len(title) > TITLE_MAX) out["title"] = `${spec.titleLabel}は ${TITLE_MAX} 字までで入れてください`;
  if (len(v.body) > BODY_MAX) out["body"] = `本文は ${BODY_MAX.toLocaleString("ja-JP")} 字までで入れてください`;
  if (!before && !spec.stages.some((s) => s.id === v.stage)) out["stage"] = noStageText();
  for (const f of spec.fields) {
    const now = clean(f, v.fields[f.id] ?? "");
    const old = before ? clean(f, before.fields[f.id] ?? "") : undefined;
    if (now === old) continue;
    const bad = now === "" ? (f.required ? `${f.name}を入れてください` : undefined) : fieldError(f, now);
    if (bad) out[f.id] = bad;
  }
  return out;
}

const valueOf = (f: FormField, v: string): string | number | null => (v === "" ? null : isNumber(f) ? Number(v) : v);

type Body = Record<string, unknown>;
/** 変えた項目だけを、列（owner_id・amount）と data に分けて並べる */
function fieldsBody(spec: FormSpec, changed: readonly { f: FormField; v: string }[]): Body {
  const data = Object.fromEntries(
    changed.filter((x) => x.f.column === null).map(({ f, v }) => [f.id, valueOf(f, v)] as const),
  );
  const column = (name: "owner" | "amount") => changed.find((x) => x.f.column === name);
  const owner = column("owner");
  const amount = column("amount");
  return {
    ...(owner ? { owner_id: valueOf(owner.f, owner.v) } : {}),
    ...(amount ? { amount: valueOf(amount.f, amount.v) } : {}),
    ...(Object.keys(data).length > 0 ? { data } : {}),
  };
}

/** 足す時に送る体（入れなかった欄は送らない） */
export function createBody(ledgerId: string, spec: FormSpec, v: FormValues): Body {
  const filled = spec.fields.map((f) => ({ f, v: clean(f, v.fields[f.id] ?? "") })).filter((x) => x.v !== "");
  return {
    ledger_id: ledgerId,
    title: v.title.normalize("NFC").trim(),
    stage_id: v.stage,
    ...(v.body.trim() ? { body: v.body } : {}),
    ...fieldsBody(spec, filled),
  };
}

/** 直す時に送る体：変えた欄だけ（空にした欄は null）。1 つも変えていなければ null */
export function updateBody(version: number, spec: FormSpec, before: FormValues, v: FormValues): Body | null {
  const title = v.title.normalize("NFC").trim();
  const changed = spec.fields
    .map((f) => ({ f, v: clean(f, v.fields[f.id] ?? ""), old: clean(f, before.fields[f.id] ?? "") }))
    .filter((x) => x.v !== x.old);
  const body: Body = {
    ...(title !== before.title ? { title } : {}),
    ...(v.body !== before.body ? { body: v.body } : {}),
    ...fieldsBody(spec, changed),
  };
  return Object.keys(body).length > 0 ? { version, ...body } : null;
}

/** 口の断りの欄（title・owner_id・amount・body・stage_id・data.<項目の id>）→ 小窓の欄の誤り。小窓に無い欄は返さない */
export function errorsFromApi(spec: FormSpec, fields: Readonly<Record<string, string>>, fallback: string): FormErrors {
  const keyOf = (name: string): string | undefined => {
    if (name === "title" || name === "body") return name;
    if (name === "stage_id") return "stage";
    if (name === "owner_id") return spec.fields.find((f) => f.column === "owner")?.id;
    if (name === "amount") return spec.fields.find((f) => f.column === "amount")?.id;
    const id = name.startsWith("data.") ? name.slice("data.".length) : "";
    return spec.fields.find((f) => f.id === id)?.id;
  };
  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, text]) => {
      const key = keyOf(name);
      return key ? [[key, text || fallback] as const] : [];
    }),
  );
}
