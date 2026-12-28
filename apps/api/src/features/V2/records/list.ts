// listLedgerRecords（GET /api/v1/records?ledger_id=<uuid>・K-2019）と getLedgerRecord（GET /api/v1/records/:id）。
//   問い合わせは ledger_id だけ（必須・uuid・知らない名前は 422）。見える範囲・止まっている日数・要約・案・上限は
//   DB の関数 app.ledger_record_list・app.ledger_record_get が 1 回で返す（件ごとに問い合わせない・数は表 ledger_limits の行）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { isUuid } from "./input.js";
import { detailReply, recFn } from "./reply.js";

export function createListLedgerRecords(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "台帳の一覧を読む",
    "select app.ledger_record_list($1) as v",
    (a) => {
      const q = a.c.req.query();
      const unknown = Object.keys(q).find((k) => k !== "ledger_id");
      if (unknown !== undefined) return invalidField(unknown);
      return isUuid(q["ledger_id"]) ? [q["ledger_id"]] : invalidField("ledger_id");
    },
    (v) => ({ status: 200, body: { data: v["rows"], meta: v["meta"] } }),
  );
}

export function createGetLedgerRecord(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "台帳の 1 件を読む",
    "select app.ledger_record_get($1) as v",
    (a) => (isUuid(a.id) ? [a.id] : invalidField("id")),
    detailReply(200),
  );
}
