// K-2072「同じ会社の行だけ」の引き金をまとめた形が、前の形と同じ答えを返すことを見る。
//   前の形は migration の字から取り出して別の名前で作り、同じ行を同じ順に入れて、通る・断る・誤りの字・番号を全部比べる（取引の中だけ。最後に戻す）。
//   行 ID（K2072-MEM-007・008）は 11_tickets/K-2072.md の表と 1 対 1。
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { makeHarness, type Harness } from "./harness.js";

const DIR = new URL("../../../packages/db/migrations/", import.meta.url);
const OLD = {
  client_same_tenant: "0074_clients.sql",
  ticket_around_same_tenant: "0072_ticket_around.sql",
  knowledge_same_tenant: "20261125011400_knowledge_shelves.sql",
} as const;
type Name = keyof typeof OLD;
const NAMES = Object.keys(OLD) as Name[];

let h: Harness;
let admin: pg.Pool;
beforeAll(async () => {
  h = await makeHarness();
  admin = new pg.Pool({ connectionString: process.env["DATABASE_URL"]!, max: 1 });
}, 120_000);
afterAll(async () => {
  await admin?.end();
  await h?.close();
});

/** 前の migration の字から、その関数だけを k2072_old_<名前> として取り出す */
function oldSql(name: Name): string {
  const sql = readFileSync(new URL(OLD[name], DIR), "utf8");
  const head = `create or replace function app.${name}() returns trigger`;
  const from = sql.indexOf(head);
  const to = sql.indexOf("end $$;", from);
  if (from < 0 || to < 0) throw new Error(`前の形が見つからない: ${name}`);
  return sql.slice(from, to + 7).replace(`app.${name}()`, `app.k2072_old_${name}()`);
}
const tablesOf = async (c: pg.PoolClient, name: Name): Promise<{ t: string; tg: string }[]> =>
  (
    await c.query<{ t: string; tg: string }>(
      `select tgrelid::regclass::text as t, tgname as tg from pg_trigger
        where tgfoid = ('app.' || $1 || '()')::regprocedure and not tgisinternal order by 1`,
      [name],
    )
  ).rows;

type Row = Record<string, unknown>;
/** 1 つの表の試す行：元の行・uuid の列を 1 つずつ（空・無い id・別の会社の id・自分の会社のほかの行の id）に替えた行 */
async function rowsOf(c: pg.PoolClient, table: string): Promise<{ what: string; row: Row }[]> {
  const seed = h.S.rows[table];
  if (!seed?.insert) throw new Error(`種の作り方が無い: ${table}`);
  const cols = (
    await c.query<{ col: string; ref: string | null }>(
      `select a.attname as col, (select k.confrelid::regclass::text from pg_constraint k
           where k.conrelid = a.attrelid and k.contype = 'f' and k.conkey = array[a.attnum] limit 1) as ref
         from pg_attribute a where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
          and a.atttypid = 'uuid'::regtype and a.attname <> 'id' order by a.attnum`,
      [table],
    )
  ).rows;
  const base = () => seed.insert!(h.S.tenantA) as Row;
  const out = [{ what: "元の行", row: base() }];
  for (const { col, ref } of cols) {
    const ids: [string, unknown][] = [
      ["空", null],
      ["無い id", randomUUID()],
    ];
    if (ref) {
      const pick = async (own: boolean) =>
        (
          await c.query<{ id: string }>(
            ref === "tenants"
              ? `select id from tenants where (id = $1) = $2 order by id limit 2`
              : `select id from ${ref} where (tenant_id = $1) = $2 order by id limit 2`,
            [h.S.tenantA, own],
          )
        ).rows.map((r) => r.id);
      for (const id of await pick(false)) ids.push(["別の会社", id]);
      for (const id of await pick(true)) ids.push(["自分の会社", id]);
    }
    for (const [what, id] of ids) out.push({ what: `${col}＝${what}`, row: { ...base(), [col]: id } });
  }
  return out;
}
/** その行を入れて・直した時の答え（通った／番号と誤りの字）。DB は変えない */
async function answer(c: pg.PoolClient, table: string, row: Row): Promise<string> {
  const keys = Object.keys(row).filter((x) => row[x] !== undefined);
  await c.query("savepoint s");
  try {
    await c.query(
      `insert into ${table} (${keys.map((x) => c.escapeIdentifier(x)).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
      keys.map((x) => row[x]),
    );
    await c.query(`update ${table} set tenant_id = tenant_id where tenant_id = $1`, [h.S.tenantA]);
    return "通った";
  } catch (e) {
    const x = e as { code?: string; message: string };
    return `${x.code} ${x.message.replace(/[0-9a-f-]{36}/g, ":id")}`;
  } finally {
    await c.query("rollback to savepoint s");
  }
}

describe("K-2072 同じ会社の行だけ", () => {
  it.each(NAMES)("K2072-MEM-007 %s：付いた表の全部で、前の形と同じ答え（通る・断る・番号・字）", async (name) => {
    const c = await admin.connect();
    try {
      await c.query("begin");
      await c.query(oldSql(name));
      const tables = await tablesOf(c, name);
      expect(tables.length).toBeGreaterThanOrEqual(4);
      const denied = new Set<string>();
      for (const { t, tg } of tables) {
        const rows = await rowsOf(c, t);
        const now: string[] = [];
        for (const r of rows) now.push(`${r.what}：${await answer(c, t, r.row)}`);
        await c.query("savepoint swap");
        await c.query(`drop trigger ${tg} on ${t}`);
        await c.query(
          `create trigger ${tg} before insert or update on ${t} for each row execute function app.k2072_old_${name}()`,
        );
        const before: string[] = [];
        for (const r of rows) before.push(`${r.what}：${await answer(c, t, r.row)}`);
        await c.query("rollback to savepoint swap");
        expect(now, t).toEqual(before);
        for (const x of now) if (x.includes("22023")) denied.add(x.replace(/^.*?：/, ""));
      }
      console.warn(`[k2072-mem] ${name} で断った字 ${JSON.stringify([...denied])}`);
      expect(denied.size).toBeGreaterThanOrEqual(3); // 引き金の断りに本当に当たっている
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("K2072-MEM-008 まとめた中身の関数は、口の役から直に呼べない（引き金からだけ動く）", async () => {
    const r = await admin.query<{ f: string }>(
      `select p.proname as f from pg_proc p
        where p.proname = any($1) and (has_function_privilege('kaname_app', p.oid, 'execute')
           or not p.prosecdef or p.proconfig <> array['search_path=public, app, pg_temp'])`,
      [NAMES.map((n) => `${n}_check`)],
    );
    expect(r.rows).toEqual([]);
  });
});
