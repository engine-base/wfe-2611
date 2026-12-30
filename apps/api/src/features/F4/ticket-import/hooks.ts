// チケットを CSV で取り込む 3 つの口（K-2067・D-219・関門 C2・行為 A99）。
//   createTicketImport ：下見。体の行を 1 つの取引の中で本当に作ってみて、入る行と入らない行（訳つき）を調べ、作った物は全部戻す（番号も進まない・知らせも残らない）。
//                        残すのは表 ticket_imports の 1 行（確かめ中）だけ。前の自分の確かめ中は「やめた」にして、
//                        行・結果・ファイルの名前まで空にする（題名や担当者の名前を残さない）
//   getTicketImport    ：その下見か結果を読む（取り込んだ本人だけ）
//   commitTicketImport ：確定。同じ行をもう一度、今の権限と今のマスタで確かめながら 1 つの取引で作る。途中で落ちたら 1 件も残らない。
//                        もう確定した取り込みを呼び直すと、作らずに前の結果をそのまま返す（重ね押し・答えが届かなかった時）
//   知らせは担当者ごとに 1 行にまとめる（app.ticket_import_finish）。ログに題名・本文・名前・ファイルの名前を出さない（場所と種類だけ）
import type pg from "pg";
import { withRequest, withTenant } from "@kaname/db/context";
import type { Hook, HookArgs, HookReply } from "../../../contract/deps.js";
import { fromCatalog, invalid, kindOf } from "../../F8/handovers/errors.js";
import { createTicketHooks } from "../create-ticket/hooks.js";
import { todayJst } from "../create-ticket/input.js";
import { parseImport, type ImportInput, type ImportOptions, type ImportRow } from "./input.js";
import { canWrite, NotWritable, runRows, type RowResult } from "./run.js";

const FAILED = "E-PAGE-003";
/** もうやめた取り込み（新しいファイルを入れ直した後の、前の小窓） */
const CANCELLED = "E-IMP-001";

interface Saved {
  id: string;
  scope_id: string;
  file_name: string | null;
  state: "checking" | "committed" | "cancelled";
  rows: number;
  lines: ImportRow[];
  options: ImportOptions;
  results: RowResult[];
  errors: RowResult[];
}

const forbidden = (): HookReply => ({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
const missing = (): HookReply => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
const isReply = (v: object): v is HookReply => "status" in v && "body" in v;

type Head = Pick<Saved, "id" | "scope_id" | "file_name" | "state">;
/** 口の答え（下見・読む・確定で同じ形） */
function answer(s: Head, all: readonly RowResult[], status = 200): HookReply {
  const rows = [...all].sort((a, b) => a.line - b.line);
  const ok = rows.filter((r) => r.ok).length;
  const data = {
    id: s.id,
    scope_id: s.scope_id,
    file_name: s.file_name ?? "",
    state: s.state,
    total: rows.length,
    ok_count: ok,
    error_count: rows.length - ok,
    rows,
  };
  return { status, body: { data } };
}
const good = (rs: readonly RowResult[]): string => JSON.stringify(rs.filter((r) => r.ok));
const bad = (rs: readonly RowResult[]): string => JSON.stringify(rs.filter((r) => !r.ok));

/** 決めた値（空の時に入れる種別・担当者）が、今も選べる物か */
async function badDefault(cl: pg.PoolClient, o: ImportOptions): Promise<HookReply | null> {
  const { kind_id: kind, assignee_member_id: person } = o.defaults;
  const r = (
    await cl.query<{ kind: boolean; person: boolean }>(
      `select $1::uuid is null or exists (select 1 from ticket_kinds k
                where k.id = $1::uuid and k.tenant_id = app.tenant_id() and k.deleted_at is null) as kind,
              $2::uuid is null or exists (select 1 from app.ticket_import_people() p where p.id = $2::uuid) as person`,
      [kind, person],
    )
  ).rows[0]!;
  if (!r.kind) return invalid("defaults.kind_id", "種別を選び直してください");
  if (!r.person) return invalid("defaults.assignee_member_id", "担当者を選び直してください");
  return null;
}

/** 作ってみて全部戻す。savepoint の中なので、番号・知らせ・記録も残らない */
async function dryRun(cl: pg.PoolClient, create: Hook, a: HookArgs, p: ImportInput): Promise<RowResult[]> {
  await cl.query("savepoint import_check");
  const results = await runRows(cl, create, a, p);
  await cl.query("rollback to savepoint import_check");
  await cl.query("release savepoint import_check");
  return results.map((r) => ({ ...r, id: null, number: null }));
}

async function check(cl: pg.PoolClient, create: Hook, a: HookArgs, p: ImportInput): Promise<HookReply> {
  if (!(await canWrite(cl, p.scopeId))) return forbidden();
  const max = (await cl.query<{ n: number }>("select app.ticket_import_max() as n")).rows[0]!.n;
  if (p.rows.length > max)
    return invalid(
      "rows",
      `一度に取り込めるのは ${max} 件までです（このファイルは ${p.rows.length} 件）。ファイルを分けてください`,
    );
  const wrong = await badDefault(cl, p.options);
  if (wrong) return wrong;
  const results = await dryRun(cl, create, a, p);
  await cl.query(
    `update ticket_imports set state = 'cancelled', lines = '[]'::jsonb, results = '[]'::jsonb, errors = '[]'::jsonb,
            mapping = '{}'::jsonb, options = '{}'::jsonb, file_name = null, updated_by = app.user_id()
      where tenant_id = app.tenant_id() and uploaded_by = app.user_id() and state = 'checking'`,
  );
  await cl.query("select app.ticket_imports_sweep()"); // 会社の、日数を過ぎて放ったままの下見も空にする
  const saved = (
    await cl.query<Head>(
      `insert into ticket_imports (tenant_id, uploaded_by, scope_id, source, mapping, rows, errors, file_name, lines, options, results, created_by, updated_by)
       values (app.tenant_id(), app.user_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, app.user_id(), app.user_id())
       returning id, scope_id, file_name, state`,
      [
        p.scopeId,
        p.options.source,
        JSON.stringify(p.mapping),
        p.rows.length,
        bad(results),
        p.fileName,
        JSON.stringify(p.rows),
        JSON.stringify(p.options),
        good(results),
      ],
    )
  ).rows[0]!;
  return answer(saved, results, 201);
}

async function commit(cl: pg.PoolClient, create: Hook, a: HookArgs): Promise<HookReply> {
  // 行を押さえる：同時の 2 本目は 1 本目の確定を待ち、committed を見て前の結果を返す
  const s = (
    await cl.query<Saved>(
      `select id, scope_id, file_name, state, rows, lines, options, results, errors from ticket_imports
        where id = $1 and tenant_id = app.tenant_id() and uploaded_by = app.user_id() and deleted_at is null for update`,
      [a.id],
    )
  ).rows[0];
  if (!s) return missing();
  if (s.state === "committed") return answer(s, [...s.results, ...s.errors]);
  if (s.state === "cancelled") return fromCatalog(CANCELLED, 409);
  if (!(await canWrite(cl, s.scope_id))) return forbidden();
  const results = await runRows(cl, create, a, { scopeId: s.scope_id, options: s.options, rows: s.lines });
  const made = results.filter((r) => r.ok).map((r) => r.id);
  await cl.query("select app.ticket_import_finish($1, $2::uuid[], $3)", [s.id, made, results.length - made.length]);
  await cl.query(
    `update ticket_imports set state = 'committed', committed_at = now(), lines = '[]'::jsonb, results = $2, errors = $3, updated_by = app.user_id()
      where id = $1`,
    [s.id, good(results), bad(results)],
  );
  return answer({ ...s, state: "committed" }, results);
}

/** 1 つの取引で流す（中の作る口も同じ取引に入る）。書けないは 403・Kaname の側の失敗は 503 で、どちらも何も残らない */
async function inOne(
  pool: pg.Pool,
  a: HookArgs,
  where: string,
  fn: (cl: pg.PoolClient) => Promise<HookReply>,
): Promise<HookReply> {
  try {
    return await withRequest(pool, a.ctx, () => withTenant(pool, a.ctx, fn));
  } catch (e) {
    if (e instanceof NotWritable) return forbidden();
    console.error(`[ticket-import] ${where}：失敗した（${kindOf(e)}）`);
    return fromCatalog(FAILED, 503);
  }
}

export function ticketImportHooks(pool: pg.Pool): Record<string, Hook> {
  const create = createTicketHooks(pool)["createTicket"]!;
  return {
    createTicketImport: {
      contractAtEntry: true,
      before: async (a: HookArgs): Promise<HookReply> => {
        const sent = (await a.c.req.json()) as { rows?: unknown };
        const p = parseImport(a.input, sent.rows, todayJst());
        if (isReply(p)) return p;
        return inOne(pool, a, "確かめる", (cl) => check(cl, create, a, p));
      },
    },
    getTicketImport: {
      before: async (a: HookArgs): Promise<HookReply> =>
        inOne(pool, a, "読む", async (cl) => {
          const s = (
            await cl.query<Saved>(
              `select id, scope_id, file_name, state, rows, lines, options, results, errors from ticket_imports
                where id = $1 and tenant_id = app.tenant_id() and uploaded_by = app.user_id() and deleted_at is null`,
              [a.id],
            )
          ).rows[0];
          return s ? answer(s, [...s.results, ...s.errors]) : missing();
        }),
    },
    commitTicketImport: {
      noBody: true,
      before: async (a: HookArgs): Promise<HookReply> => inOne(pool, a, "確定する", (cl) => commit(cl, create, a)),
    },
  };
}
