// K-2017 Bridge の約束の版 7（D-201.1）：新しい種類の仕事（ledger_ai・task_letter・task_candidates・task_evening・task_digest）は 7 以上の PC にだけ渡す。
//   本物の DB・本物の PC の印・本物の口（POST /bridge/jobs/take・POST /bridge/heartbeat）。行 ID（K2017-API-044〜047）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   仕事は表 bridge_jobs に直に置く（頼む口の試験は task-notes.test.ts・ledger-records-ai.test.ts）。
import { describe, expect, it } from "vitest";
import { delegateHooks } from "../../../src/hooks/delegate.js";
import { setupMe, type MeWorld, type P } from "../F10/me.harness.js";
import { device, type RW } from "../F11/requests-world.js";
import { taskWorld, type Row } from "./task-day.world.js";

const h = setupMe("task-day.ts");
const { world: base } = taskWorld(h);
/** 仕事を取る口（takeBridgeJob）は「AI に任せる」の口の一覧に在る。PC の印で叩く入口（h.f.req）に差す（知らせの口は土台が差している） */
const world = async (): Promise<MeWorld> => {
  const w = await base();
  h.f.hooks["takeBridgeJob"] = delegateHooks(h.f.pool)["takeBridgeJob"]!;
  for (const op of ["takeBridgeJob", "sendHeartbeat"]) h.f.limits[op] = 10_000;
  return w;
};
const NEW_KINDS = ["ledger_ai", "task_letter", "task_candidates", "task_evening", "task_digest"] as const;
const OLD_KINDS = ["chat", "ticket", "client_request_draft"] as const;

type Pc = Awaited<ReturnType<typeof device>>;
const pcOf = (w: MeWorld, p: P): Promise<Pc> => device(h.f, { tenantId: w.tenantId } as RW, p);
const put = async (w: MeWorld, p: P, kind: string): Promise<string> =>
  (
    await h.one<{ id: string }>(
      "insert into bridge_jobs (tenant_id, member_id, prompt, kind, created_by) values ($1, $2, 'データ', $3, $2) returning id",
      [w.tenantId, p.id, kind],
    )
  ).id;
const stateOf = async (id: string): Promise<string> =>
  (await h.one<{ state_id: string }>("select state_id from bridge_jobs where id = $1", [id])).state_id;
const post = async (path: string, body: unknown, pc: Pc): Promise<Row> => {
  const r = await h.f.req("POST", path, { body, headers: pc.headers });
  expect(r.status, await r.clone().text()).toBe(201);
  return (await h.json(r)).data as unknown as Row;
};
const take = (pc: Pc, protocol: number) => post("/bridge/jobs/take", { protocol, idle: false, wait_sec: 0 }, pc);
const beat = (pc: Pc, protocol: number) => post("/bridge/heartbeat", { health: [], protocol, version: "1.0.5" }, pc);
const jobId = (d: Row): unknown => (d["job"] as Row | null)?.["job_id"] ?? null;
const healthOf = async (pc: Pc): Promise<Row[]> =>
  (await h.one<{ v: Row[] | null }>("select health as v from sessions where id = $1", [pc.sessionId])).v ?? [];

describe("K-2017 Bridge の約束の版 7", () => {
  it("K2017-API-044 新しい種類の仕事 5 つ × 版 6 と 5 の PC：渡さず outdated が true で、仕事は待ったまま。版 7 の PC には渡り、outdated は false", async () => {
    for (const kind of NEW_KINDS) {
      const w = await world();
      const pc = await pcOf(w, w.member);
      const job = await put(w, w.member, kind);
      for (const old of [6, 5]) {
        const d = await take(pc, old);
        expect(jobId(d), `${kind} 版 ${old}`).toBeNull();
        expect(d["outdated"], `${kind} 版 ${old}`).toBe(true);
        expect(await stateOf(job)).toBe("queued");
      }
      const d = await take(pc, 7);
      expect(jobId(d), kind).toBe(job);
      expect(d["outdated"], kind).toBe(false);
      expect(await stateOf(job)).toBe("running");
    }
  });

  it("K2017-API-045 前からの種類の仕事 × 版 5 の PC：先に積まれた新しい種類の仕事を飛ばして、今までどおり渡る。仕事が無い版 5 の PC の outdated は false", async () => {
    for (const kind of OLD_KINDS) {
      const w = await world();
      const pc = await pcOf(w, w.member);
      expect((await take(pc, 5))["outdated"]).toBe(false);
      const fresh = await put(w, w.member, "task_letter");
      const old = await put(w, w.member, kind);
      const d = await take(pc, 5);
      expect(jobId(d), kind).toBe(old);
      expect(d["outdated"], kind).toBe(false);
      expect(await stateOf(fresh)).toBe("queued");
    }
  });

  it("K2017-API-046 版が足りない PC の人への知らせ：渡せない仕事が待つ間だけ、生きている知らせの答えの outdated が true で自己診断に fix update・E-CONN-012 の行が 1 つ。仕事が無くなる・版 7 になると消える。別の人の仕事では出ない", async () => {
    const w = await world();
    const pc = await pcOf(w, w.member);
    expect((await beat(pc, 6))["outdated"]).toBe(false);
    expect(await healthOf(pc)).toEqual([]);
    await put(w, w.admin, "task_digest"); // 別の人の仕事
    expect((await beat(pc, 6))["outdated"]).toBe(false);

    const job = await put(w, w.member, "task_digest");
    expect((await beat(pc, 6))["outdated"]).toBe(true);
    expect(await healthOf(pc)).toEqual([expect.objectContaining({ ok: false, fix: "update", code: "E-CONN-012" })]);
    expect((await beat(pc, 7))["outdated"]).toBe(false);
    expect(await healthOf(pc)).toEqual([]);

    await h.f.admin.query("update bridge_jobs set state_id = 'cancelled', finished_at = now() where id = $1", [job]);
    expect((await beat(pc, 6))["outdated"]).toBe(false);
  });

  it("K2017-API-047 PC が 2 台：版 7 の PC が生きていれば、版 6 の PC に「古い」を出さない。版 6 の PC に、渡せない仕事のための 1 往復の確かめを作らない", async () => {
    const w = await world();
    const old = await pcOf(w, w.member);
    const job = await put(w, w.member, "ledger_ai");
    await beat(old, 6);
    await h.f.admin.query(
      "update sessions set probe_state = 'ok', probe_done_at = now(), verified_at = now() - interval '11 minutes' where id = $1",
      [old.sessionId],
    );
    const d = await take(old, 6);
    expect(d).not.toHaveProperty("probe");
    expect(d["outdated"]).toBe(true);

    const fresh = await pcOf(w, w.member);
    await beat(fresh, 7);
    expect((await beat(old, 6))["outdated"]).toBe(false);
    expect((await take(old, 6))["outdated"]).toBe(false);
    expect(await stateOf(job)).toBe("queued");
  });

  it("K2053-API-040 目標の案の仕事（goal_ai）：版 7 の PC には渡さず outdated を返し、版 8 の PC には渡す（D-209.8）", async () => {
    const w = await world();
    const pc = await pcOf(w, w.member);
    const job = await put(w, w.member, "goal_ai");
    const old = await take(pc, 7);
    expect(jobId(old)).toBeNull();
    expect(old["outdated"]).toBe(true);
    expect(await stateOf(job)).toBe("queued");
    expect(jobId(await take(pc, 8))).toBe(job);
  });
});
