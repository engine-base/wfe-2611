// 自分のAI の仕事（K-2019・D-076）：requestLedgerImportDraft・getLedgerImportDraft・requestLedgerAdvice・resolveLedgerAdvice・submitLedgerAiResult。
//   頼む口は DB の関数 app.ledger_ai_enqueue が 1 つの取引で、仕事の行（pending）・PC に積む仕事・証跡を書く（PC がつながっていない・作っている途中は積まない）。
//   結果の口は PC の印（x-bridge-session・役 device）で叩く。答えの形の確かめは DB の関数 app.bridge_ledger_ai_result が持つ（決めた欄だけで組み直して保存）。
//   リストの中身・案の文は答えにもログにも出さない（ログは場所と例外の種類だけ）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField, kindOf, unavailable } from "../../F9/settings/fn-reply.js";
import { charLength, cleanTitle, isObj, isUuid, strictInput, type Pre } from "./input.js";
import { notFound, recFn, recWrite, refusal, type Row } from "./reply.js";

export const FILE_NAME_MAX = 200;
export const COLUMNS_MAX = 50;
export const CELL_MAX = 2000;
export const FAILED_MAX = 400;

export const draftInput = strictInput(["ledger_id", "file_name", "columns", "rows"]);
export const adviceInput = strictInput(["ledger_id"]);
export const resolveInput = strictInput(["action"]);
/** 結果の口：result の中は送られたまま DB に渡す（AI の作った文を変えない）。知らない欄だけ欄の名前つきで断る */
export const resultInput = (raw: unknown): Pre => {
  if (!isObj(raw)) return { input: {} };
  const unknown = Object.keys(raw).find((k) => k !== "result" && k !== "failed");
  return unknown === undefined ? { input: raw } : { reply: invalidField(unknown) };
};

const isCell = (v: unknown): v is string => typeof v === "string" && charLength(v) <= CELL_MAX;

/** 下書きを頼む体 → DB に渡す形。外れは 422 の答え（行の数の上限は DB の関数が表の行で見る） */
function draftParams(input: Row): unknown[] | HookReply {
  if (!isUuid(input["ledger_id"])) return invalidField("ledger_id");
  const name = cleanTitle(input["file_name"]);
  if (name === null || name === "" || charLength(name) > FILE_NAME_MAX) return invalidField("file_name");
  const { columns, rows } = input;
  if (!Array.isArray(columns) || columns.length === 0 || columns.length > COLUMNS_MAX || !columns.every(isCell))
    return invalidField("columns");
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every((r) => Array.isArray(r) && r.every(isCell)))
    return invalidField("rows");
  return [input["ledger_id"], "import_draft", JSON.stringify({ file_name: name, columns, rows })];
}

const ENQUEUE = "select app.ledger_ai_enqueue($1, $2, $3::jsonb) as v";
const taskReply = (v: Row): HookReply => ({ status: 201, body: { data: v["task"] } });

export function createRequestLedgerImportDraft(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(appPool, "リストの下書きを頼む", ENQUEUE, (a) => draftParams(a.input), taskReply);
}

export function createRequestLedgerAdvice(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "止まっている件の案を頼む",
    ENQUEUE,
    (a) => (isUuid(a.input["ledger_id"]) ? [a.input["ledger_id"], "advice", "{}"] : invalidField("ledger_id")),
    taskReply,
  );
}

export function createGetLedgerImportDraft(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recFn(
    appPool,
    "リストの下書きを読む",
    "select app.ledger_import_draft_get($1) as v",
    (a) => (isUuid(a.id) ? [a.id] : invalidField("id")),
    (v) => ({ status: 200, body: { data: v["draft"] } }),
  );
}

export function createResolveLedgerAdvice(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return recWrite(
    appPool,
    "案を片付ける",
    "select app.ledger_advice_resolve($1, $2) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const action = a.input["action"];
      return action === "deal" || action === "self" ? [a.id, action] : invalidField("action");
    },
    (v) => ({ status: 200, body: { data: { id: v["id"], action: v["action"], ticket: v["ticket"] } } }),
  );
}

/** 入口が揃える前の体。AI の作った文を NFKC などで変えないために、送られたままを読む */
async function rawBody(a: HookArgs): Promise<Row> {
  const raw = (await a.c.req.json().catch(() => ({}))) as unknown;
  return isObj(raw) ? raw : {};
}

export function createSubmitLedgerAiResult(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    const sid = a.ctx.sessionId ?? null;
    if (!sid) return { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    if (!isUuid(a.id)) return invalidField("id");
    const raw = await rawBody(a);
    const hasResult = raw["result"] !== undefined && raw["result"] !== null;
    const hasFailed = raw["failed"] !== undefined && raw["failed"] !== null;
    if (hasResult === hasFailed) return invalidField("result");
    if (hasResult && !isObj(raw["result"])) return invalidField("result");
    const failed = typeof raw["failed"] === "string" ? raw["failed"].trim() : "";
    if (hasFailed && (failed === "" || charLength(failed) > FAILED_MAX)) return invalidField("failed");
    try {
      const v = (
        await appPool.query<{ v: Row | null }>("select app.bridge_ledger_ai_result($1, $2, $3::jsonb, $4) as v", [
          sid,
          a.id,
          hasResult ? JSON.stringify(raw["result"]) : null,
          hasFailed ? failed : null,
        ])
      ).rows[0]?.v;
      // null＝その PC が受け取った動いている台帳の仕事でない（在るかを漏らさない）
      if (!v) return notFound();
      return v["ok"] === true ? { status: 200, body: { data: { state: v["state"] } } } : refusal(v);
    } catch (e) {
      console.error(`[ledger-records] 自分のAI の結果を書けなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}
