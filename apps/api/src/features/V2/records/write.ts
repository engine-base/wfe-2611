// 台帳の 1 件を書く口（K-2019・関門 C2）：createLedgerRecord・updateLedgerRecord・moveLedgerRecordStage・deleteLedgerRecord・importLedgerRecords。
//   どれも DB の関数を 1 つの取引で 1 回呼ぶ（見える → 扱える → 版 → 入力の順に関数が確かめ、1 件・配るチケット・証跡を一緒に書く）。
//   足す・取り込むは台帳の行を for update で取ってから番号を振る（同時の 2 本でも重ならない・落ちたら番号も進まない）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { fieldsCheck, importRows, isReply, isUuid, strictInput, without } from "./input.js";
import { detailReply, recFn, recWrite } from "./reply.js";

const EDITABLE = ["title", "owner_id", "amount", "occurred_on", "body", "data"] as const;
export const createInput = strictInput(["ledger_id", "stage_id", ...EDITABLE]);
export const updateInput = strictInput(["version", ...EDITABLE]);
export const moveInput = strictInput(["version", "stage_id", "occurred_on", "amount", "dispatch_ids"]);
export const importInput = strictInput(["ledger_id", "rows", "draft_id"]);

const isVersion = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1;

export function createCreateLedgerRecord(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "台帳の 1 件を足す",
    "select app.ledger_record_create($1, $2::jsonb) as v",
    (a) => {
      if (!isUuid(a.input["ledger_id"])) return invalidField("ledger_id");
      if (typeof a.input["title"] !== "string") return invalidField("title");
      return fieldsCheck(a.input) ?? [a.input["ledger_id"], JSON.stringify(without(a.input, ["ledger_id"]))];
    },
    detailReply(201),
  );
}

export function createUpdateLedgerRecord(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "台帳の 1 件を直す",
    "select app.ledger_record_update($1, $2, $3::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      if (!isVersion(a.input["version"])) return invalidField("version");
      // 変える欄が 1 つも無い体は断る（版だけを進めない・欄は version）
      if (!EDITABLE.some((k) => k in a.input)) return invalidField("version");
      return fieldsCheck(a.input) ?? [a.id, a.input["version"], JSON.stringify(without(a.input, ["version"]))];
    },
    detailReply(200),
  );
}

export function createMoveLedgerRecordStage(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "台帳の 1 件の段階を動かす",
    "select app.ledger_record_move($1, $2, $3, $4::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      if (!isVersion(a.input["version"])) return invalidField("version");
      if (!isUuid(a.input["stage_id"])) return invalidField("stage_id");
      const ids = a.input["dispatch_ids"];
      if (ids !== undefined && (!Array.isArray(ids) || !ids.every(isUuid))) return invalidField("dispatch_ids");
      return (
        fieldsCheck(a.input) ?? [
          a.id,
          a.input["version"],
          a.input["stage_id"],
          JSON.stringify(without(a.input, ["version", "stage_id"])),
        ]
      );
    },
    (v) => ({ status: 200, body: { data: v["record"], meta: { dispatched: v["dispatched"] } } }),
  );
}

export function createDeleteLedgerRecord(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "台帳の 1 件を消す",
    "select app.ledger_record_delete($1) as v",
    (a) => (isUuid(a.id) ? [a.id] : invalidField("id")),
    (v) => ({ status: 200, body: { data: { id: v["id"] } } }),
  );
}

export function createImportLedgerRecords(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "台帳に取り込む",
    "select app.ledger_record_import($1, $2::jsonb, $3) as v",
    (a) => {
      if (!isUuid(a.input["ledger_id"])) return invalidField("ledger_id");
      const draft = a.input["draft_id"] ?? null;
      if (draft !== null && !isUuid(draft)) return invalidField("draft_id");
      const rows = importRows(a.input["rows"]);
      return isReply(rows) ? rows : [a.input["ledger_id"], JSON.stringify(rows), draft];
    },
    (v) => ({
      status: 201,
      body: { data: { ledger_id: v["ledger_id"], stage_id: v["stage_id"], count: v["count"], ids: v["ids"] } },
    }),
  );
}
