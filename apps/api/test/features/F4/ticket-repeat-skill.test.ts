// K-2022「チケットのくり返し」のうち、使うスキル・休みの日・一覧の絞り込み・回の結果 の試験（口と DB・本物の Postgres）。道具は ticket-repeat.harness.ts。
// テストの名前の頭の行 ID（K2022-API-015〜021）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import type { HookArgs } from "../../../src/contract/deps.js";
import { FILTERS } from "../../../src/features/F4/ticket-list/query.js";
import { peopleHooks } from "../../../src/features/F5/delegate/people.js";
import { setupSpecs, type World } from "./test-spec.harness.js";
import {
  ORIGIN_KEYS,
  REPEAT_HOOKS,
  REPEAT_OPS,
  REPEAT_KEYS,
  RUN_KEYS,
  dailyBody,
  fieldsOf,
  jstYmd,
  repeatKit,
} from "./ticket-repeat.harness.js";

const h = setupSpecs(REPEAT_HOOKS);
const k = repeatKit(h);

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）

const RESULT_HEAD = "新着 3 件を台帳に入れた";
const RESULT_FULL = `${RESULT_HEAD}\n重なりは 0 件。出どころは全部 発注ナビ と入れた。`;

/** そのチケットの終わった仕事（bridge_jobs の done と、チケットに結ぶ action_runs）を直に入れる。minutesAgo が大きいほど古い */
async function doneJob(ticketId: string, result: string, minutesAgo = 0): Promise<void> {
  const made = await h.f.admin.query<{ id: string; tenant_id: string; scope_id: string; member: string }>(
    `insert into bridge_jobs (tenant_id, scope_id, member_id, state_id, prompt, kind, result, finished_at, created_at, created_by)
     select t.tenant_id, t.scope_id, t.assignee_member_id, 'done', 'K-2022 の試験', 'ticket', $2,
            now() - make_interval(mins => $3), now() - make_interval(mins => $3), t.assignee_member_id
       from tickets t where t.id = $1
     returning id, tenant_id, scope_id, member_id as member`,
    [ticketId, result, minutesAgo],
  );
  const j = made.rows[0]!;
  await h.f.admin.query(
    `insert into action_runs (tenant_id, scope_id, ticket_id, phase, status_id, bridge_job_id, created_by, updated_by)
     values ($1, $2, $3, 'execute', 'done', $4, $5, $5)`,
    [j.tenant_id, j.scope_id, ticketId, j.id, j.member],
  );
}
/** 休みの日を 1 行入れる（tenantId が null なら全部の会社） */
const restDay = (tenantId: string | null, day: string, name: string) =>
  h.f.admin.query("insert into app.rest_days (tenant_id, day, name) values ($1, $2::date, $3)", [tenantId, day, name]);
/** 日本時間の暦の日の曜日（0＝日〜6＝土） */
const dowOf = (ymd: string): number => new Date(`${ymd}T00:00:00Z`).getUTCDay();

beforeAll(async () => {
  w = await h.world("K2022 スキル 会社 A");
  wb = await h.world("K2022 スキル 会社 B");
  for (const op of REPEAT_OPS) h.limit(op, 100_000);
}, 60_000);

describe("K-2022 チケットのくり返し（使うスキル・休みの日・絞り込み・回の結果）", () => {
  it("K2022-API-015 担当者だがグループの edit を持たない人：GET は 200 で can_edit false。on true・on false・pause・setTicketSkill はどれも 403 で、表の行と証跡は変わらない", async () => {
    const holder = await h.f.person(w.tenantId, w.rootScope, { name: "担当だけの人", ticketAbility: "view" });
    const t = await h.ticket(w, { title: "担当だけの人のチケット" });
    const first = await k.set(w.writer, t.id, dailyBody(0));
    const sid = await k.skillSeed(w, { name: "台帳に入れる" });
    await h.f.admin.query("update tickets set assignee_member_id = $2 where id = $1", [t.id, holder.id]);
    const before = [await k.audits(w, "set", t.id), await k.audits(w, "pause", t.id), await k.skillAudits(w, t.id)];

    const r = await k.get(holder, t.id);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await k.dataOf(r)).can_edit).toBe(false);

    expect((await k.put(holder, t.id, dailyBody(first.version, { time: "07:00" }))).status).toBe(403);
    expect((await k.put(holder, t.id, { on: false, version: first.version })).status).toBe(403);
    expect((await k.pause(holder, t.id, { paused: true, version: first.version })).status).toBe(403);
    expect((await k.skill(holder, t.id, { skill_id: sid })).status).toBe(403);

    expect(await k.rule(t.id)).toMatchObject({
      enabled: true,
      paused: false,
      run_time: "06:00",
      version: first.version,
    });
    expect(await k.skillRows(t.id)).toEqual([]);
    expect([await k.audits(w, "set", t.id), await k.audits(w, "pause", t.id), await k.skillAudits(w, t.id)]).toEqual(
      before,
    );
  });

  it("K2022-API-016 使うスキルを選ぶ → 替える → 外す：どれも 200 で skill は { id, name }／外すと null。表 app.ticket_skills は 1 行 → 1 行 → 0 行・証跡 ticket_skill.set が 3 つ・決まりの version は変わらない。頼みの文の項目に「- 使うスキル: 名前（does）」が 1 行出て、外すと消える", async () => {
    const t = await h.ticket(w, { title: "スキルを選ぶチケット" });
    const rule = await k.set(w.writer, t.id, dailyBody(0));
    const a = await k.skillSeed(w, { name: "発注ナビを読む", does: "新着の一覧を読んで台帳に入れる" });
    const b = await k.skillSeed(w, { name: "請求書を作る", does: "請求書の下書きを作る" });
    const plain = await k.brief(t.id);
    expect(plain).not.toContain("使うスキル");

    const r1 = await k.skill(w.writer, t.id, { skill_id: a });
    expect(r1.status, await r1.clone().text()).toBe(200);
    const d1 = await k.dataOf(r1);
    expect(d1.skill).toEqual({ id: a, name: "発注ナビを読む" });
    expect(d1.version).toBe(rule.version);
    expect(await k.skillRows(t.id)).toEqual([{ distribution_id: a }]);
    const lines1 = (await k.brief(t.id)).split("\n").filter((l) => l.includes("使うスキル"));
    expect(lines1).toEqual(["- 使うスキル: 発注ナビを読む（新着の一覧を読んで台帳に入れる）"]);

    const r2 = await k.skill(w.writer, t.id, { skill_id: b });
    expect(r2.status).toBe(200);
    expect((await k.dataOf(r2)).skill).toEqual({ id: b, name: "請求書を作る" });
    expect(await k.skillRows(t.id)).toEqual([{ distribution_id: b }]);
    const lines2 = (await k.brief(t.id)).split("\n").filter((l) => l.includes("使うスキル"));
    expect(lines2).toEqual(["- 使うスキル: 請求書を作る（請求書の下書きを作る）"]);

    const r3 = await k.skill(w.writer, t.id, { skill_id: null });
    expect(r3.status).toBe(200);
    expect((await k.dataOf(r3)).skill).toBeNull();
    expect(await k.skillRows(t.id)).toEqual([]);
    expect(await k.brief(t.id)).toBe(plain); // 使うスキルが無いチケットの頼みの文は 1 字も変わらない

    expect(await k.skillAudits(w, t.id)).toBe(3);
    expect((await k.rule(t.id))!.version).toBe(rule.version);
    expect((await k.read(w.writer, t.id)).skill).toBeNull();
  });

  it("K2022-API-017 使えないスキル・完了・形の誤り・見えない人：配られていない・切った・消された・スキルでない配るもの は 409 E-RPT-005／完了は 409 E-RPT-006／形の誤りは 422（field skill_id）／見えない人は 404。表 app.ticket_skills と証跡は変わらない", async () => {
    const t = await h.ticket(w, { title: "使えないスキルを選ぶチケット" });
    const ok = await k.skillSeed(w, { name: "今のスキル" });
    await k.skill(w.writer, t.id, { skill_id: ok });
    const audits = await k.skillAudits(w, t.id);

    const notDealt = await k.skillSeed(w, { name: "配られていない", deal: false });
    const off = await k.skillSeed(w, { name: "管理者が切った", enabled: false });
    const removed = await k.skillSeed(w, { name: "消された" });
    await h.f.admin.query("update distributions set deleted_at = now() where id = $1", [removed]);
    const notSkill = await k.skillSeed(w, { name: "スキルでない配るもの", kind: "template" });
    for (const id of [notDealt, off, removed, notSkill]) {
      const r = await k.skill(w.writer, t.id, { skill_id: id });
      expect(r.status, id).toBe(409);
      expect((await h.json(r))["code"]).toBe("E-RPT-005");
    }

    for (const body of [{}, { skill_id: "abc" }, { skill_id: ok, more: 1 }]) {
      const r = await k.skill(w.writer, t.id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(fieldsOf(await h.json(r))).toContain("skill_id");
    }

    expect((await k.skill(wb.writer, t.id, { skill_id: ok })).status).toBe(404);
    expect((await k.skill(w.writer, randomUUID(), { skill_id: ok })).status).toBe(404);

    const done = await h.ticket(w, { title: "完了したチケット" });
    await h.finish(done.id);
    const closed = await k.skill(w.writer, done.id, { skill_id: ok });
    expect(closed.status).toBe(409);
    expect((await h.json(closed))["code"]).toBe("E-RPT-006");
    expect(await k.skillRows(done.id)).toEqual([]);

    expect(await k.skillRows(t.id)).toEqual([{ distribution_id: ok }]);
    expect(await k.skillAudits(w, t.id)).toBe(audits);
  });

  it("K2022-API-018 休みの日の表：今の会社の行（明日）と全部の会社の行（あさって）だけが rest_days に早い順で出て、別の会社の行（3 日後）は出ない。毎日・休みの日は飛ばす の next_run_at は、その 2 日と土日を飛ばした最初の日", async () => {
    const co = await h.world("K2022 休みの日の会社");
    const [d1, d2, d3] = [jstYmd(1), jstYmd(2), jstYmd(3)];
    try {
      await restDay(co.tenantId, d1, "会社の休み");
      await restDay(null, d2, "全部の会社の休み");
      await restDay(wb.tenantId, d3, "別の会社の休み");
      const t = await h.ticket(co, { title: "休みの日を飛ばす" });
      const d = await k.set(co.writer, t.id, dailyBody(0, { time: "00:00", from_on: d1, holiday: "skip" }));
      expect(d.rest_days).toEqual([d1, d2]);
      // 明日から先で、休みの日（2 日）でも土日でもない最初の日
      let want = "";
      for (let i = 1; i <= 10 && want === ""; i += 1) {
        const ymd = jstYmd(i);
        if (ymd !== d1 && ymd !== d2 && dowOf(ymd) !== 0 && dowOf(ymd) !== 6) want = ymd;
      }
      expect(d.next_kind).toBe("at");
      expect(new Date(d.next_run_at!).toISOString()).toBe(new Date(`${want}T00:00:00+09:00`).toISOString());
      expect((await k.read(wb.writer, (await h.ticket(wb, { title: "別の会社" })).id)).rest_days).toEqual([d2, d3]);
    } finally {
      await h.f.admin.query(
        "delete from app.rest_days where name in ('会社の休み', '全部の会社の休み', '別の会社の休み')",
      );
    }
  });

  it("K2022-API-019 一覧の絞り込み：app.ticket_repeat_on は くり返す・止めている が真、切った・決めた事が無い・別の会社のチケット が偽。FILTERS に name repeat が 1 つ在り、sql(true) は app.ticket_repeat_on(t.id)・sql(false) はその not coalesce", async () => {
    const on = await h.ticket(w, { title: "くり返す" });
    await k.set(w.writer, on.id, dailyBody(0));
    const held = await h.ticket(w, { title: "止めている" });
    const hv = await k.set(w.writer, held.id, dailyBody(0));
    expect((await k.pause(w.writer, held.id, { paused: true, version: hv.version })).status).toBe(200);
    const off = await h.ticket(w, { title: "切った" });
    const ov = await k.set(w.writer, off.id, dailyBody(0));
    await k.set(w.writer, off.id, { on: false, version: ov.version });
    const none = await h.ticket(w, { title: "決めた事が無い" });
    const far = await h.ticket(wb, { title: "別の会社" });
    await k.set(wb.writer, far.id, dailyBody(0));

    const asked = await withTenant(
      h.f.pool,
      { tenantId: w.tenantId, userId: w.writer.id, role: "member" },
      async (cl) => {
        const out: boolean[] = [];
        for (const id of [on.id, held.id, off.id, none.id, far.id])
          out.push(
            (await cl.query<{ v: boolean | null }>("select app.ticket_repeat_on($1) as v", [id])).rows[0]!.v === true,
          );
        return out;
      },
    );
    expect(asked).toEqual([true, true, false, false, false]);

    const defs = FILTERS.filter((f) => f.name === "repeat");
    expect(defs.length).toBe(1);
    const add = (): string => "$1";
    expect(defs[0]!.sql(true, add)).toBe("app.ticket_repeat_on(t.id)");
    expect(defs[0]!.sql(false, add)).toBe("not coalesce(app.ticket_repeat_on(t.id), false)");
    expect(defs[0]!.parse("yes").ok).toBe(false);
  });

  it("K2022-API-020 回の結果：回のチケットの仕事が終わって結果が入ると、元の runs[0].result は最初の行（鍵はちょうど 7）、回の origin.result は同じ字・origin.report は結果の全文。空白だけの結果の仕事は数えない（null）", async () => {
    const co = await h.world("K2022 回の結果の会社");
    await k.pc(co.writer);
    const t = await h.ticket(co, { title: "発注ナビの新着を台帳に入れる" });
    await k.midnight(co.writer, t.id);
    await k.due(t.id);
    expect(await k.fire(co.writer)).toMatchObject({ ok: true, started: 1 });
    const run = (await k.runTickets(t.id))[0]!;

    await doneJob(run.id, "  \n \n", 0); // 空白だけの結果（一番新しい）は数えない
    const blank = await k.read(co.writer, t.id);
    expect(blank.runs[0]!.result).toBeNull();
    const blankRun = await k.read(co.writer, run.id);
    expect(blankRun.origin).toMatchObject({ result: null, report: null });

    await doneJob(run.id, "古い結果", 30);
    await doneJob(run.id, `\n${RESULT_FULL}`, 10);
    const d = await k.read(co.writer, t.id);
    expect(d.runs.length).toBe(1);
    expect(Object.keys(d.runs[0]!).sort()).toEqual(RUN_KEYS);
    expect(d.runs[0]!.result).toBe(RESULT_HEAD);

    const o = (await k.read(co.writer, run.id)).origin!;
    expect(Object.keys(o).sort()).toEqual(ORIGIN_KEYS);
    expect(o).toMatchObject({ ticket_id: t.id, title: "発注ナビの新着を台帳に入れる", result: RESULT_HEAD });
    expect(o.report!.trim()).toBe(RESULT_FULL);
  });

  it("K2022-API-021 詳細の答え（getTicket）に載るくり返し：見える人には getTicketRepeat と同じ形（鍵はちょうど 25・同じ値）。見えないチケットの分は null。回は作らない（時刻を過ぎていても表に行は増えない）", async () => {
    const co = await h.world("K2022 詳細に載せる会社");
    const t = await h.ticket(co, { title: "発注ナビの新着を台帳に入れる" });
    await k.set(co.writer, t.id, dailyBody(0));
    // 詳細の土台（前からの答え）は差し替え、足す所（can.delegate と repeat）だけを見る
    const hook = peopleHooks(h.f.pool, {
      getTicket: { before: async () => ({ status: 200, body: { data: { can: { complete: false } } } }) },
    })["getTicket"]!;
    const detail = async (userId: string, id: string): Promise<Record<string, unknown>> => {
      const ctx = { tenantId: co.tenantId, userId, role: "member" };
      const r = await hook.before!({ ctx, id, input: {} } as unknown as HookArgs);
      if (!r) throw new Error("getTicket の答えが無い");
      expect(r.status).toBe(200);
      return (r.body as { data: Record<string, unknown> }).data;
    };

    const same = await k.read(co.writer, t.id);
    const seen = await detail(co.writer.id, t.id);
    const carried = seen["repeat"] as Record<string, unknown>;
    expect(Object.keys(carried).sort()).toEqual(REPEAT_KEYS);
    expect({ ...carried, now_time: null }).toEqual({ ...same, now_time: null });
    expect(seen["can"]).toEqual({ complete: false, delegate: expect.any(Boolean) });

    expect((await detail(co.stranger.id, t.id))["repeat"]).toBeNull();

    await k.due(t.id);
    await detail(co.writer.id, t.id);
    expect((await k.runs(t.id)).length).toBe(0);
  });
});
