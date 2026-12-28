// 付ける・外す・渡す・配るもの（K-2019・関門 C2）：linkLedgerRecordTicket・unlinkLedgerRecordTicket・setLedgerRecordShares・setLedgerStageDispatch。
//   どれも DB の関数を 1 つの取引で 1 回呼ぶ。渡す・配るものは「渡した並びが今の全部」（無い行は外れる）。
//   配るものは ledger_stages.rules の dispatch の鍵だけを書く（rules のほかの鍵は変えない）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { charLength, isObj, isReply, isUuid, strictInput, titleOf } from "./input.js";
import { detailReply, recFn, recWrite, type Row } from "./reply.js";

export const NOTE_MAX = 500;
export const linkInput = strictInput(["ticket_id", "kind"]);
export const sharesInput = strictInput(["shares"]);
export const dispatchInput = strictInput(["items"]);

export function createLinkLedgerRecordTicket(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "台帳の 1 件にチケットを付ける",
    "select app.ledger_record_link($1, $2, $3) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      if (!isUuid(a.input["ticket_id"])) return invalidField("ticket_id");
      const kind = a.input["kind"];
      return kind === "child" || kind === "related" ? [a.id, a.input["ticket_id"], kind] : invalidField("kind");
    },
    detailReply(201),
  );
}

export function createUnlinkLedgerRecordTicket(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "台帳の 1 件からチケットを外す",
    "select app.ledger_record_unlink($1, $2) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const ticket = a.c.req.param("ticket_id");
      return isUuid(ticket) ? [a.id, ticket] : invalidField("ticket_id");
    },
    detailReply(200),
  );
}

/** 渡す先の並びの形（{ guest_group_id, field_ids }）。外れは 422 の答え */
function sharesOf(shares: unknown): Row[] | HookReply {
  if (!Array.isArray(shares)) return invalidField("shares");
  const out: Row[] = [];
  for (const [i, s] of shares.entries()) {
    if (!isObj(s)) return invalidField(`shares.${i}`);
    const unknown = Object.keys(s).find((k) => k !== "guest_group_id" && k !== "field_ids");
    if (unknown !== undefined) return invalidField(`shares.${i}.${unknown}`);
    if (!isUuid(s["guest_group_id"])) return invalidField(`shares.${i}.guest_group_id`);
    const ids = s["field_ids"];
    if (!Array.isArray(ids) || !ids.every(isUuid)) return invalidField(`shares.${i}.field_ids`);
    out.push({ guest_group_id: s["guest_group_id"], field_ids: ids });
  }
  return out;
}

export function createSetLedgerRecordShares(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "台帳の 1 件を渡す",
    "select app.ledger_record_shares_set($1, $2::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const shares = sharesOf(a.input["shares"]);
      return isReply(shares) ? shares : [a.id, JSON.stringify(shares)];
    },
    detailReply(200),
  );
}

/** 配るものの並びの形（{ id?, title, note?, assignee_id }）。外れは 422 の答え */
function itemsOf(items: unknown): Row[] | HookReply {
  if (!Array.isArray(items)) return invalidField("items");
  const out: Row[] = [];
  for (const [i, it] of items.entries()) {
    if (!isObj(it)) return invalidField(`items.${i}`);
    const unknown = Object.keys(it).find((k) => !["id", "title", "note", "assignee_id"].includes(k));
    if (unknown !== undefined) return invalidField(`items.${i}.${unknown}`);
    const id = it["id"];
    if (id !== undefined && !isUuid(id)) return invalidField(`items.${i}.id`);
    const title = titleOf(it["title"], `items.${i}.title`);
    // 配るものの題の空・制御文字は欄だけで断る（1 件の名前の番号は使わない）
    if (typeof title !== "string") return invalidField(`items.${i}.title`);
    const note = it["note"] ?? "";
    if (typeof note !== "string" || charLength(note) > NOTE_MAX) return invalidField(`items.${i}.note`);
    if (!isUuid(it["assignee_id"])) return invalidField(`items.${i}.assignee_id`);
    out.push({ ...(id === undefined ? {} : { id }), title, note, assignee_id: it["assignee_id"] });
  }
  return out;
}

export function createSetLedgerStageDispatch(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "段階の配るものを決める",
    "select app.ledger_stage_dispatch_set($1, $2::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const items = itemsOf(a.input["items"]);
      return isReply(items) ? items : [a.id, JSON.stringify(items)];
    },
    (v) => ({ status: 200, body: { data: { stage_id: v["stage_id"], items: v["items"] } } }),
  );
}
