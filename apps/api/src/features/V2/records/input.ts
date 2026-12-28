// 台帳の 1 件の口（K-2019）の入力の確かめ。入口（契約の strict な形・必須・値域）の前の前処理と、契約に書けない決まり。
//   前処理（Hook.input）：知らない欄を欄の名前つきで断る・名前の前後の空白（全角・タブも）を落として NFC にそろえる・
//   空は E-REC-001・制御文字は E-REC-002。値の決まり（項目の種類・担当・段階）は DB の関数が台帳の形の行で確かめる
import type { HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { invalidCoded, type Row } from "./reply.js";

export { isUuid };
export type { Row };

export const TITLE_MAX = 200;
/** data を JSON にした大きさの守り（バイト） */
export const DATA_MAX_BYTES = 16 * 1024;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CONTROL_RE = /\p{Cc}/u;

export type Pre = { input: Row } | { reply: HookReply };
export const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
export const isReply = (v: unknown): v is HookReply => isObj(v) && "status" in v && "body" in v;
export const charLength = (s: string): number => [...s].length;

/** 名前の正規化：前後の空白（全角・タブも）を落として NFC。字でなければ null */
export function cleanTitle(v: unknown): string | null {
  return typeof v === "string" ? v.replace(/^[\s　]+|[\s　]+$/gu, "").normalize("NFC") : null;
}

/** 名前の確かめ：正規化した字か、断り（空 E-REC-001・制御文字 E-REC-002・長すぎは欄だけ）。字でない値は入口に任せる（undefined） */
export function titleOf(v: unknown, field: string): string | HookReply | undefined {
  const t = cleanTitle(v);
  if (t === null) return undefined;
  if (t === "") return invalidCoded("E-REC-001", field);
  if (CONTROL_RE.test(t)) return invalidCoded("E-REC-002", field);
  return charLength(t) > TITLE_MAX ? invalidField(field) : t;
}

/** 実在する日の YYYY-MM-DD か */
export function isRealDate(v: unknown): boolean {
  const m = typeof v === "string" ? DATE_RE.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** 決めた欄に無い最初の欄の名前（無ければ undefined） */
export const unknownKey = (input: Row, keys: readonly string[]): string | undefined =>
  Object.keys(input).find((k) => !keys.includes(k));

/** 知らない欄だけを欄の名前つきで断る前処理（中身は変えない。物でない体は、そのまま契約の形の確かめに渡す） */
export const onlyKeys =
  (keys: readonly string[]) =>
  (raw: unknown): Pre => {
    const extra = isObj(raw) ? unknownKey(raw, keys) : undefined;
    return extra === undefined ? { input: raw as Row } : { reply: invalidField(extra) };
  };

/** 知らない欄を欄の名前つきで断る前処理を作る。title が在れば正規化する（rows の中は口が見る） */
export function strictInput(keys: readonly string[]): (raw: unknown) => Pre {
  return (raw: unknown): Pre => {
    if (!isObj(raw)) return { input: {} };
    const unknown = unknownKey(raw, keys);
    if (unknown !== undefined) return { reply: invalidField(unknown) };
    if (!("title" in raw)) return { input: raw };
    const t = titleOf(raw["title"], "title");
    if (isReply(t)) return { reply: t };
    return { input: t === undefined ? raw : { ...raw, title: t } };
  };
}

/** 足す・直す・動かすで共にする欄の確かめ（契約に書けない分）。外れは 422 の答え */
export function fieldsCheck(input: Row): HookReply | undefined {
  const on = input["occurred_on"];
  if (on !== undefined && on !== null && !isRealDate(on)) return invalidField("occurred_on");
  if (!("data" in input)) return undefined;
  const data = input["data"];
  if (!isObj(data) || Buffer.byteLength(JSON.stringify(data), "utf8") > DATA_MAX_BYTES) return invalidField("data");
  return undefined;
}

/** 欄を除いた新しい物（道と別の引数で渡す欄を体に残さない） */
export const without = (input: Row, drop: readonly string[]): Row =>
  Object.fromEntries(Object.entries(input).filter(([k]) => !drop.includes(k)));

/** 取り込みの rows：1 行は { title, data? }。名前を正規化した並びか、断り（欄 rows.<n>…） */
export function importRows(rows: unknown): Row[] | HookReply {
  if (!Array.isArray(rows) || rows.length === 0) return invalidField("rows");
  const out: Row[] = [];
  for (const [i, row] of rows.entries()) {
    if (!isObj(row)) return invalidField(`rows.${i}`);
    const unknown = Object.keys(row).find((k) => k !== "title" && k !== "data");
    if (unknown !== undefined) return invalidField(`rows.${i}.${unknown}`);
    const t = titleOf(row["title"], `rows.${i}.title`);
    if (t === undefined) return invalidField(`rows.${i}.title`);
    if (isReply(t)) return t;
    if (
      "data" in row &&
      (!isObj(row["data"]) || Buffer.byteLength(JSON.stringify(row["data"]), "utf8") > DATA_MAX_BYTES)
    )
      return invalidField(`rows.${i}.data`);
    out.push("data" in row ? { title: t, data: row["data"] } : { title: t });
  }
  return out;
}
