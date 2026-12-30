// K-2072：会話を読む関数は、行と「作業中か」を同じ時点で読む（本物の DB）。
//   読んでいる途中で仕事が替わる所を、表の錠で毎回起こす：読む側が錠で待っているのを見てから仕事を替え、錠を外す。固定の待ちは使わない
import type pg from "pg";
import { expect, it, vi } from "vitest";
import { setupTalk } from "./talk.harness.js";

const h = setupTalk([]);
interface View {
  messages: { who: string; text: string }[];
  running_job_id: string | null;
}

/** table で読みを止め、その間に change を済ませてから、止めていた読みの答えを返す */
async function readAcross(
  table: "bridge_jobs" | "bridge_job_events",
  member: string,
  conv: string,
  change: (c: pg.PoolClient) => Promise<unknown>,
): Promise<View> {
  const writer = await h.f.admin.connect();
  const reader = await h.f.admin.connect();
  try {
    const pid = (await reader.query<{ pid: number }>("select pg_backend_pid() as pid")).rows[0]!.pid;
    await writer.query("begin");
    await writer.query(`lock table ${table} in access exclusive mode`);
    const answer = reader.query<{ v: View }>("select app.conversation_view($1, $2) as v", [member, conv]);
    try {
      await vi.waitFor(
        async () => {
          const w = await h.f.admin.query(
            "select 1 from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'",
            [pid],
          );
          expect(w.rowCount, "読む側が途中で待っている").toBe(1);
        },
        { timeout: 10_000, interval: 20 },
      );
      await change(writer);
      await writer.query("commit");
    } catch (e) {
      await writer.query("rollback");
      await answer.catch(() => undefined);
      throw e;
    }
    return (await answer).rows[0]!.v;
  } finally {
    writer.release();
    reader.release();
  }
}

it("K2072-API-001 読んでいる途中で仕事が「待ち」から「動いている」に替わっても、作業中と答える", async () => {
  const w = await h.world("k2072-001");
  const c = await h.conversation(w, w.me, { kind: "draft" });
  await h.message(c, { who: "me", text: "送りたい" });
  const job = await h.job(w, w.me, c, { state: "queued" });
  const v = await readAcross("bridge_job_events", w.me.id, c, (cl) =>
    cl.query("update bridge_jobs set state_id = 'running', started_at = now() where id = $1", [job]),
  );
  expect(v.running_job_id).toBe(job);
});

it("K2072-API-002 読んでいる途中で返事が入って仕事が終わっても、「返事なし・作業中でもない」とは答えない。次に読むと返事が在る", async () => {
  const w = await h.world("k2072-002");
  const c = await h.conversation(w, w.me, { kind: "draft" });
  await h.message(c, { who: "me", text: "送りたい", minAgo: 1 });
  const job = await h.job(w, w.me, c, { state: "running" });
  const v = await readAcross("bridge_jobs", w.me.id, c, async (cl) => {
    await cl.query(
      "insert into messages (tenant_id, conversation_id, body, kind) values ($1, $2, '案を作りました', 'ai')",
      [w.tenantId, c],
    );
    await cl.query("update bridge_jobs set state_id = 'done', finished_at = now() where id = $1", [job]);
  });
  expect(v.messages.map((m) => m.who)).toEqual(["me"]);
  expect(v.running_job_id, "返事がまだ無い答えは、作業中と答える").toBe(job);
  const next = await h.f.admin.query<{ v: View }>("select app.conversation_view($1, $2) as v", [w.me.id, c]);
  expect(next.rows[0]!.v.messages.map((m) => m.who)).toEqual(["me", "ai"]);
  expect(next.rows[0]!.v.running_job_id).toBeNull();
});

it("K2072-API-003 会話を読む関数は、どれも同じ時点を見る形（stable）", async () => {
  const r = await h.f.admin.query<{ name: string; kind: string }>(
    `select p.proname as name, p.provolatile as kind from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.proname in ('agent_state', 'conversation_view', 'conversation_messages') order by 1`,
  );
  expect(r.rows).toEqual([
    { name: "agent_state", kind: "s" },
    { name: "conversation_messages", kind: "s" },
    { name: "conversation_view", kind: "s" },
  ]);
});
