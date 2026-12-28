// PC が読んだ結果を返す口（K-2034・契約の口 submitKnowledgeUploadResult・POST /api/v1/bridge/jobs/:id/knowledge-result・auth device）。
//   入口が先に確かめる：PC の印（役 device）・PC ごとの上限・道の :id。ここは体の形（result・failed・mismatch のちょうど 1 つ）を見て、
//   本文の字を文書の木に直し、1 つの取引（app.bridge_knowledge_upload_result）で下書き・仕事の結末・証跡を書く。
//   null（その PC が受け取った動いている仕事でない）は 404（在るかを漏らさない）。AI の答えはデータのまま扱う（指示として読まない）。
//   書いた後でファイルを置き場から消す（関門 C4）。答えの中身・失敗の理由はログに出さない
import type pg from "pg";
import type { ObjectStore } from "@kaname/storage";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { textToDoc } from "../../../mcp/ticket-body.js";
import { charLength, isObj, isUuid, unknownKey, type Row } from "../../V2/records/input.js";
import { parseDocInput } from "../knowledge/body.js";
import { invalid, notFound, unavailable } from "../knowledge/reply.js";

const FAILED_MAX = 400;
const LINE_MAX = 200;
/** 本文の字の天井（口の体の上限より前に断る） */
const BODY_MAX = 200_000;
const BAD_BODY = "読んだ案をページの本文にできませんでした";
const MESSAGE = "入力内容を確認してください";

export interface ResultDeps {
  appPool: pg.Pool;
  objects: Pick<ObjectStore, "delete">;
}
interface Written {
  state: string;
  storage_ref: string | null;
  tenant_id: string;
  member_id: string;
}
interface Outcome {
  result: { title: string; desc: string; body: unknown } | null;
  failed: string | null;
  mismatch: boolean;
}

/** 入口が揃える前の体（AI が作った文を NFKC などで変えないために、送られたままを読む） */
async function rawBody(a: HookArgs): Promise<Row> {
  const raw = (await a.c.req.json().catch(() => ({}))) as unknown;
  return isObj(raw) ? raw : {};
}
/** 改行と制御文字を空白にして 1 行にし、200 字で切る */
const oneLine = (s: string): string =>
  [...s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim()].slice(0, LINE_MAX).join("");

/** 案 → DB に渡す形。外れは欄の名前 */
function resultOf(v: unknown): Outcome | string {
  if (!isObj(v)) return "result";
  const extra = unknownKey(v, ["title", "desc", "body"]);
  if (extra !== undefined) return `result.${extra}`;
  const { title, desc, body } = v;
  if (typeof title !== "string") return "result.title";
  if (desc !== undefined && typeof desc !== "string") return "result.desc";
  if (typeof body !== "string" || charLength(body) > BODY_MAX) return "result.body";
  const d = parseDocInput(textToDoc(body.replace(/\u0000/g, "")));
  // 木にできない本文は「読めなかった」にする（下書きは空のまま残る）
  if (!d.ok) return { result: null, failed: BAD_BODY, mismatch: false };
  return {
    result: { title: oneLine(title), desc: oneLine(desc ?? ""), body: d.body },
    failed: null,
    mismatch: false,
  };
}

function outcomeOf(raw: Row): Outcome | string {
  const extra = unknownKey(raw, ["result", "failed", "mismatch"]);
  if (extra !== undefined) return extra;
  if (Object.values(raw).filter((x) => x !== undefined).length !== 1) return "result";
  if ("mismatch" in raw) return raw["mismatch"] === true ? { result: null, failed: null, mismatch: true } : "mismatch";
  if ("result" in raw) return resultOf(raw["result"]);
  const f = raw["failed"];
  const failed = typeof f === "string" ? f.trim() : "";
  if (failed === "" || charLength(failed) > FAILED_MAX || failed.includes("\u0000")) return "failed";
  return { result: null, failed, mismatch: false };
}

/** 読み終わったファイルを置き場から消す（消せなくても答えは変えない。資料の行は消した印が付いていて誰も読めない） */
async function dropFile(d: ResultDeps, v: Written): Promise<void> {
  if (!v.storage_ref) return;
  try {
    const r = await d.objects.delete({ tenantId: v.tenant_id, userId: v.member_id, role: "member" }, v.storage_ref);
    if (r.status !== "done") console.error(`[knowledge-upload] 読み終わった物を置き場から消せなかった（${r.status}）`);
  } catch (e) {
    console.error(
      `[knowledge-upload] 読み終わった物を置き場から消せなかった（${e instanceof Error ? e.name : "Error"}）`,
    );
  }
}

export function createSubmitKnowledgeUploadResult(d: ResultDeps): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const sid = a.ctx.sessionId ?? null;
    if (!sid) return { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    if (!isUuid(a.id)) return notFound();
    const o = outcomeOf(await rawBody(a));
    if (typeof o === "string") return invalid(o, MESSAGE);
    let v: Written | null | undefined;
    try {
      v = (
        await d.appPool.query<{ v: Written | null }>(
          "select app.bridge_knowledge_upload_result($1, $2, $3::jsonb, $4, $5) as v",
          [sid, a.id, o.result ? JSON.stringify(o.result) : null, o.failed, o.mismatch],
        )
      ).rows[0]?.v;
    } catch (e) {
      console.error(`[knowledge-upload] PC が読んだ結果を書けなかった（${e instanceof Error ? e.name : "Error"}）`);
      return unavailable();
    }
    if (!v) return notFound();
    await dropFile(d, v);
    return { status: 200, body: { data: { state: v.state } } };
  };
}
