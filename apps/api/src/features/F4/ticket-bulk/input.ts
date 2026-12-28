// まとめて変える口（bulkUpdateTickets・K-2055・D-211）の入力の確かめ。DB に触らない純粋な関数だけ。
//   体は ticket_ids（uuid・1〜50 件）と、変える欄をちょうど 1 つ（assignee_member_id・due_on・parent_ticket_id）と reason。
//   担当者と期限を変えるときは理由が要る（D-125.33）。親には理由を付けない。知らない欄は入口の strict な形が先に 422 にする。
//   1 件ずつ変える口と同じ形の決まりを使う（期限は dueIssues・渡すは parseCreate）。写しを作らない
import { isUuid } from "@kaname/contracts";
import type { Row } from "@kaname/db/repository";
import type { HookReply } from "../../../contract/deps.js";
import { dueIssues } from "../../F7/due/fields.js";
import { fromCatalog, invalid } from "../../F8/handovers/errors.js";
import { isReply, parseCreate } from "../../F8/handovers/input.js";
import { sortIssues } from "../ticket-sort/fields.js";

/** 1 回の呼び出しで扱うチケットの上限（1 件ずつ別の取引で書くので、待ち時間の見積もりのため） */
export const BULK_MAX = 50;
/** 変える欄（1 回に 1 つ） */
export const BULK_FIELDS = ["assignee_member_id", "due_on", "parent_ticket_id"] as const;

export type BulkChange =
  | { kind: "assignee"; memberId: string; reason: string }
  /** 1 件ずつの直す口（updateTicket）にそのまま渡す体 */
  | { kind: "update"; body: Row };
export interface BulkInput {
  ids: string[];
  change: BulkChange;
}

const has = (raw: Row, k: string): boolean => raw[k] !== undefined;

function parseIds(v: unknown): string[] | HookReply {
  const bad = invalid("ticket_ids", `チケットは 1〜${BULK_MAX} 件の id で選んでください`);
  if (!Array.isArray(v) || v.length < 1 || v.length > BULK_MAX) return bad;
  if (!v.every((x): x is string => typeof x === "string" && isUuid(x))) return bad;
  return [...new Set(v.map((x) => x.toLowerCase()))];
}

/** 期限の断りの欄の名前（due_reason）を、この口の欄（reason）に替える */
function asReason(reply: HookReply): HookReply {
  const body = reply.body as { details?: { field: string; message: string }[] };
  const details = (body.details ?? []).map((d) => (d.field === "due_reason" ? { ...d, field: "reason" } : d));
  return { ...reply, body: { ...body, details } };
}

function parseChange(raw: Row, field: (typeof BULK_FIELDS)[number]): BulkChange | HookReply {
  if (field === "parent_ticket_id") {
    if (has(raw, "reason")) return invalid("reason", "担当者か期限を変えるときだけ書けます");
    const body = { parent_ticket_id: raw["parent_ticket_id"] };
    return sortIssues(body) ?? { kind: "update", body };
  }
  if (field === "due_on") {
    const body: Row = {
      due_on: raw["due_on"],
      ...(has(raw, "reason") ? { due_reason: raw["reason"] } : {}),
    };
    const issue = dueIssues(body);
    return issue ? asReason(issue) : { kind: "update", body };
  }
  const memberId = raw["assignee_member_id"];
  if (typeof memberId !== "string" || !isUuid(memberId))
    return fromCatalog("E-HND-013", 422, { field: "assignee_member_id" });
  const checked = parseCreate({ kind: "distribute", to_member_id: memberId, reason: raw["reason"] });
  if (isReply(checked)) return checked;
  return { kind: "assignee", memberId: memberId.toLowerCase(), reason: checked.reason };
}

/** 体 → 変えるチケットと変える中身。形の外は 422 の答え */
export function parseBulk(raw: Row): BulkInput | HookReply {
  const ids = parseIds(raw["ticket_ids"]);
  if (!Array.isArray(ids)) return ids;
  const sent = BULK_FIELDS.filter((f) => has(raw, f));
  if (sent.length !== 1)
    return invalid(sent[1] ?? "body", "変える欄は、担当者・期限・親チケットのどれか 1 つを送ってください");
  const change = parseChange(raw, sent[0]!);
  return isReply(change) ? change : { ids, change };
}
