// K-2072「起動のたびに流れる表と列の読みが、DB の接続 1 本のメモリを太らせない」。本物の Postgres で見る。
//   行 ID（K2072-DB-001〜002）は 11_tickets/K-2072.md の表と 1 対 1。
import { describe, expect, it } from "vitest";
import pg from "pg";
import { STARTUP_COLUMNS_SQL, TABLES } from "../src/repository.js";

const ADMIN = process.env["DATABASE_URL"]!;
const BEFORE =
  "select table_name, column_name from information_schema.columns where table_schema = 'public' and table_name = any($1::text[])";
type Col = { table_name: string; column_name: string };

/** 新しい接続 1 本で、API の役として文を流す。答えと、その接続が DB の中で持つメモリ（バイト）を返す */
async function onFresh(sql: string): Promise<{ rows: string[]; bytes: number }> {
  const c = new pg.Client({ connectionString: ADMIN });
  await c.connect();
  try {
    await c.query("set role kaname_app");
    const r = await c.query<Col>(sql, [[...TABLES]]);
    await c.query("reset role");
    const m = await c.query<{ bytes: string }>(
      "select sum(total_bytes)::text as bytes from pg_backend_memory_contexts",
    );
    return { rows: r.rows.map((x) => `${x.table_name}.${x.column_name}`).sort(), bytes: Number(m.rows[0]!.bytes) };
  } finally {
    await c.end();
  }
}

describe("K-2072 起動の時の表と列の読み", () => {
  it("K2072-DB-001 前の文と同じ表・同じ列が出る", async () => {
    const [before, after] = [await onFresh(BEFORE), await onFresh(STARTUP_COLUMNS_SQL)];
    expect(after.rows.length).toBeGreaterThan(TABLES.length);
    expect(after.rows).toEqual(before.rows);
  });

  it("K2072-DB-002 接続 1 本が持つメモリが、前の文より小さい", async () => {
    const [before, after] = [await onFresh(BEFORE), await onFresh(STARTUP_COLUMNS_SQL)];
    console.warn(`[k2072] 接続 1 本のメモリ 前=${before.bytes} 後=${after.bytes}`);
    expect(after.bytes).toBeLessThan(before.bytes);
  });
});
