// 欄の組「詰まっています」（K-1965・D-125.97）。チケットを直す口（updateTicket）の欄ごとの処理の表に登録する（ticket-update/fields.ts）。
//   stuck_reason：字（1〜200 字・空白だけは不可）で手で上げる・null で外す。自動の詰まり（保留・返事待ち）は DB の app.ticket_stuck が読むときに決める。
//   書くのは関門 C2 の DB の関数 app.ticket_stuck_set（列・更新の 1 行・証跡を 1 つの処理で）だけ
import type pg from "pg";
import type { Row } from "@kaname/db/repository";
import type { HookReply } from "../../../contract/deps.js";
import type { GroupResult, TicketFieldGroup } from "../../ticket-update/fields.js";
import { bare, down, invalid } from "../due/errors.js";

export const STUCK_FIELDS = ["stuck_reason"] as const;
export const STUCK_MAX = 200;
export const STUCK_MESSAGE = "何に詰まっているかを 200 文字までで書いてください";
const bad = (): HookReply => invalid([{ field: "stuck_reason", message: STUCK_MESSAGE }]);

/** 形の決まり（契約に書ける物だけ）。違えば 422 の答え、合えば null */
export function stuckIssues(raw: Row): HookReply | null {
  const v = raw["stuck_reason"];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string" || v.includes("\u0000") || [...v].length > STUCK_MAX) return bad();
  // eslint-disable-next-line no-control-regex -- 制御文字だけの字は空と同じ
  return v.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim() === "" ? bad() : null;
}

type Stuck = Row & { error?: unknown };

function replyOf(word: string): HookReply {
  switch (word) {
    case "not_found":
      return bare("E-PAGE-001", 404);
    case "not_member":
    case "not_writable":
      return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
    case "done":
      return bare("E-CONF-018", 409);
    case "bad_reason":
      return bad();
    default:
      return down("詰まりを変える", word);
  }
}

async function apply(cl: pg.PoolClient, ticketId: string, input: Row): Promise<GroupResult> {
  const r = (
    await cl.query<{ v: Stuck | null }>("select app.ticket_stuck_set($1, $2::jsonb) as v", [
      ticketId,
      JSON.stringify(input),
    ])
  ).rows[0]?.v;
  if (!r) return { ok: false, reply: replyOf("empty") };
  if (r.error !== undefined) return { ok: false, reply: replyOf(String(r.error)) };
  return { ok: true, data: { ticket: r["ticket"], changed: r["changed"], message_id: r["message_id"] ?? null } };
}

export const stuckFields: TicketFieldGroup = {
  name: "stuck",
  fields: STUCK_FIELDS,
  inputIssues: stuckIssues,
  apply,
};
