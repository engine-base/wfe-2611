// K-2022「本人の PC が仕事を取りに来た時（takeBridgeJob）に、決めた時刻を過ぎたくり返しの回を作る」の試験（本物の Postgres・本物の PC の口）。
// テストの名前の頭の行 ID（K2022-JOB-014〜017）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。土台は「AI に任せる」の PC の口の試験の delegate-bridge.harness.ts。
//   置き場：apps/api/src/features/F5/delegate/bridge.ts の takeBridgeJob。渡す前の片付けの後・待ちの輪の前に 1 回、片付けだけの取引で app.ticket_repeat_fire() を呼ぶ。
//     古い Bridge・門で返す枝では呼ばない。落ちても取る口は止めない。決まりが 1 つも無い会社では今までどおり。
//   決まりは表 app.ticket_repeat_rules に直に入れる（決める口の試験は apps/api/test/features/F4/ticket-repeat.test.ts）。時計は待たない：next_run_at を 1 分前にして入れる。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { fresh, k, setupDelegateBridge } from "./delegate-bridge.harness.js";
import { data, delegateOk, OLD_PROTOCOL } from "./delegate-kit.js";

setupDelegateBridge();

interface Taken {
  job: (Record<string, unknown> & { job_id: string; ticket_id: string }) | null;
  outdated: boolean;
}

/** 決めた時刻を 1 分過ぎた「毎日 00:00」の決まりを、その人を動かす人にして直に入れる */
async function dueRule(ticketId: string, runner: Person): Promise<void> {
  await k.f.admin.query(
    `insert into app.ticket_repeat_rules (ticket_id, tenant_id, enabled, unit, run_time, from_on, holiday, runner_member_id, next_run_at)
     values ($1, $2, true, 'daily', '00:00', current_date - 30, 'run', $3, now() - interval '1 minute')`,
    [ticketId, runner.tenantId, runner.id],
  );
}
const runsOf = (ticketId: string) =>
  k.q<{ state: string; reason: string | null; run_ticket_id: string | null }>(
    "select state, reason, run_ticket_id from app.ticket_repeat_runs where ticket_id = $1 order by slot_at",
    [ticketId],
  );
const runTicketsIn = (tenantId: string, like: string) =>
  k.n("select count(*) as n from tickets where tenant_id = $1 and title like $2", [tenantId, like]);

describe("K-2022 PC が仕事を取りに来た時に、くり返しの回を作る（takeBridgeJob）", () => {
  it("K2022-JOB-014 過ぎた決まりが 1 つ・待っている仕事は無い：201 で回のチケットが 1 つ出来て run の行は started。同じ問い合わせの答えの job は、その回のチケットの仕事", async () => {
    const { p, pc } = await fresh("回す人 014");
    const t = await k.ticket(p, { purpose: "発注ナビの新着を台帳に入れる" });
    await dueRule(t, p);
    const r = await k.take(pc);
    expect(r.status, await r.clone().text()).toBe(201);
    const got = await data<Taken>(r);
    const runs = await runsOf(t);
    expect(runs).toMatchObject([{ state: "started", reason: null }]);
    const runTicket = runs[0]!.run_ticket_id!;
    expect(runTicket).not.toBeNull();
    expect(got.job, "回のチケットの仕事が渡る").not.toBeNull();
    expect(got.job!.ticket_id).toBe(runTicket);
    const queued = await k.q<{ id: string }>("select bridge_job_id as id from action_runs where ticket_id = $1", [runTicket]);
    expect(queued.map((x) => x.id)).toEqual([got.job!.job_id]);
    expect(await k.stageOf(runTicket)).toBe("running");
    // 元のチケットは変わらない・同じ回は 2 つ出来ない
    expect(await k.stageOf(t)).toBe("todo");
    await k.take(pc);
    expect((await runsOf(t)).length).toBe(1);
  });

  it("K2022-JOB-015 回を作る関数が落ちる間：takeBridgeJob は 201 で、前から待っている仕事を渡す。回のチケットも run の行も出来ない", async () => {
    const { p, pc } = await fresh("回す人 015");
    const waiting = await k.ticket(p);
    const d = await delegateOk(k, p, waiting);
    const t = await k.ticket(p, { purpose: "落ちる回の元" });
    await dueRule(t, p);
    // 会社はこのファイルの試験で分け合う（前の試験の回のチケットが残る）ので、前後の数で比べる
    const before = await runTicketsIn(p.tenantId, "%の回）");
    await k.f.admin.query(
      "create or replace function public.k2022_break_fire() returns trigger language plpgsql as $$ begin raise exception 'K2022-JOB-015 の壊れ'; end $$",
    );
    await k.f.admin.query(
      `create trigger k2022_break_fire before insert on audit_events for each row
         when (new.action = 'ticket_repeat.fire') execute function public.k2022_break_fire()`,
    );
    try {
      const r = await k.take(pc);
      expect(r.status, await r.clone().text()).toBe(201);
      const got = await data<Taken>(r);
      expect(got.job?.job_id).toBe(d.job_id);
      expect((await runsOf(t)).length).toBe(0);
      expect(await runTicketsIn(p.tenantId, "%の回）")).toBe(before);
    } finally {
      await k.f.admin.query("drop trigger if exists k2022_break_fire on audit_events");
      await k.f.admin.query("drop function if exists public.k2022_break_fire()");
    }
  });

  it("K2022-JOB-016 決まりが無い人・古い Bridge：決まりの無い人の問い合わせは job null のまま何も出来ない。古い Bridge（outdated）の問い合わせでは、過ぎた決まりが在っても回は出来ない", async () => {
    const quiet = await fresh("決まりの無い人 016");
    const before = await k.n("select count(*) as n from app.ticket_repeat_runs where tenant_id = $1", [
      quiet.p.tenantId,
    ]);
    const a = await data<Taken>(await k.take(quiet.pc));
    expect(a).toMatchObject({ job: null, outdated: false });
    expect(
      await k.n("select count(*) as n from app.ticket_repeat_runs where tenant_id = $1", [quiet.p.tenantId]),
    ).toBe(before);

    const old = await fresh("古い Bridge の人 016");
    const t = await k.ticket(old.p, { purpose: "古い Bridge では動かない" });
    await dueRule(t, old.p);
    const b = await data<Taken>(await k.take(old.pc, { protocol: OLD_PROTOCOL }));
    expect(b).toMatchObject({ job: null, outdated: true });
    expect((await runsOf(t)).length).toBe(0);
  });

  it("K2022-JOB-017 PC の口から出来た回のチケットの段の変更の行：未着手 → 実行中 の行は人（actor_kind member）で、書いた人は動かす人", async () => {
    const { p, pc } = await fresh("回す人 017");
    const t = await k.ticket(p, { purpose: "段の行を見る" });
    await dueRule(t, p);
    expect((await k.take(pc)).status).toBe(201);
    const runTicket = (await runsOf(t))[0]!.run_ticket_id!;
    const rows = await k.q<{ actor_kind: string; author_member_id: string | null }>(
      "select actor_kind, author_member_id from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at, id",
      [runTicket],
    );
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.at(-1)).toMatchObject({ actor_kind: "member", author_member_id: p.id });
  });
});
