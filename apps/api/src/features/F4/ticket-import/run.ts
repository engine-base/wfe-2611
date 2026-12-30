// 取り込む行を 1 件ずつチケットにする（K-2067・D-219）。下見と確定が同じこの関数を通る。
//   作るのは今ある口 createTicket の振る舞いそのもの（番号・種別・段階・権限・親子・必須の項目・記録・知らせ）。ここに決まりの写しを作らない。
//   呼ぶ側が開いた 1 つの取引の中で流す。1 行ごとに savepoint を打ち、作る口に断られた行だけを戻して訳を残す。
//   権限が無い（403）と、Kaname の側の失敗（503・知らない答え）は 1 行の訳にせず、例外にして取り込みごと戻す。
//   ログに題名・本文・名前を出さない
import type pg from "pg";
import type { Context } from "hono";
import { textToDoc } from "../../../mcp/ticket-body.js";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { todayJst } from "../create-ticket/input.js";
import type { ImportOptions, ImportRow } from "./input.js";
import {
  familyOf,
  resolveRow,
  type Masters,
  type Named,
  type ParentPick,
  type Priority,
  type RowView,
  type Stage,
} from "./resolve.js";

/** 答えの 1 行。ok が偽なら reason に訳。id と number は確定で作った時だけ */
export interface RowResult extends RowView {
  line: number;
  title: string;
  ok: boolean;
  reason: string | null;
  notes: string[];
  id: string | null;
  number: string | null;
}
/** グループに書けない */
export class NotWritable extends Error {}
/** Kaname の側の失敗（1 行の訳にしない） */
export class ImportDown extends Error {}

const NO_VIEW: RowView = { kind: null, assignee: null, due_on: null, stage: null, priority: null };
const rowsOf = async <T extends pg.QueryResultRow>(cl: pg.PoolClient, sql: string, p: unknown[] = []): Promise<T[]> =>
  (await cl.query<T>(sql, p)).rows;

/** 名前を id に引く会社のマスタ（行の守りの中で読む） */
export async function readMasters(cl: pg.PoolClient): Promise<Masters> {
  const kinds = await rowsOf<Named>(
    cl,
    "select id, name from ticket_kinds where tenant_id = app.tenant_id() and deleted_at is null",
  );
  const people = await rowsOf<Named>(cl, "select id, name from app.ticket_import_people()");
  const stages = await rowsOf<Stage>(
    cl,
    "select id, name, key, (is_fixed or coalesce(key, '') in ('done', 'hold')) as closed from ticket_stages where tenant_id = app.tenant_id() and deleted_at is null",
  );
  const priorities = await rowsOf<Priority>(
    cl,
    "select key, name, reason_required from ticket_priorities where tenant_id = app.tenant_id() and deleted_at is null",
  );
  const milestones = await rowsOf<Named>(
    cl,
    "select id, name from ticket_milestones where tenant_id = app.tenant_id() and deleted_at is null",
  );
  return { kinds, people, stages, priorities, milestones };
}

/** 今のグループに書けるか（消したグループ・別の会社のグループは書けない） */
export async function canWrite(cl: pg.PoolClient, scopeId: string): Promise<boolean> {
  const rows = await rowsOf<{ ok: boolean }>(
    cl,
    `select has_permission(app.user_id(), 'tickets', s.id, 'edit') as ok
       from scopes s where s.id = $1 and s.tenant_id = app.tenant_id() and s.deleted_at is null`,
    [scopeId],
  );
  return rows[0]?.ok === true;
}

/** ファイルの外の親：今ある見えるチケットを番号で引く */
async function existingParent(cl: pg.PoolClient, number: string): Promise<ParentPick> {
  const text = number.normalize("NFKC").trim();
  const rows = await rowsOf<{ id: string }>(
    cl,
    `select t.id from tickets t
      where t.tenant_id = app.tenant_id() and t.number = upper($1) and t.deleted_at is null and app.ticket_visible(t.id)`,
    [text],
  );
  return rows[0] ? { id: rows[0].id } : { why: `親「${text}」が見つかりません` };
}

/** 必須の追加項目がある種別（E-FLD-004）：正本の文は「値を入れてください」だが、CSV には入れる所が無いので、直し方を替える */
const REQUIRED_FIELD = "E-FLD-004";
const REQUIRED_FIELD_TEXT =
  "この種別には、必ず入れる追加項目があります。CSV では入れられないので、1 件ずつ作るか、ほかの種別にしてください";

/** 作る口の断り → 訳（正本の文か、欄の文） */
function reasonOf(reply: HookReply): string {
  const body = (reply.body ?? {}) as { code?: unknown; message?: unknown; details?: { message?: unknown }[] };
  if (body.code === REQUIRED_FIELD) return REQUIRED_FIELD_TEXT;
  const text = body.message ?? body.details?.[0]?.message;
  if (typeof text !== "string" || text === "") throw new ImportDown(`答え ${reply.status}`);
  return text;
}

/** 作る口に、この 1 行を渡す。作る口は画面が送ったままの題名を体から読み直すので、この 1 行の体を見せる */
async function createOne(create: Hook, a: HookArgs, input: Record<string, unknown>): Promise<HookReply> {
  const c = { req: { json: async () => input } } as unknown as Context;
  const reply = await create.before!({ ...a, id: null, input, c });
  if (!reply) throw new ImportDown("答えが無い");
  if (reply.status === 403) throw new NotWritable();
  if (reply.status >= 500) throw new ImportDown(`答え ${reply.status}`);
  return reply;
}

async function tryRow(
  cl: pg.PoolClient,
  create: Hook,
  a: HookArgs,
  input: Record<string, unknown>,
): Promise<{ id: string; number: string } | { reason: string }> {
  await cl.query("savepoint import_row");
  const reply = await createOne(create, a, input);
  if (reply.status === 201) {
    await cl.query("release savepoint import_row");
    const made = (reply.body as { data: { id: unknown; number: unknown } }).data;
    return { id: String(made.id), number: String(made.number) };
  }
  await cl.query("rollback to savepoint import_row");
  await cl.query("release savepoint import_row");
  return { reason: reasonOf(reply) };
}

/** 全部の行を親から順に作る。答えはファイルの行の順 */
export async function runRows(
  cl: pg.PoolClient,
  create: Hook,
  a: HookArgs,
  o: { scopeId: string; options: ImportOptions; rows: readonly ImportRow[] },
): Promise<RowResult[]> {
  const masters = await readMasters(cl);
  const today = todayJst();
  const family = familyOf(o.rows);
  const done = new Map<number, RowResult>();
  const parentOf = async (i: number): Promise<ParentPick> => {
    const row = o.rows[i]!;
    if (row.parent_key.trim() === "") return null;
    if (family.loop.has(i)) return { why: "親をたどると自分に戻ります" };
    const at = family.parentAt[i];
    if (at === null || at === undefined) return existingParent(cl, row.parent_key);
    const id = done.get(at)?.id;
    return id ? { id } : { why: `親の行（${o.rows[at]!.line} 行目）が入りません` };
  };
  for (const i of family.order) {
    const row = o.rows[i]!;
    const base = { line: row.line, title: row.title.trim(), notes: [] as string[], id: null, number: null };
    const twice = family.twice.get(i);
    const r = twice ? { reason: twice } : resolveRow(row, masters, o.options, o.scopeId, await parentOf(i), today);
    if ("reason" in r) {
      done.set(i, { ...base, ...NO_VIEW, ok: false, reason: r.reason });
      continue;
    }
    const input = { ...r.input, title: row.title, ...(row.body.trim() ? { body: { doc: textToDoc(row.body) } } : {}) };
    const made = await tryRow(cl, create, a, input);
    done.set(
      i,
      "reason" in made
        ? { ...base, ...r.view, notes: r.notes, ok: false, reason: made.reason }
        : { ...base, ...r.view, notes: r.notes, ok: true, reason: null, ...made },
    );
  }
  return o.rows.map((_, i) => done.get(i)!);
}
