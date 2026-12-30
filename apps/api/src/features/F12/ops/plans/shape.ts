// プランの形：上限の行（quotas）と知らせる %（notify_percent）の値の決まり（K-2029・D-128.72・2026-12-27 23:28 の決め）。
//   数・値・種類を決め打ちにしない：上限の行は運営が 0〜20 行を自由に決める（名前・数・単位・説明）。
//   契約の VALUE_RANGES（05_flow/screen_api.d/K-988.py）と同じ字。ここは入口に頼らない 2 層目・DB の app.plan_quotas_ok が 3 層目。
//   渡された並びは書き換えない（新しい並びを返す）
import { randomBytes } from "node:crypto";
import type { PlanQuota } from "@kaname/contracts";

export const QUOTA_MAX = 20;
export const QUOTA_LABEL_MAX = 40;
export const QUOTA_UNIT_MAX = 20;
export const QUOTA_NOTE_MAX = 200;
export const QUOTA_AMOUNT_MAX = 2_000_000_000;
export const NOTIFY_MIN = 1;
export const NOTIFY_MAX = 100;
export const QUOTA_KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** もう使わない行の鍵（超過の値段。運営の AI は上限で止まる・K-2051）。DB の app.plan_quota_retired と同じ */
const RETIRED_KEYS: readonly string[] = ["llm_managed_metered_yen"];
/** 運営が用意する API の月の上限の行（万・K-2059）。DB の app.plan_llm_limit_of が読む。範囲の外の数は「上限なし」と読まれるので、書く時に断る */
const MANAGED_KEY = "llm_managed";
export const MANAGED_MIN = 1;
export const MANAGED_MAX = 99_999;
/** 決まった単位の数の行（範囲は MANAGED_MIN〜MANAGED_MAX）。ファイルの上限（K-2066）は DB の app.attachment_rules_of が読み、行が無ければ全体の既定（合計は上限なし） */
const UNIT_OF: Readonly<Record<string, string>> = { attachment_max: "MB", attachment_total: "GB" };

export type { PlanQuota };
export interface ShapeDetail {
  field: string;
  message: string;
}
export interface ShapePatch {
  quotas?: PlanQuota[];
  notify_percent?: number | null;
}

const FIELDS: readonly string[] = ["key", "label", "amount", "unit", "note"];
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const len = (s: string): number => [...s].length;

/** 任意の字の欄（省くと ""）。字でない・長すぎるは null */
function textOf(v: unknown, max: number): string | null {
  if (v === undefined) return "";
  if (typeof v !== "string") return null;
  const s = v.trim();
  return len(s) <= max ? s : null;
}

/** 上限の行 1 つ。決まりの外は null */
function quotaOf(raw: unknown): PlanQuota | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some((k) => !FIELDS.includes(k))) return null;
  if (r["key"] !== undefined && !(typeof r["key"] === "string" && QUOTA_KEY.test(r["key"]))) return null;
  if (typeof r["key"] === "string" && RETIRED_KEYS.includes(r["key"])) return null;
  const label = typeof r["label"] === "string" ? r["label"].trim() : "";
  if (len(label) < 1 || len(label) > QUOTA_LABEL_MAX) return null;
  const amount = r["amount"] === undefined ? null : r["amount"];
  if (amount !== null && !isInt(amount, 0, QUOTA_AMOUNT_MAX)) return null;
  const fixed = typeof r["key"] === "string" && Object.hasOwn(UNIT_OF, r["key"]) ? UNIT_OF[r["key"]] : undefined;
  if (fixed !== undefined && (!isInt(amount, MANAGED_MIN, MANAGED_MAX) || r["unit"] !== fixed)) return null;
  if (r["key"] === MANAGED_KEY && !isInt(amount, MANAGED_MIN, MANAGED_MAX)) return null;
  const unit = textOf(r["unit"], QUOTA_UNIT_MAX);
  const note = textOf(r["note"], QUOTA_NOTE_MAX);
  if (unit === null || note === null) return null;
  // 数か説明のどちらかが要る
  if (amount === null && note === "") return null;
  const key = typeof r["key"] === "string" ? r["key"] : `q${randomBytes(4).toString("hex")}`;
  return { key, label, amount, unit, note };
}

/** 上限の行の並び。決まりの外は null */
function quotasOf(raw: unknown): PlanQuota[] | null {
  if (!Array.isArray(raw) || raw.length > QUOTA_MAX) return null;
  const rows: PlanQuota[] = [];
  for (const one of raw) {
    const q = quotaOf(one);
    if (!q) return null;
    if (rows.some((x) => x.key === q.key || x.label === q.label)) return null;
    rows.push(q);
  }
  return rows;
}

/** 体に鍵 quotas・notify_percent が在る時だけ見る。通れば DB に渡す形（前後の空白を落とし、key の無い行に key を付ける） */
export function checkShape(
  input: Record<string, unknown>,
): { ok: true; patch: ShapePatch } | { ok: false; details: ShapeDetail[] } {
  const details: ShapeDetail[] = [];
  const patch: ShapePatch = {};
  if (input["quotas"] !== undefined) {
    const rows = quotasOf(input["quotas"]);
    if (rows) patch.quotas = rows;
    else details.push({ field: "quotas", message: "値の決まりの外" });
  }
  const n = input["notify_percent"];
  if (n !== undefined) {
    if (n === null || isInt(n, NOTIFY_MIN, NOTIFY_MAX)) patch.notify_percent = n;
    else details.push({ field: "notify_percent", message: "値の決まりの外" });
  }
  return details.length ? { ok: false, details } : { ok: true, patch };
}
