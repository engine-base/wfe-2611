// 仮説と施策の口（K-2054）の入力の確かめ。入口（契約の strict な形・必須・値域）の前の前処理と、契約に書けない決まり。
//   前処理：知らない欄を欄の名前つきで断る・題は前後の空白を落として NFC にそろえ、空と制御文字を断る・ほかの字の欄は空なら null にする
import type { HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { charLength, cleanTitle, isObj, isRealDate, isUuid, unknownKey, type Pre, type Row } from "../records/input.js";

export const TITLE_MAX = 200;
export const STEPS_MAX = 20;
const YEN_MAX = 999_999_999_999;
const CONTROL_RE = /\p{Cc}/u;
/** 空なら null にそろえる字の欄 */
const TEXTS = ["need", "reason", "metric", "unit", "learned", "note"] as const;
const DATES = ["judge_on", "next_judge_on", "starts_on", "ends_on", "due_on"] as const;
const MEASURE_KEYS = ["title", "owner_id", "budget_yen", "cost_yen", "starts_on", "ends_on", "steps"] as const;

const isTitle = (t: string | null): t is string =>
  t !== null && t !== "" && !CONTROL_RE.test(t) && charLength(t) <= TITLE_MAX;

/** 知らない欄を断り、字の欄をそろえた新しい体を作る前処理 */
export function hypInput(keys: readonly string[]): (raw: unknown) => Pre {
  return (raw) => {
    if (!isObj(raw)) return { input: {} };
    const extra = unknownKey(raw, keys);
    if (extra !== undefined) return { reply: invalidField(extra) };
    const texts = TEXTS.filter((k) => typeof raw[k] === "string").map((k) => [k, String(raw[k]).trim() || null]);
    const base = { ...raw, ...Object.fromEntries(texts) } as Row;
    if (typeof raw["title"] !== "string") return { input: base };
    const title = cleanTitle(raw["title"]);
    return isTitle(title) ? { input: { ...base, title } } : { reply: invalidField("title") };
  };
}

/** 日の欄が暦に在るか。無い日の最初の欄を断る */
export function datesCheck(input: Row, prefix = ""): HookReply | undefined {
  const bad = DATES.find((k) => input[k] !== undefined && input[k] !== null && !isRealDate(input[k]));
  return bad === undefined ? undefined : invalidField(`${prefix}${bad}`);
}

export const isYen = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= YEN_MAX);

/** 施策の手順（採るとチケットになる題）を整えた並び。形が違えば null */
export function stepsOf(v: unknown): readonly string[] | null {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > STEPS_MAX) return null;
  const titles = v.map(cleanTitle);
  return titles.every(isTitle) ? titles : null;
}

/** 仮説と一緒に足す施策（measure）。整えた新しい物か、欄つきの断り */
export function measureOf(v: unknown): Row | null | HookReply {
  if (v === undefined || v === null) return null;
  if (!isObj(v)) return invalidField("measure");
  const extra = unknownKey(v, MEASURE_KEYS);
  if (extra !== undefined) return invalidField(`measure.${extra}`);
  const title = cleanTitle(v["title"]);
  if (!isTitle(title)) return invalidField("measure.title");
  const owner = v["owner_id"] ?? null;
  if (owner !== null && !isUuid(owner)) return invalidField("measure.owner_id");
  if (!isYen(v["budget_yen"])) return invalidField("measure.budget_yen");
  if (!isYen(v["cost_yen"])) return invalidField("measure.cost_yen");
  const steps = stepsOf(v["steps"]);
  if (steps === null) return invalidField("measure.steps");
  return datesCheck(v, "measure.") ?? { ...v, title, owner_id: owner, steps };
}
