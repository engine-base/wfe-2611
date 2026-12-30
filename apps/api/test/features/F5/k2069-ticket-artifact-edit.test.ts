// K-2069 作業中に戻した後の「自分で直す」（口 editTicketArtifact・D-220.5）の試験（口・本物の DB）。
//   行 ID（K2069-API-013〜018）は 11_tickets/K-2069.md の表の行と 1 対 1。土台は K-63 の approve-complete.harness.ts と K-732 の approval-more.kit.ts
// 口：POST /api/v1/tickets/:id/artifacts/edit ← { text, version } → 201 { data: { ticket_id, version, edited_at } }
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ARTIFACT,
  auth,
  boss,
  delegated,
  f,
  json,
  manager,
  messagesOf,
  num,
  one,
  outsider,
  req,
  setupApproveComplete,
  snapshot,
  stageKeyOf,
  stageOf,
  ticket,
  writer,
  type Ticket,
} from "./approve-complete.harness.js";
import { loadHook, returnTo, stopApproval } from "./approval-more.kit.js";

setupApproveComplete();

const NEW_TEXT = "　株式会社サンプル 御中\n11 月分の請求書を、金額を直してお送りします。 ";
type Who = typeof boss;

const edit = async (p: Who, ticketId: string, body: unknown) => {
  await loadHook("ticket-artifact-edit", "editTicketArtifact");
  return req("POST", `/tickets/${ticketId}/artifacts/edit`, { body, headers: auth(p) });
};
const section = (t: string) =>
  one<{ id: string; version: number; text: string }>(
    "select id, version, body->>'text' as text from ticket_sections where ticket_id = $1 and section_key = 'artifacts'",
    [t],
  );
const runNow = (id: string) =>
  one<{ status_id: string; taken_over_at: string | null }>(
    "select status_id, taken_over_at from action_runs where id = $1",
    [id],
  );
const edits = (t: string) =>
  num("select count(*) as n from audit_events where action = 'ticket.artifact_edit' and target_id = $1", [t]);
/** 承認待ちを止めて作業中に戻した形（成果物は版 1 が残っている） */
async function back(): Promise<{ t: Ticket; approvalId: string; makeRunId: string; makeJobId: string }> {
  const t = await ticket();
  const d = await delegated(t);
  expect((await stopApproval(boss, d.approvalId)).status).toBe(201);
  expect(await stageKeyOf(t.id)).toBe("doing");
  return { t, approvalId: d.approvalId, makeRunId: d.makeRunId, makeJobId: d.makeJobId };
}

describe("K-2069 作業中に戻した後の「自分で直す」", () => {
  it("K2069-API-013 止めて作業中に戻した後・差し戻して自分で直すを選んだ後：201。新しい版（書いたとおりの字・人が直した印）ができ、AI の実行に引き取った時刻が付き、段は作業中のまま。やり取りと証跡に 1 つずつ（字は入れない）", async () => {
    const a = await back();
    const r = await edit(boss, a.t.id, { text: NEW_TEXT, version: 1 });
    expect(r.status, await r.clone().text()).toBe(201);
    const v = (await json(r)).data as Record<string, unknown>;
    expect(Object.keys(v).sort()).toEqual(["edited_at", "ticket_id", "version"]);
    expect(v).toMatchObject({ ticket_id: a.t.id, version: 2 });
    const s = await section(a.t.id);
    expect(s).toMatchObject({ version: 2, text: NEW_TEXT });
    expect(
      await one(
        "select version, body->>'text' as text, edited_by, edited_by_clone from ticket_section_versions where section_id = $1 order by version desc limit 1",
        [s.id],
      ),
    ).toEqual({ version: 2, text: NEW_TEXT, edited_by: boss.id, edited_by_clone: false });
    expect(await runNow(a.makeRunId)).toMatchObject({ status_id: "done", taken_over_at: expect.anything() });
    expect(await stageKeyOf(a.t.id)).toBe("doing");
    const lines = (await messagesOf(a.t.id)).filter((m) => m.body.includes("が成果物を直しました（版 2）"));
    expect(lines).toHaveLength(1);
    expect(await edits(a.t.id)).toBe(1);
    const aud = await one("select payload from audit_events where action = 'ticket.artifact_edit' and target_id = $1", [
      a.t.id,
    ]);
    expect(JSON.stringify(aud)).not.toContain("請求書");

    const t2 = await ticket();
    const d2 = await delegated(t2);
    const ret = await returnTo(boss, d2.approvalId, { note: "金額を直す", next_actor: "self" });
    expect(ret.status, await ret.clone().text()).toBe(201);
    expect((await edit(boss, t2.id, { text: NEW_TEXT, version: 1 })).status).toBe(201);
    expect((await runNow(d2.makeRunId)).taken_over_at).not.toBeNull();
  });

  it("K2069-API-014 作る段の AI が走っている間に直す：PC の仕事と実行がその場で止まり、引き取った形になって新しい版ができる。続けてもう一度直すと版 3 で、引き取りの行は増えない", async () => {
    const a = await back();
    await f.admin.query("update bridge_jobs set state_id = 'running', finished_at = null where id = $1", [a.makeJobId]);
    await f.admin.query("update action_runs set status_id = 'running', finished_at = null where id = $1", [
      a.makeRunId,
    ]);
    expect((await edit(boss, a.t.id, { text: "1 回目", version: 1 })).status).toBe(201);
    expect(await runNow(a.makeRunId)).toMatchObject({ status_id: "stopped", taken_over_at: expect.anything() });
    expect(await one("select state_id from bridge_jobs where id = $1", [a.makeJobId])).toEqual({ state_id: "stopped" });
    expect((await edit(boss, a.t.id, { text: "2 回目", version: 2 })).status).toBe(201);
    expect(await section(a.t.id)).toMatchObject({ version: 3, text: "2 回目" });
    const taken = (await messagesOf(a.t.id)).filter((m) => m.body.includes("が自分で進めることにしました"));
    expect(taken).toHaveLength(1);
  });

  it("K2069-API-015 読んだ版が古い：409・E-APR-020 と今の版。今と同じ字：409・E-APR-021。同じ版で同時に 2 つ来たら 1 つだけ通る。断った回は版も引き取りも変わらない", async () => {
    const a = await back();
    const before = await snapshot(a.t);
    const same = await edit(boss, a.t.id, { text: ARTIFACT, version: 1 });
    expect([same.status, (await json(same))["code"]]).toEqual([409, "E-APR-021"]);
    const stale = await edit(boss, a.t.id, { text: "古い版から", version: 7 });
    expect(stale.status).toBe(409);
    expect(await json(stale)).toMatchObject({ code: "E-APR-020", current_version: 1 });
    expect(await snapshot(a.t)).toEqual(before);
    expect((await runNow(a.makeRunId)).taken_over_at).toBeNull();
    const two = await Promise.all(["甲", "乙"].map((text) => edit(boss, a.t.id, { text, version: 1 })));
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await section(a.t.id)).version).toBe(2);
  });

  it("K2069-API-016 担当者でない人（書ける人・マネージャー）は 403。ほかの会社の人・無い id・成果物の無いチケット・消したチケットは 404。どれも何も変わらない", async () => {
    const a = await back();
    const body = { text: NEW_TEXT, version: 1 };
    const before = await snapshot(a.t);
    for (const p of [writer, manager]) expect((await edit(p, a.t.id, body)).status).toBe(403);
    expect((await edit(outsider, a.t.id, body)).status).toBe(404);
    expect((await edit(boss, randomUUID(), body)).status).toBe(404);
    expect((await edit(boss, (await ticket()).id, body)).status).toBe(404);
    expect(await snapshot(a.t)).toEqual(before);
    await f.admin.query("update tickets set deleted_at = now() where id = $1", [a.t.id]);
    expect((await edit(boss, a.t.id, body)).status).toBe(404);
    expect(await section(a.t.id)).toMatchObject({ version: 1, text: ARTIFACT });
  });

  it("K2069-API-017 承認待ち・完了・承認の後の実行が走っている間は 409・E-STP-002 で、版は増えない", async () => {
    const body = { text: NEW_TEXT, version: 1 };
    const waiting = await ticket();
    await delegated(waiting);
    const done = await back();
    await f.admin.query("update tickets set stage_id = $2 where id = $1", [
      done.t.id,
      await stageOf(done.t.tenant, "done"),
    ]);
    const running = await back();
    await f.admin.query("update action_runs set phase = 'execute', status_id = 'running' where id = $1", [
      running.makeRunId,
    ]);
    for (const id of [waiting.id, done.t.id, running.t.id]) {
      const r = await edit(boss, id, body);
      expect([r.status, (await json(r))["code"]]).toEqual([409, "E-STP-002"]);
      expect((await section(id)).version).toBe(1);
    }
  });

  it("K2069-API-018 入口：ログインなしは 401。字が無い・空白だけ（全角も）・文字でない・版が無い・1 未満・知らない欄は 422。関数が使えないと 503・E-PAGE-003 で、どれも何も変わらない", async () => {
    const a = await back();
    const before = await snapshot(a.t);
    const path = `/tickets/${a.t.id}/artifacts/edit`;
    expect((await req("POST", path, { body: { text: NEW_TEXT, version: 1 } })).status).toBe(401);
    const bad: unknown[] = [
      {},
      { version: 1 },
      { text: " 　\n", version: 1 },
      { text: 1, version: 1 },
      { text: NEW_TEXT },
      { text: NEW_TEXT, version: 0 },
      { text: NEW_TEXT, version: 1, member_id: boss.id },
    ];
    for (const b of bad) expect((await edit(boss, a.t.id, b)).status, JSON.stringify(b)).toBe(422);
    const fn = "function app.ticket_artifact_self_edit(uuid, text, integer)";
    await f.admin.query(`revoke execute on ${fn} from kaname_app`);
    try {
      const r = await edit(boss, a.t.id, { text: NEW_TEXT, version: 1 });
      expect([r.status, (await json(r))["code"]]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await f.admin.query(`grant execute on ${fn} to kaname_app`);
    }
    expect(await snapshot(a.t)).toEqual(before);
    expect(await section(a.t.id)).toMatchObject({ version: 1, text: ARTIFACT });
  });
});
