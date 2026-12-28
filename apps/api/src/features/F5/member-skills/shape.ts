// スキルの口（K-2021）の入力の確かめ（入口の契約の形に続く 2 層目）。外れは 422（details に欄）。
//   会社の側：use・off は boolean／note は前後の空白を落として 1〜200 字／limit は 1〜100（省くと 20）。
//   運営の側：鍵・名前・説明・中身・外に出る時の承認・操作する外部サービス・理由・配るプラン。
//   スキルの数・プランの数・種類の一覧はここに書かない（配るものの行と運営の入力で決まる）
import type { HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { unknownKey } from "../../V2/records/input.js";
import type { Row } from "./reply.js";

export { isUuid };

/** 読む件数：省いた時の件数と、1 回で読める天井 */
export const RUNS_DEFAULT_LIMIT = 20;
export const RUNS_MAX_LIMIT = 100;

const NOTE_MAX = 200;
const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const CREDENTIAL = /^[A-Z][A-Z0-9_]{0,63}$/;
const OUTS: readonly string[] = ["none", "approval"];

/** 口ごとの体の欄（入口の前処理とここの確かめが同じ並びを見る。外れた欄は欄の名前つきで断る） */
export const RUN_KEYS: readonly string[] = ["ticket_id", "note"];
const CONTENT_KEYS: readonly string[] = ["summary", "does", "out", "service", "change_reason"];
export const CREATE_KEYS: readonly string[] = ["key", "name", ...CONTENT_KEYS];
export const RELEASE_KEYS: readonly string[] = ["name", ...CONTENT_KEYS];
export const DEAL_KEYS: readonly string[] = ["plan_ids", "change_reason"];

/** 字で、空白を落とした長さが 1〜max か */
const textOk = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length >= 1 && v.length <= max;

/** 体が { <key>: boolean } ちょうどか。外れは 422 */
export function flagInput(input: Row, key: string): boolean | HookReply {
  const extra = unknownKey(input, [key]);
  if (extra !== undefined) return invalidField(extra);
  const v = input[key];
  return typeof v === "boolean" ? v : invalidField(key);
}

/** 使った記録の体 → { ticketId, note }（note は前後の空白を落とす）。外れは 422 */
export function runInput(input: Row): { ticketId: string; note: string } | HookReply {
  const extra = unknownKey(input, RUN_KEYS);
  if (extra !== undefined) return invalidField(extra);
  const ticketId = input["ticket_id"];
  if (!isUuid(ticketId)) return invalidField("ticket_id");
  const raw = input["note"];
  if (typeof raw !== "string") return invalidField("note");
  const note = raw.trim();
  return note.length >= 1 && note.length <= NOTE_MAX ? { ticketId: String(ticketId), note } : invalidField("note");
}

/** 問い合わせの limit → 件数。省くと RUNS_DEFAULT_LIMIT。外れは 422 */
export function limitOf(raw: string | undefined): number | HookReply {
  if (raw === undefined || raw === "") return RUNS_DEFAULT_LIMIT;
  const n = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  return Number.isInteger(n) && n >= 1 && n <= RUNS_MAX_LIMIT ? n : invalidField("limit");
}

/** 操作する外部サービス：無い・null は null／{ name, credential_name } ちょうど。外れは undefined */
function serviceOf(v: unknown): Row | null | undefined {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) return undefined;
  const s = v as Row;
  if (unknownKey(s, ["name", "credential_name"]) !== undefined) return undefined;
  const credential = s["credential_name"];
  if (!textOk(s["name"], 40) || typeof credential !== "string" || !CREDENTIAL.test(credential)) return undefined;
  return { name: s["name"], credential_name: credential };
}

/** 版の中身（summary・does・out・service）と理由。外れは 422 */
function contentOf(input: Row): { snapshot: Row; reason: string } | HookReply {
  if (!textOk(input["summary"], 200)) return invalidField("summary");
  if (!textOk(input["does"], 2000)) return invalidField("does");
  const out = input["out"];
  if (typeof out !== "string" || !OUTS.includes(out)) return invalidField("out");
  const service = serviceOf(input["service"]);
  if (service === undefined) return invalidField("service");
  const reason = input["change_reason"];
  if (!textOk(reason, 500)) return invalidField("change_reason");
  const snapshot: Row = { summary: input["summary"], does: input["does"], out, ...(service ? { service } : {}) };
  return { snapshot, reason: reason.trim() };
}

export interface OpsSkillBody {
  key: string | null;
  name: string | null;
  snapshot: Row;
  reason: string;
}

/** 作る口の体（key・name は必須）。外れは 422 */
export function createInput(input: Row): OpsSkillBody | HookReply {
  const extra = unknownKey(input, CREATE_KEYS);
  if (extra !== undefined) return invalidField(extra);
  const key = input["key"];
  if (typeof key !== "string" || !KEY.test(key)) return invalidField("key");
  if (!textOk(input["name"], 40)) return invalidField("name");
  const c = contentOf(input);
  return "snapshot" in c ? { key, name: input["name"].trim(), ...c } : c;
}

/** 新しい版を出す口の体（name は省ける＝今の名前のまま）。外れは 422 */
export function releaseInput(input: Row): OpsSkillBody | HookReply {
  const extra = unknownKey(input, RELEASE_KEYS);
  if (extra !== undefined) return invalidField(extra);
  const name = input["name"];
  if (name !== undefined && !textOk(name, 40)) return invalidField("name");
  const c = contentOf(input);
  return "snapshot" in c ? { key: null, name: typeof name === "string" ? name.trim() : null, ...c } : c;
}

/** プランで配る口の体。外れは 422 */
export function dealInput(input: Row): { planIds: string[]; reason: string } | HookReply {
  const extra = unknownKey(input, DEAL_KEYS);
  if (extra !== undefined) return invalidField(extra);
  const ids = input["plan_ids"];
  if (!Array.isArray(ids) || !ids.every((x) => isUuid(x))) return invalidField("plan_ids");
  const reason = input["change_reason"];
  if (!textOk(reason, 500)) return invalidField("change_reason");
  return { planIds: ids.map(String), reason: reason.trim() };
}
