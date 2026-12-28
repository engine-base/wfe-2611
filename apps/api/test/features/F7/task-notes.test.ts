// K-2017 タスク /tasks のために足した口の試験（申し送り・AI の候補・夕方の案・昨日の会話のまとめ・チケットに付ける印・詰まっている／引き継げる／行き先のない）。
//   本物の DB・偽の画面のログイン（土台 F10/me.harness.ts・道具 task-day.world.ts）。行 ID（K2017-API-03x）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   口の形は task-day.test.ts の頭の注。案（task_day_notes）は、PC が返した後の形を DB に直に置いて確かめる（PC が返す口は task-note-report.test.ts）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "../F10/me.harness.js";
import { device, type RW } from "../F11/requests-world.js";
import { ids, jst, taskWorld, type Row } from "./task-day.world.js";

const h = setupMe("task-day.ts");
const { world, ticket, complete, read, commit, dataOf } = taskWorld(h);
const NOTE_KEYS = ["body", "done_at", "requested_at", "state"];
const NONE = { state: "none", requested_at: null, done_at: null, body: null };
const notes = (p: P, date?: string) =>
  h.call(p, "GET", `/me/task-day/notes${date === undefined ? "" : `?date=${encodeURIComponent(date)}`}`);
const ask = (p: P, body: unknown) => h.call(p, "POST", "/me/task-day/notes", { body });
const mark = (p: P, id: string, body: unknown) => h.call(p, "PUT", `/tickets/${id}/task-mark`, { body });
const queue = (p: P, view: string) => h.call(p, "GET", `/me/task-queue?view=${encodeURIComponent(view)}`);
const digestItem = (p: P, id: string, body: unknown) => h.call(p, "PATCH", `/me/talk-digest-items/${id}`, { body });
const data = async (r: Response, status = 200): Promise<Row> => {
  expect(r.status, await r.clone().text()).toBe(status);
  return (await h.json(r)).data as unknown as Row;
};
const refusal = async (r: Response, status: number, code: string): Promise<void> => {
  expect(r.status, await r.clone().text()).toBe(status);
  expect((await h.json(r))["code"]).toBe(code);
};
/** その人の PC（Bridge）をつないだ形にする（最後の知らせが今＝生きている） */
async function pcOn(w: MeWorld, p: P): Promise<string> {
  const d = await device(h.f, { tenantId: w.tenantId } as RW, p);
  await h.f.admin.query("update sessions set alive_at = now(), last_seen_at = now() where id = $1", [d.sessionId]);
  return d.sessionId;
}
/** 出来上がった案を DB に直に置く（PC が返した後の形） */
async function note(w: MeWorld, p: P, kind: string, body: unknown, date = jst(0)): Promise<string> {
  return (
    await h.one<{ id: string }>(
      `insert into app.task_day_notes (tenant_id, member_id, plan_date, kind, state, body, done_at)
       values ($1, $2, $3, $4, 'ready', $5::jsonb, now()) returning id`,
      [w.tenantId, p.id, date, kind, JSON.stringify(body)],
    )
  ).id;
}
const noteRows = (p: P) =>
  h.rows<{ kind: string; state: string; bridge_job_id: string | null }>(
    "select kind, state, bridge_job_id from app.task_day_notes where member_id = $1 order by kind",
    [p.id],
  );
const jobs = (p: P) =>
  h.rows<{ id: string; kind: string; state_id: string; prompt: string }>(
    "select id, kind, state_id, prompt from bridge_jobs where member_id = $1 order by created_at",
    [p.id],
  );
const marks = (id: string) =>
  h.rows<Row>("select next_move, goal_state, goal_id from app.ticket_task_marks where ticket_id = $1", [id]);
/** 目標を 1 つ、DB に直に入れる（題は版の写しの title）。owner を渡すとその人の目標・渡さなければグループの目標 */
async function goal(tenantId: string, scope: string, title: string, owner?: P): Promise<string> {
  const id = (
    await h.one<{ id: string }>(
      "insert into goals (tenant_id, scope_id, owner_kind, owner_member_id) values ($1, $2, $3, $4) returning id",
      [tenantId, scope, owner ? "member" : "scope", owner?.id ?? null],
    )
  ).id;
  await h.f.admin.query(
    "insert into goal_versions (tenant_id, goal_id, version, snapshot) values ($1, $2, 1, $3::jsonb)",
    [tenantId, id, JSON.stringify({ title })],
  );
  return id;
}

describe("K-2017 タスクの画面のために足した口（getMyTaskNotes・requestMyTaskNote・setTicketTaskMark・listMyTaskQueue・updateTalkDigestItem）", () => {
  it("K2017-API-030 今日の分の行に、子のチケット・次の一手が付く：親を選ぶと children に見える子が並びの順で入り（終えた子は done true）、印の次の一手が next_move に出る。印を付けていない行は null と空の並び", async () => {
    const w = await world();
    const parent = await ticket(w, w.member, { title: "親", due: jst(0), est: 30 });
    const single = await ticket(w, w.member, { title: "1 件", due: jst(0) });
    const kid1 = await ticket(w, w.member, { title: "子 1", due: jst(0), est: 10 });
    const kid2 = await ticket(w, w.member, { title: "子 2", due: jst(0), est: 5 });
    await h.f.admin.query("update tickets set parent_ticket_id = $1 where id = any($2::uuid[])", [
      parent,
      [kid1, kid2],
    ]);
    await complete(kid2);
    await data(await mark(w.member, parent, { next_move: "山田様に電話する" }));
    const d = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [parent, single] }));
    const [p0, p1] = d.items as Row[];
    expect(p0!["next_move"]).toBe("山田様に電話する");
    const kids = p0!["children"] as Row[];
    expect(kids.map((k) => k["id"]).sort()).toEqual([kid1, kid2].sort());
    expect(kids.find((k) => k["id"] === kid2)!["done"]).toBe(true);
    expect(Object.keys(kids[0]!).sort()).toEqual(
      [
        "actual_minutes",
        "delegated_to_clone",
        "done",
        "due_on",
        "estimate_minutes",
        "id",
        "number",
        "stage",
        "title",
      ].sort(),
    );
    expect(p1!["next_move"]).toBeNull();
    expect(p1!["children"]).toEqual([]);
    // 子は候補に重ねて出さない（親の下に出る）
    expect(ids(d.candidates)).not.toContain(kid1);
  });

  it("K2017-API-032 案を読む：何も頼んでいない日は 4 つとも state none・body null・PC は asleep・溜まっている会話は 0。鍵はちょうど決めた数。date は今日の 31 日前から 30 日先まで（外は 422）", async () => {
    const w = await world();
    const d = await data(await notes(w.member));
    expect(Object.keys(d).sort()).toEqual(["backlog", "candidates", "date", "digest", "evening", "letter", "pc"]);
    expect(d["date"]).toBe(jst(0));
    expect(d["pc"]).toBe("asleep");
    expect(d["backlog"]).toEqual({ days: 0, conversations: 0 });
    for (const k of ["letter", "candidates", "evening", "digest"]) {
      expect(Object.keys(d[k] as Row).sort(), k).toEqual(NOTE_KEYS);
      expect(d[k], k).toEqual(NONE);
    }
    await pcOn(w, w.member);
    expect((await data(await notes(w.member, jst(0))))["pc"]).toBe("live");
    for (const bad of [jst(-32), jst(31), "2026-02-30", "x", ""]) {
      const r = await notes(w.member, bad);
      expect(r.status, bad).toBe(422);
    }
  });

  it("K2017-API-033 案を頼む：PC がつながっていれば 201 { job_id, kind, state pending }。その人の PC への仕事（kind task_candidates）が 1 行・案の行が pending で仕事を指す・証跡 task_note.requested が 1。指示文は囲みの中に自分の担当のチケットの題を入れ、ほかの人の担当の題・メールアドレスは入れない", async () => {
    const w = await world();
    await ticket(w, w.member, { title: "自分の見積もり", due: jst(0) });
    await ticket(w, w.admin, { title: "ほかの人の請求書", due: jst(0) });
    await pcOn(w, w.member);
    const d = await data(await ask(w.member, { date: jst(0), kind: "candidates" }), 201);
    expect(Object.keys(d).sort()).toEqual(["job_id", "kind", "state"]);
    expect(d["kind"]).toBe("candidates");
    expect(d["state"]).toBe("pending");
    const js = await jobs(w.member);
    expect(js.map((j) => [j.id, j.kind, j.state_id])).toEqual([[d["job_id"], "task_candidates", "queued"]]);
    expect(js[0]!.prompt).toContain(`===データ-${String(d["job_id"])}:ここから===`);
    expect(js[0]!.prompt).toContain("自分の見積もり");
    expect(js[0]!.prompt).not.toContain("ほかの人の請求書");
    expect(js[0]!.prompt).not.toContain("@");
    expect(await noteRows(w.member)).toEqual([{ kind: "candidates", state: "pending", bridge_job_id: d["job_id"] }]);
    expect(await h.audits(w.tenantId, "task_note.requested")).toBe(1);
    const got = (await data(await notes(w.member)))["candidates"] as Row;
    expect(got["state"]).toBe("pending");
    expect(got["body"]).toBeNull();
  });

  it("K2017-API-034 案を頼めない時：PC がつながっていない 409 E-TASK-012／作っている間（10 分以内）の押し直し 409 E-TASK-013／今日でない日 409 E-TASK-011／確定していない日の夕方の案 409 E-TASK-014／形の誤りは 422。10 分より古い pending は押し直せて、前の仕事は cancelled。仕事が止まると案は failed", async () => {
    const w = await world();
    await refusal(await ask(w.member, { date: jst(0), kind: "letter" }), 409, "E-TASK-012");
    expect(await noteRows(w.member)).toEqual([]);
    await pcOn(w, w.member);
    for (const body of [
      {},
      { date: jst(0) },
      { kind: "letter" },
      { date: "12/28", kind: "letter" },
      { date: jst(0), kind: "memo" },
      { date: jst(0), kind: "letter", member_id: w.admin.id },
    ]) {
      const r = await ask(w.member, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    await refusal(await ask(w.member, { date: jst(1), kind: "letter" }), 409, "E-TASK-011");
    await refusal(await ask(w.member, { date: jst(0), kind: "evening" }), 409, "E-TASK-014");
    const first = await data(await ask(w.member, { date: jst(0), kind: "letter" }), 201);
    await refusal(await ask(w.member, { date: jst(0), kind: "letter" }), 409, "E-TASK-013");
    // 別の種類は同時に頼める
    await data(await ask(w.member, { date: jst(0), kind: "digest" }), 201);
    await h.f.admin.query(
      "update app.task_day_notes set requested_at = now() - interval '11 minutes' where member_id = $1 and kind = 'letter'",
      [w.member.id],
    );
    const second = await data(await ask(w.member, { date: jst(0), kind: "letter" }), 201);
    expect(second["job_id"]).not.toBe(first["job_id"]);
    const js = await jobs(w.member);
    expect(js.find((j) => j.id === first["job_id"])!.state_id).toBe("cancelled");
    expect((await noteRows(w.member)).find((n) => n.kind === "letter")).toEqual({
      kind: "letter",
      state: "pending",
      bridge_job_id: second["job_id"],
    });
    await h.f.admin.query("update bridge_jobs set state_id = 'stopped', finished_at = now() where id = $1", [
      second["job_id"],
    ]);
    expect(((await data(await notes(w.member)))["letter"] as Row)["state"]).toBe("failed");
    // 失敗の後は押し直せる
    await data(await ask(w.member, { date: jst(0), kind: "letter" }), 201);
  });

  it("K2017-API-035 出来上がった案が今日の分に効く：AI の候補に在るチケットは ai_pick true で候補の先頭に AI の並びで出る（使えないチケットの id は捨てる）。夕方の案は、残りの行の proposal（tomorrow・handover・drop）に出る。申し送りは body がそのまま返る", async () => {
    const w = await world();
    const start = await ticket(w, w.member, { title: "開始日が来た", start: jst(-1), due: jst(5) });
    const due = await ticket(w, w.member, { title: "今日が期限", due: jst(0) });
    const far = await ticket(w, w.member, { title: "先の物", due: jst(20) });
    const others = await ticket(w, w.admin, { title: "ほかの人の物", due: jst(0) });
    await note(w, w.member, "candidates", {
      ticket_ids: [far, others, start, randomUUID()],
      text: "まだ 2 時間 空いています。",
      suggest_ticket_id: due,
      suggest_label: "見積もりも今日に入れる",
    });
    const d = await dataOf(await read(w.member));
    expect(ids(d.candidates)).toEqual([far, start, due]);
    expect(d.candidates.map((x) => x["ai_pick"])).toEqual([true, true, false]);
    const c = (await data(await notes(w.member)))["candidates"] as Row;
    expect(c["state"]).toBe("ready");
    expect((c["body"] as Row)["ticket_ids"]).toEqual([far, start]);
    expect((c["body"] as Row)["suggest_ticket_id"]).toBe(due);
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [far, start, due] }));
    await note(w, w.member, "evening", {
      lead: "残った 3 件の振り分け案です。",
      text: "2 件は明日へ、1 件は引き継ぐのがよさそうです。",
      moves: [
        { ticket_id: far, to: "tomorrow" },
        { ticket_id: start, to: "handover" },
        { ticket_id: others, to: "drop" },
      ],
    });
    const e = await dataOf(await read(w.member));
    expect(e.items.map((x) => x["proposal"])).toEqual(["tomorrow", "handover", null]);
    const letter = {
      lead: "まず見積もりを今日中に。",
      text: "おはようございます。",
      asides: { pool: "引き継げる仕事が 1 件あります。" },
    };
    await note(w, w.member, "letter", letter);
    expect(((await data(await notes(w.member)))["letter"] as Row)["body"]).toEqual(letter);
    // ほかの人には出ない
    expect(((await data(await notes(w.admin)))["letter"] as Row)["state"]).toBe("none");
  });

  it("K2017-API-036 チケットに印を付ける：次の一手・目標（goal と id／own／none）を書けて、読み直しても同じ。次の一手は null で消せる。証跡 ticket.task_mark が書いた回数ぶん。形の誤りは 422・見えないチケットは 404・書けない人は 403・使えない目標は 409 E-TASK-040 で、どれも印は変わらない", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "A" });
    const g = await goal(w.tenantId, w.eg, "あなたの受注 7件", w.member);
    const d1 = await data(await mark(w.member, a, { next_move: "先方の工数表を読む", goal_state: "goal", goal_id: g }));
    expect(d1).toEqual({
      ticket_id: a,
      next_move: "先方の工数表を読む",
      goal_state: "goal",
      goal: { id: g, title: "あなたの受注 7件" },
    });
    expect(await marks(a)).toEqual([{ next_move: "先方の工数表を読む", goal_state: "goal", goal_id: g }]);
    const d2 = await data(await mark(w.member, a, { goal_state: "own" }));
    expect(d2).toEqual({ ticket_id: a, next_move: "先方の工数表を読む", goal_state: "own", goal: null });
    const d3 = await data(await mark(w.member, a, { next_move: null, goal_state: "none" }));
    expect(d3).toEqual({ ticket_id: a, next_move: null, goal_state: "none", goal: null });
    expect(await h.audits(w.tenantId, "ticket.task_mark")).toBe(3);
    for (const body of [
      {},
      { next_move: "x".repeat(201) },
      { next_move: 5 },
      { goal_state: "team" },
      { goal_state: "goal" },
      { goal_state: "own", goal_id: g },
      { goal_id: "x" },
      { next_move: "a", extra: 1 },
    ]) {
      const r = await mark(w.member, a, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    const foreign = await goal(w.other.tenantId, w.other.eg, "別の会社の目標");
    await refusal(await mark(w.member, a, { goal_state: "goal", goal_id: foreign }), 409, "E-TASK-040");
    // 会社の根の目標は、初めは担当者に見えない（K-2053）。見えない目標は選べず、在るかも答えない（別の会社の目標と同じ答え）
    const hidden = await goal(w.tenantId, w.eg, "会社の根の目標");
    await refusal(await mark(w.member, a, { goal_state: "goal", goal_id: hidden }), 409, "E-TASK-040");
    await h.f.admin.query("update goals set ended_at = now() where id = $1", [g]);
    await refusal(await mark(w.member, a, { goal_state: "goal", goal_id: g }), 409, "E-TASK-040");
    const viewer = await h.make({ tenantId: w.tenantId, eg: w.eg }, "viewer2", "閲覧のみの人", { role: "viewer" });
    await refusal(await mark(viewer, a, { next_move: "x" }), 403, "FORBIDDEN");
    await refusal(await mark(w.outsider, a, { next_move: "x" }), 404, "NOT_FOUND");
    await refusal(await mark(w.member, randomUUID(), { next_move: "x" }), 404, "NOT_FOUND");
    expect(await marks(a)).toEqual([{ next_move: null, goal_state: "none", goal_id: null }]);
    expect(await h.audits(w.tenantId, "ticket.task_mark")).toBe(3);
  });

  it("K2017-API-037 詰まっている・引き継げる仕事・行き先のないタスク：数は 3 つとも同じ答えに付き、行は選んだ見え方の物だけ。詰まっている＝自分の担当で保留の理由が在る（理由 hold と文）／引き継げる仕事＝自分のグループのほかの人の終えていない物／行き先のない＝印が「まだ決めない」の物。終えた物・消した物・見えない物は数えない。view が無い・外は 422", async () => {
    const w = await world();
    const held = await ticket(w, w.member, { title: "返事待ち", due: jst(3) });
    await h.f.admin.query("update tickets set hold_reason = '先方の担当者が異動' where id = $1", [held]);
    const doneHeld = await ticket(w, w.member, { title: "終えた保留" });
    await h.f.admin.query("update tickets set hold_reason = '前の理由' where id = $1", [doneHeld]);
    await complete(doneHeld);
    const pool = await ticket(w, w.admin, { title: "提案書の一次案", due: jst(1), est: 120 });
    const lost = await ticket(w, w.member, { title: "再打診", due: jst(-3) });
    await data(await mark(w.member, lost, { goal_state: "none" }));
    await ticket(w, w.member, { title: "印の無い前からの物" });
    const b = await data(await queue(w.member, "blocked"));
    expect(Object.keys(b).sort()).toEqual(["counts", "more", "rows", "view"]);
    expect(b["counts"]).toEqual({ blocked: 1, pool: 1, orphan: 1 });
    const br = b["rows"] as Row[];
    expect(br.map((r) => r["id"])).toEqual([held]);
    expect(Object.keys(br[0]!).sort()).toEqual(
      [
        "due_on",
        "estimate_minutes",
        "goal",
        "id",
        "next_move",
        "number",
        "overdue",
        "owner",
        "reason",
        "since",
        "stage",
        "title",
      ].sort(),
    );
    expect(br[0]!["reason"]).toEqual({ kind: "hold", text: "先方の担当者が異動" });
    expect(br[0]!["owner"]).toMatchObject({ member_id: w.member.id, ai: false });
    const p = await data(await queue(w.member, "pool"));
    expect((p["rows"] as Row[]).map((r) => r["id"])).toEqual([pool]);
    expect((p["rows"] as Row[])[0]!["owner"]).toMatchObject({ member_id: w.admin.id });
    const o = await data(await queue(w.member, "orphan"));
    expect((o["rows"] as Row[]).map((r) => [r["id"], r["overdue"], (r["reason"] as Row)["kind"]])).toEqual([
      [lost, true, "no_goal"],
    ]);
    expect((await data(await queue(w.outsider, "pool")))["counts"]).toEqual({ blocked: 0, pool: 0, orphan: 0 });
    for (const bad of ["", "all", "done"]) expect((await queue(w.member, bad)).status, bad).toBe(422);
    expect((await h.call(w.member, "GET", "/me/task-queue")).status).toBe(422);
  });

  it("K2017-API-038 昨日の会話のまとめの 1 行を直す：覚えた物は題と補足を直せて「消す」（removed）にできる／まとめた物は「戻す」（removed）／上げる候補は上げ先を変えて「送る」（sent）／捨てた物は「拾い直す」（kept にすると覚えた物に移る）／上で変わったことは変えられない 409 E-TASK-030。ほかの人の行・無い行は 404。形の誤りは 422", async () => {
    const w = await world();
    const nid = await note(w, w.member, "digest", { from_on: jst(-1), to_on: jst(0), conversations: 7, decisions: 5 });
    const put = async (grp: string, title: string): Promise<string> =>
      (
        await h.one<{ id: string }>(
          `insert into app.talk_digest_items (tenant_id, member_id, note_id, grp, title, note, state, position)
           values ($1, $2, $3, $4, $5, '補足', case when $4 = 'dropped' then 'removed' else 'kept' end, 1) returning id`,
          [w.tenantId, w.member.id, nid, grp, title],
        )
      ).id;
    const learned = await put("learned", "京蟻の窓口は経理の鈴木さん");
    const merged = await put("merged", "単価の記憶を 1 つにまとめた");
    const raise = await put("raise", "着手金は契約時に 3 割");
    const dropped = await put("dropped", "明日の 10 時に電話する");
    const upper = await put("upper", "値引きはマネージャーの承認が要る");
    const body = (await data(await notes(w.member)))["digest"] as Row;
    expect(((body["body"] as Row)["items"] as Row[]).length).toBe(5);
    const e = await data(await digestItem(w.member, learned, { title: "京蟻の窓口は経理の鈴木様", note: "直した" }));
    expect(e).toEqual({
      id: learned,
      group: "learned",
      title: "京蟻の窓口は経理の鈴木様",
      note: "直した",
      state: "kept",
      raise_group_id: null,
    });
    expect((await data(await digestItem(w.member, learned, { state: "removed" })))["state"]).toBe("removed");
    expect((await data(await digestItem(w.member, merged, { state: "removed" })))["state"]).toBe("removed");
    const sent = await data(await digestItem(w.member, raise, { raise_group_id: w.eg, state: "sent" }));
    expect(sent).toMatchObject({ state: "sent", raise_group_id: w.eg });
    await refusal(await digestItem(w.member, raise, { state: "kept" }), 409, "E-TASK-030");
    const picked = await data(await digestItem(w.member, dropped, { state: "kept" }));
    expect(picked).toMatchObject({ group: "learned", state: "kept" });
    await refusal(await digestItem(w.member, upper, { state: "removed" }), 409, "E-TASK-030");
    await refusal(await digestItem(w.member, merged, { state: "sent" }), 409, "E-TASK-030");
    await refusal(await digestItem(w.admin, learned, { state: "kept" }), 404, "NOT_FOUND");
    await refusal(await digestItem(w.member, randomUUID(), { state: "kept" }), 404, "NOT_FOUND");
    for (const bad of [
      {},
      { state: "done" },
      { title: "" },
      { title: "x".repeat(121) },
      { note: "x".repeat(301) },
      { raise_group_id: "x" },
      { state: "kept", extra: 1 },
    ]) {
      const r = await digestItem(w.member, merged, bad);
      expect(r.status, JSON.stringify(bad)).toBe(422);
    }
    expect(await h.audits(w.tenantId, "talk_digest.item_changed")).toBe(5);
  });

  it("K2017-API-039 足した口の守りと失敗：閲覧のみの人は 5 つとも 403・ログインなしは 401。DB が落ちると 503 E-PAGE-003 で行は増えない。案を頼むのを 1 分の上限（2）を超えて 3 回目は 429", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "A" });
    const viewer = await h.make({ tenantId: w.tenantId, eg: w.eg }, "viewer3", "閲覧のみの人", { role: "viewer" });
    const calls = (p: P, headers?: Record<string, string>) => [
      () => h.call(p, "GET", "/me/task-day/notes", headers ? { headers } : {}),
      () =>
        h.call(p, "POST", "/me/task-day/notes", {
          body: { date: jst(0), kind: "letter" },
          ...(headers ? { headers } : {}),
        }),
      () => h.call(p, "PUT", `/tickets/${a}/task-mark`, { body: { next_move: "x" }, ...(headers ? { headers } : {}) }),
      () => h.call(p, "GET", "/me/task-queue?view=pool", headers ? { headers } : {}),
      () =>
        h.call(p, "PATCH", `/me/talk-digest-items/${randomUUID()}`, {
          body: { state: "kept" },
          ...(headers ? { headers } : {}),
        }),
    ];
    for (const c of calls(viewer)) expect((await c()).status).toBe(403);
    for (const c of calls(w.member, { authorization: "" })) expect((await c()).status).toBe(401);
    await pcOn(w, w.member);
    await h.breakPool(["getMyTaskNotes", "requestMyTaskNote", "setTicketTaskMark", "listMyTaskQueue"], async () => {
      for (const c of calls(w.member).slice(0, 4)) await refusal(await c(), 503, "E-PAGE-003");
    });
    expect(await noteRows(w.member)).toEqual([]);
    expect(await marks(a)).toEqual([]);
    expect(await jobs(w.member)).toEqual([]);
    h.limits["requestMyTaskNote"] = 2;
    await data(await ask(w.member, { date: jst(0), kind: "letter" }), 201);
    await data(await ask(w.member, { date: jst(0), kind: "digest" }), 201);
    const third = await ask(w.member, { date: jst(0), kind: "candidates" });
    expect(third.status).toBe(429);
    expect(typeof (await h.json(third))["retry_after_sec"]).toBe("number");
    expect((await noteRows(w.member)).length).toBe(2);
  });
});
