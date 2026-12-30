// 付ける所の共通の道（K-2066・D-218）：やり取り・会話・チケットを作る・本文を書き終える口が使う。
//   順はいつも、確かめる（app.attachments_check が行を押さえる）→ 呼ぶ側が書く → 結ぶ（app.attachments_bind）。1 つの取引の中で呼ぶ。
//   要求の取引は、口が断りを返しても書いた物を戻さない。だから断るのは必ず書く前。結べない時は DB が例外にして取引ごと戻る
import type pg from "pg";
import { isUuid } from "@kaname/contracts";
import { refuse, isAttachmentRefusal, type AttachmentRefusal } from "./refuse.js";
import type { HookReply } from "../../../contract/deps.js";

export interface AttachmentRow {
  id: string;
  name: string;
  mime: string;
  size: number;
  is_image: boolean;
}
export interface FieldIssue {
  field: string;
  message: string;
}

/** 入力の attachment_ids の形（無ければ空の並び）。形の外れは欄つきの明細。重なりは 1 つにする */
export function attachmentIdsOf(raw: unknown): { ok: true; ids: string[] } | { ok: false; issue: FieldIssue } {
  if (raw === undefined) return { ok: true, ids: [] };
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string" || !isUuid(x)))
    return { ok: false, issue: { field: "attachment_ids", message: "付けるファイルを選び直してください" } };
  return { ok: true, ids: [...new Set((raw as string[]).map((x) => x.toLowerCase()))] };
}

/** 本文の木に画像の id が在るか（無ければ DB に聞かない） */
const hasImage = (v: unknown): boolean => {
  if (Array.isArray(v)) return v.some(hasImage);
  if (typeof v !== "object" || v === null) return false;
  return Object.entries(v).some(([k, x]) => (k === "attachment_id" ? typeof x === "string" : hasImage(x)));
};

export type Checked = { ids: string[] } | { refused: AttachmentRefusal };
/** 付けてよいかを確かめて行を押さえる。付ける物も画像も無ければ何も聞かない */
export async function checkAttachments(
  cl: pg.PoolClient,
  ids: readonly string[],
  at: { ticketId?: string; doc?: unknown } = {},
): Promise<Checked> {
  const doc = at.doc !== undefined && hasImage(at.doc) ? at.doc : null;
  if (!ids.length && doc === null) return { ids: [] };
  const v = (
    await cl.query<{ v: { ids?: string[]; error?: string } }>(
      "select app.attachments_check($1::uuid[], $2::uuid, $3::jsonb) as v",
      [ids, at.ticketId ?? null, doc === null ? null : JSON.stringify(doc)],
    )
  ).rows[0]!.v;
  if (isAttachmentRefusal(v.error)) return { refused: v.error };
  if (!Array.isArray(v.ids)) throw new Error("app.attachments_check の知らない答え");
  return { ids: v.ids };
}

/** 確かめた物を結ぶ。答えは付いた物の並び。付ける物が無ければ何もしない（null） */
export async function bindAttachments(
  cl: pg.PoolClient,
  ids: readonly string[],
  type: "ticket" | "ticket_message",
  owner: string,
): Promise<AttachmentRow[] | null> {
  if (!ids.length) return null;
  return (
    await cl.query<{ v: AttachmentRow[] }>("select app.attachments_bind($1::uuid[], $2, $3::uuid) as v", [
      ids,
      type,
      owner,
    ])
  ).rows[0]!.v;
}

type Said = Record<string, unknown> | null;
/** 要求の取引の中で会話に言う口（チケット・作る画面）：確かめる → 言う → 言った行と仕事に付ける。付けられない時は { attachment_error } */
export async function sayWithAttachments(
  cl: pg.PoolClient,
  ids: readonly string[],
  say: () => Promise<Said>,
): Promise<Said> {
  const c = await checkAttachments(cl, ids);
  if ("refused" in c) return { attachment_error: c.refused };
  const v = await say();
  if (!v || typeof v["error"] === "string" || !c.ids.length) return v;
  await cl.query("select app.talk_attach($1::uuid, $2::uuid, $3::uuid[])", [v["message_id"], v["job_id"], c.ids]);
  return v;
}

/** 会話に言う関数の答えが、付けられない断りなら口の答え */
export function attachmentReply(v: Said): HookReply | null {
  const why = v?.["attachment_error"];
  return isAttachmentRefusal(why) ? refuse(why) : null;
}
