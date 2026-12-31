// K-2072 の測りの土台：1 本の接続が持つメモリの読み方と、測る仕事（毎日の仕事・読む口の全部・書ける表の全部）。
import { expect } from "vitest";
import pg from "pg";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActionGateway, RateLimiter } from "@kaname/actions";
import { createAuth, type AuthOptions } from "@kaname/auth";
import { migrateAuth } from "@kaname/auth/migrate";
import type { Config } from "@kaname/config";
import { ENDPOINTS } from "@kaname/contracts";
import { MemoryVault, SecretsGateway } from "@kaname/secrets";
import { ObjectStore } from "@kaname/storage";
import { localDriver } from "@kaname/storage/local";
import { HOOK_MODULES } from "../src/hooks/all.generated.js";
import { buildHooks } from "../src/hooks/registry.js";
import { applyFuzzLimits } from "./fuzz/limits.js";
import { makeHarness, type Harness, type Who } from "./harness.js";
import { jstDay } from "./jst-clock.js";
import { keepAuth, verifiedUser } from "./_pending.js";

export const ADMIN = process.env["DATABASE_URL"]!;
export const say = (what: string, v: unknown) => console.warn(`[k2072-mem] ${what} ${JSON.stringify(v)}`);
export const kb = (n: number) => Math.round(n / 1024);
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const BY_NAME = `select name, count(*)::int as n, sum(total_bytes)::float8 as total
  from pg_backend_memory_contexts group by name order by 3 desc`;
/** /proc/<pid>/status の 1 行（kB）。無ければ -1 */
export const statusKB = (status: string, k: string) =>
  Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(status)?.[1] ?? -1);

/** 読む口（id のほかに埋める物の要らない物の全部） */
export const READS = ENDPOINTS.filter(
  (e) => e.method === "GET" && (e.auth === "member" || e.auth === "ops") && !/:(?!id\b)/.test(e.path),
);
export interface Memory {
  pid: number;
  /** 控えの合計（文脈の全部・kB） */
  totalKB: number;
  /** OS から見た実メモリ（kB）：今と、これまでの最大 */
  anonKB: number;
  peakKB: number;
  /** 文脈の名前ごと（バイト・全部） */
  by: Map<string, number>;
}
export interface MemoryKit {
  h: Harness;
  admin: pg.Pool;
  /** 業務のプールから 1 本借りて使う */
  onPool: <T>(fn: (c: pg.PoolClient) => Promise<T>) => Promise<T>;
  /** その接続が今持つメモリ */
  memory: (c: Pick<pg.ClientBase, "query">) => Promise<Memory>;
  /** 裏の接続の実メモリ（kB・pid ごと）。閉じていれば入れない */
  rss: (pids: readonly number[]) => Promise<number[]>;
  /** 毎日の仕事 1 回 */
  daily: () => Promise<void>;
  /** 読む口の全部を 1 回ずつ。each に 1 つごとの道・答え・時間を渡す */
  readAll: (each?: (path: string, status: number, ms: number) => Promise<void> | void) => Promise<void>;
  /** 読む口を 1 つ（i は通し番号） */
  readOne: (i: number) => Promise<number>;
  /** 書ける表の全部 */
  writeAll: () => Promise<void>;
  /** ログインの仕事を 1 回：i が 10 の倍数なら入り直し、ほかはセッションを解く */
  signIn: (i: number) => Promise<void>;
  /** 答えの数（道と番号ごと） */
  seen: Map<string, number>;
  close: () => Promise<void>;
}

/** pool：業務のプール・auth：認証のつなぎ先と本数と上限（どちらも束ね役を通す時に渡す） */
export interface KitOptions {
  pool?: pg.Pool;
  auth?: Pick<AuthOptions, "poolMax" | "connectionLimit"> & { url: string };
}
export async function memoryKit(o: KitOptions = {}): Promise<MemoryKit> {
  const h = await makeHarness(o.pool ? { pool: o.pool } : {});
  await migrateAuth(ADMIN);
  const admin = new pg.Pool({ connectionString: ADMIN, max: 1 });
  await admin.query("grant pg_read_all_stats to kaname_app"); // 自分の接続の文脈を名前ごとに読むため（終わりに外す）
  const authUrl = ADMIN.replace(/\/\/[^@]*@/, "//kaname_auth:kaname_auth@");
  const login = createAuth({
    authDatabaseUrl: o.auth?.url ?? authUrl,
    appPool: h.pool,
    secret: "k2072-mem-secret-0123456789-abcdefghij",
    baseURL: "http://localhost",
    poolMax: o.auth?.poolMax ?? 2,
    ...(o.auth?.connectionLimit ? { connectionLimit: o.auth.connectionLimit } : {}),
  });
  const authPool = login.pool;
  const actions = new ActionGateway(h.repo, {}, new RateLimiter(600), 1_000, async () => {
    throw new Error("測る試験は外に出ない");
  });
  Object.assign(
    h.hooks,
    buildHooks(
      HOOK_MODULES,
      {
        auth: login.auth,
        appPool: h.pool,
        authPool,
        repo: h.repo,
        actions,
        objects: new ObjectStore(h.repo, localDriver(mkdtempSync(join(tmpdir(), "k2072-mem-"))), {
          signingSecret: "k2072-mem-files",
          externalSigner: { presignGet: async () => null },
        }),
        secrets: new SecretsGateway(h.repo, new MemoryVault(), randomBytes(32)),
        config: {
          opsEmail: "ops@example.com",
          webBaseUrl: "http://127.0.0.1",
          baseUrl: "http://127.0.0.1",
          bridgeReleaseDir: "",
          bridgeReleaseBase: "",
        } as unknown as Config,
      },
      "fuzz",
    ),
  );
  applyFuzzLimits(h, ENDPOINTS);

  const memory = async (c: Pick<pg.ClientBase, "query">): Promise<Memory> => {
    const pid = (await c.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
    const rows = (await c.query<{ name: string; n: number; total: number }>(BY_NAME)).rows;
    const status = (await admin.query<{ s: string }>("select pg_read_file($1, 0, 8192) as s", [`/proc/${pid}/status`]))
      .rows[0]!.s;
    return {
      pid,
      totalKB: kb(rows.reduce((a, r) => a + r.total, 0)),
      anonKB: statusKB(status, "RssAnon"),
      peakKB: statusKB(status, "VmHWM"),
      by: new Map(rows.map((r) => [r.name, r.total])),
    };
  };
  const rss = async (pids: readonly number[]): Promise<number[]> => {
    const r = await admin.query<{ s: string | null }>(
      "select pg_read_file('/proc/' || p || '/status', 0, 8192, true) as s from unnest($1::int[]) p",
      [pids],
    );
    return r.rows.map((x) => statusKB(x.s ?? "", "RssAnon")).filter((n) => n > 0);
  };
  const onPool = async <T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> => {
    const c = await h.pool.connect();
    try {
      return await fn(c);
    } finally {
      c.release();
    }
  };
  const seen = new Map<string, number>();
  const count = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);
  const hit = async (method: string, path: string, body?: unknown, who: Who = "boss"): Promise<Response> => {
    const r = await h.fetch(
      new Request(`http://localhost/api/v1${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${who}`,
          "idempotency-key": randomUUID(),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    count(`${method} ${path.replace(/[0-9a-f-]{36}/g, ":id").replace(/\?.*/, "")} ${r.status}`);
    return r;
  };
  const dataOf = async <T>(r: Response) => ((await r.json()) as { data: T }).data;
  let kindId = "";
  /** 毎日の仕事 1 回：作る・開く・一覧・話す・決める・直す・知る・消す */
  const daily = async (): Promise<void> => {
    kindId ||= (await dataOf<{ id: string }[]>(await hit("GET", "/ticket_kinds")))[0]!.id;
    const made = await hit("POST", "/tickets", {
      scope_id: h.S.scopeRootA,
      kind_id: kindId,
      title: `測る ${randomUUID().slice(0, 8)}`,
      assignee_member_id: h.S.bossA,
      due_on: jstDay(3),
      body: { doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "測る" }] }] } },
    });
    expect(made.status, await made.clone().text()).toBe(201);
    const { id } = await dataOf<{ id: string }>(made);
    await hit("GET", `/tickets/${id}`);
    await hit("GET", "/tickets?limit=50");
    await hit("GET", "/shell");
    await hit("POST", `/tickets/${id}/messages`, { body: "測る字" });
    await hit("POST", `/tickets/${id}/decisions`, { text: "測る決め" });
    await hit("GET", `/tickets/${id}/timeline`);
    await hit("PATCH", `/tickets/${id}`, { title: "測る 2" });
    await hit("GET", "/members?limit=200");
    await hit("GET", "/notifications");
    await hit("GET", "/approvals/queue");
    await hit("DELETE", `/tickets/${id}`);
  };
  const readOne = async (i: number): Promise<number> => {
    const e = READS[i % READS.length]!;
    const id = h.S.rows[e.table]?.visible;
    const r = await h.call(e, e.auth === "ops" ? "ops" : "boss", id ? { id } : {});
    count(`読む口 ${r.status}`);
    return r.status;
  };
  const readAll: MemoryKit["readAll"] = async (each) => {
    for (const [i, e] of READS.entries()) {
      const t0 = performance.now();
      const status = await readOne(i);
      await each?.(e.path, status, performance.now() - t0);
    }
  };
  /** 書ける表の全部に、1 行ずつ足して・直して・戻す（引き金・行の守り・外のキーの確かめが全部動く） */
  const writeAll = async (): Promise<void> => {
    await onPool(async (c) => {
      await c.query("begin");
      await c.query(
        "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', 'member', true)",
        [h.S.tenantA, h.S.bossA],
      );
      for (const [table, seed] of Object.entries(h.S.rows)) {
        if (!seed.insert) continue;
        const row = seed.insert(h.S.tenantA);
        const keys = Object.keys(row).filter((k) => row[k] !== null && row[k] !== undefined);
        const t = c.escapeIdentifier(table);
        const steps: [string, unknown[]][] = [
          [
            `insert into ${t} (${keys.map((k) => c.escapeIdentifier(k)).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
            keys.map((k) => row[k]),
          ],
          [`update ${t} set ${c.escapeIdentifier(keys[0]!)} = ${c.escapeIdentifier(keys[0]!)}`, []],
        ];
        for (const [sql, params] of steps) {
          await c.query("savepoint s");
          const ok = await c.query(sql, params).then(
            () => true,
            () => false, // 直の書き込みを断る表もある。断られた数は記録に残す
          );
          await c.query(ok ? "release savepoint s" : "rollback to savepoint s");
          count(`${sql.slice(0, 6)} ${ok ? "できた" : "断られた"}`);
        }
      }
      await c.query("rollback");
    });
  };
  const account = { email: `k2072-${randomUUID().slice(0, 8)}@example.com`, password: "correct-horse-battery-1" };
  let token: Promise<string> | null = null;
  const signIn = async (i: number): Promise<void> => {
    token ??= (async () => {
      keepAuth(login);
      return (await verifiedUser(authUrl, { ...account, companyName: "K2072 の会社" })).token;
    })();
    const bearer = await token;
    if (i % 10 === 9) {
      // 部品のログインの道（/sign-in/email）は閉じてある（K-301）。契約の口と同じ中の呼び出しで入る。落ちれば投げる
      await login.auth.api.signInEmail({
        headers: new Headers(),
        body: { email: account.email, password: account.password },
      });
      count("ログイン 入る");
      return;
    }
    const r = await login.auth.handler(
      new Request("http://localhost/api/auth/get-session", { headers: { authorization: `Bearer ${bearer}` } }),
    );
    const who = (await r.json()) as { user?: unknown } | null;
    if (!who?.user) throw new Error(`セッションを解けない ${r.status}`);
    count("ログイン 解く");
  };
  return {
    h,
    admin,
    onPool,
    memory,
    rss,
    daily,
    readAll,
    readOne,
    writeAll,
    signIn,
    seen,
    close: async () => {
      await admin.query("revoke pg_read_all_stats from kaname_app");
      await authPool.end();
      await admin.end();
      await h.close();
    },
  };
}
