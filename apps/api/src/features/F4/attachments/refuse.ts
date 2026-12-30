// ファイルを付ける（K-2066・D-218）の断り。番号の字は正本 07_qa/test-specs/errors.d/K-2066.json から引く（ここに文を書かない）。
//   体は { error, code, message }（とあれば detail）。ログにもここにもファイルの名前を出さない
import { KanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";

/** 理由 → 番号と HTTP の状態 */
const REFUSALS = {
  too_large: { code: "E-ATT-001", status: 422, error: "too_large" },
  blocked: { code: "E-ATT-002", status: 422, error: "unsupported_media_type" },
  empty: { code: "E-ATT-003", status: 422, error: "validation_failed" },
  total: { code: "E-ATT-004", status: 409, error: "conflict" },
  too_many: { code: "E-ATT-005", status: 422, error: "validation_failed" },
  expired: { code: "E-ATT-006", status: 410, error: "gone" },
  not_found: { code: "E-ATT-007", status: 404, error: "not_found" },
} as const;
export type AttachmentRefusal = keyof typeof REFUSALS;
export const isAttachmentRefusal = (v: unknown): v is AttachmentRefusal => typeof v === "string" && v in REFUSALS;

export function refusalBody(
  why: AttachmentRefusal,
  detail?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { code, error } = REFUSALS[why];
  return { error, code, message: new KanameError(code).entry.message, ...(detail ? { detail } : {}) };
}
export const refuse = (why: AttachmentRefusal, detail?: Readonly<Record<string, unknown>>): HookReply => ({
  status: REFUSALS[why].status,
  body: refusalBody(why, detail),
});

export const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
/** DB か置き場が使えない：503・E-PAGE-003。ログは場所と例外の種類だけ */
export function down(where: string, e: unknown): HookReply {
  console.error(`[attachments] ${where}：止めた（${typeof e === "string" ? e : kindOf(e)}）`);
  const x = new KanameError("E-PAGE-003").entry;
  return {
    status: 503,
    body: { error: "unavailable", code: "E-PAGE-003", message: x.message, action: x.action },
  };
}
/** 見つからない（見えない・別の会社・消した物も同じ。在るかを漏らさない） */
export const notFound = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
