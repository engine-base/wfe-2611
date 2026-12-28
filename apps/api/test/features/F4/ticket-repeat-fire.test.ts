// K-2022「決めた時刻に回のチケットを作って自分の AI に任せる」（DB の関数 app.ticket_repeat_fire）の試験（本物の Postgres）。道具は ticket-repeat.harness.ts。
// テストの名前の頭の行 ID（K2022-JOB-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。
//   関数は「呼んだ人が動かす人の、決めた時刻を過ぎた決まり」だけを見る。呼ぶ所は読む口（getTicketRepeat・listTicketRepeats）の読む前。
//   回＝今以下の一番新しい 1 回。回ごとに app.ticket_repeat_runs に 1 行（同じ回は 1 つだけ）・回のチケット 1 つ・app.ticket_delegate で任せる。
//   時計を待たない：決まりは「毎日 00:00」で入れ、next_run_at を日本時間の今日の 0 時（か N 日前の 0 時）へ書き換えてから呼ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { beforeAll, describe, expect, it } from "vitest";
import { setupSpecs, type Person, type World } from "./test-spec.harness.js";
import { docOf } from "./ticket-body.harness.js";
import { REPEAT_HOOKS, REPEAT_OPS, RUN_KEYS, jstYmd, repeatKit } from "./ticket-repeat.harness.js";

const h = setupSpecs(REPEAT_HOOKS);
const k = repeatKit(h);

const NO_SPEC = "くり返しの回です（元のチケットに確認項目がありません）";
const NO_PC_LINE = "くり返しの回を作りましたが、AI に任せられませんでした（PC がつながっていません）";

/** 会社と、PC の行を持つ動かす人（w.writer）。試験ごとに新しい会社にして、ほかの試験の決まりが混ざらないようにする */
async function company(label: string, withPc = true): Promise<World> {
  const w = await h.world(`K2022 ${label}`);
  if (withPc) await k.pc(w.writer);
  return w;
}
/** 本文 1 つ・確認項目 2 つ（1 つはチェック済み）を持つ元のチケットに、毎日 00:00 の決まりを入れて、今日の回を過ぎた形にする */
async function dueTicket(w: World, o: { title?: string; specs?: boolean; daysAgo?: number } = {}) {
  const t = await h.ticket(w, { title: o.title ?? "発注ナビの新着を台帳に入れる" });
  const text = "発注ナビの新着の一覧を開く";
  await h.f.admin.query(
    "insert into ticket_sections (tenant_id, ticket_id, section_key, position, body) values ($1, $2, 'body', 0, $3::jsonb)",
    [w.tenantId, t.id, JSON.stringify({ doc: docOf(text), text })],
  );
  if (o.specs !== false) {
    await h.seed(t.id, { title: "同じ案件を 2 回入れていない", checked: "member" });
    await h.seed(t.id, { title: "出どころに 発注ナビ と入っている" });
  }
  await k.midnight(w.writer, t.id);
  await k.due(t.id, o.daysAgo ?? 0);
  return t;
}
const stageOf = async (ticketId: string): Promise<string> =>
  (
    await h.f.admin.query<{ key: string }>(
      "select s.key from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1",
      [ticketId],
    )
  ).rows[0]!.key;
const jobs = (w: World) =>
  h.count("select count(*) as n from bridge_jobs where tenant_id = $1 and kind = 'ticket'", [w.tenantId]);
const systemLines = async (ticketId: string): Promise<string[]> =>
  (
    await h.f.admin.query<{ body: string }>(
      "select body from ticket_messages where ticket_id = $1 and kind = 'system' order by created_at, id",
      [ticketId],
    )
  ).rows.map((r) => r.body);
const future = (d: Date | null | undefined): boolean => Boolean(d) && d!.getTime() > Date.now();
/** 回の日の字（M/D・日本時間の今日） */
const todayMD = (): string => {
  const [, m, d] = jstYmd().split("-");
  return `${Number(m)}/${Number(d)}`;
};

beforeAll(() => {
  for (const op of REPEAT_OPS) h.limit(op, 100_000);
});

describe("K-2022 決めた時刻に回を作る（app.ticket_repeat_fire）", () => {
  it("K2022-JOB-001 動かす人の PC が在る：回のチケットが 1 つ（題名に回の日・担当者は動かす人・開始日と期限は回の日・グループと種別は元と同じ・段は実行中・本文と確認項目は写しでチェックなし・派生元の線 1 本）・bridge_jobs と action_runs が 1 行ずつ・run の行は started・next_run_at は今より後・証跡 1・元のチケットは変わらない", async () => {
    const w = await company("JOB-001");
    const t = await dueTicket(w);
    const before = await h.rows(t.id);
    const out = await k.fire(w.writer);
    expect(out).toMatchObject({ ok: true, started: 1, not_started: 0, stopped: 0 });

    const made = await k.runTickets(t.id);
    expect(made.length).toBe(1);
    const run = made[0]!;
    const src = (
      await h.f.admin.query<{ scope_id: string; kind_id: string }>(
        "select scope_id, kind_id from tickets where id = $1",
        [t.id],
      )
    ).rows[0]!;
    expect(run).toMatchObject({
      title: `発注ナビの新着を台帳に入れる（${todayMD()} の回）`,
      assignee_member_id: w.writer.id,
      scope_id: src.scope_id,
      kind_id: src.kind_id,
      start_on: jstYmd(),
      due_on: jstYmd(),
      stage: "running",
    });
    const body = await h.f.admin.query<{ text: string; version: number }>(
      "select body->>'text' as text, version from ticket_sections where ticket_id = $1 and section_key = 'body' and deleted_at is null",
      [run.id],
    );
    expect(body.rows).toEqual([{ text: "発注ナビの新着の一覧を開く", version: 1 }]);
    const copied = (await h.rows(run.id)).filter((x) => x.deleted_at === null && x.source !== "knowledge");
    expect(copied.map((x) => [x.title, x.checked_at, x.version])).toEqual([
      ["同じ案件を 2 回入れていない", null, 1],
      ["出どころに 発注ナビ と入っている", null, 1],
    ]);
    expect(
      await h.count(
        "select count(*) as n from ticket_links where deleted_at is null and ((from_ticket_id = $1 and to_ticket_id = $2) or (from_ticket_id = $2 and to_ticket_id = $1))",
        [run.id, t.id],
      ),
    ).toBe(1);
    expect(await jobs(w)).toBe(1);
    expect(
      await h.count("select count(*) as n from action_runs where ticket_id = $1 and status_id = 'queued'", [run.id]),
    ).toBe(1);

    const rows = await k.runs(t.id);
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ state: "started", reason: null, run_ticket_id: run.id, runner_member_id: w.writer.id });
    expect(rows[0]!.slot_at.toISOString()).toBe(await k.midnightToday());
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
    expect(await k.audits(w, "fire", t.id)).toBe(1);

    expect(await stageOf(t.id)).toBe("todo");
    const after = await h.rows(t.id);
    expect(after.map((x) => [x.id, x.title, x.checked_at, x.version])).toEqual(
      before.map((x) => [x.id, x.title, x.checked_at, x.version]),
    );
  });

  it("K2022-JOB-002 同じ回は 1 つだけ：もう一度呼んでも・next_run_at を同じ回へ戻して 2 本同時に呼んでも、回のチケットと run の行は 1 つのまま", async () => {
    const w = await company("JOB-002");
    const t = await dueTicket(w);
    expect((await k.fire(w.writer)).started).toBe(1);
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 0, not_started: 0 });
    await k.due(t.id);
    const [a, b] = await Promise.all([k.fire(w.writer), k.fire(w.writer)]);
    expect(a.started + b.started + a.not_started + b.not_started).toBe(0);
    expect((await k.runs(t.id)).length).toBe(1);
    expect((await k.runTickets(t.id)).length).toBe(1);
    expect(await jobs(w)).toBe(1);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
  });

  it("K2022-JOB-003 動かしそびれた回：毎日の決まりの next_run_at が 3 日前でも、作る回は今以下の一番新しい 1 つだけ（slot_at は今日の 0 時）で、古い回の run の行は出来ない", async () => {
    const w = await company("JOB-003");
    const t = await dueTicket(w, { daysAgo: 3 });
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 1 });
    const rows = await k.runs(t.id);
    expect(rows.length).toBe(1);
    expect(rows[0]!.slot_at.toISOString()).toBe(await k.midnightToday());
    expect((await k.runTickets(t.id)).map((x) => x.title)).toEqual([
      `発注ナビの新着を台帳に入れる（${todayMD()} の回）`,
    ]);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
  });

  it("K2022-JOB-004 PC が無い：回のチケットは出来て段は未着手・bridge_jobs は 0・run の行は not_started／NO_PC・回のチケットのやり取りに訳の 1 行・next_run_at は今より後（同じ回をもう一度作らない）", async () => {
    const w = await company("JOB-004", false);
    const t = await dueTicket(w);
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 0, not_started: 1 });
    const made = await k.runTickets(t.id);
    expect(made.length).toBe(1);
    expect(made[0]!.stage).toBe("todo");
    expect(await jobs(w)).toBe(0);
    expect((await k.runs(t.id))[0]).toMatchObject({ state: "not_started", reason: "NO_PC", run_ticket_id: made[0]!.id });
    expect(await systemLines(made[0]!.id)).toEqual([NO_PC_LINE]);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
    expect(await k.fire(w.writer)).toMatchObject({ started: 0, not_started: 0 });
    expect((await k.runTickets(t.id)).length).toBe(1);
  });

  it("K2022-JOB-005 動かす人でない人が呼ぶ：同じ会社の書ける人でも別の会社の人でも、回のチケットも run の行も出来ず、next_run_at は過ぎたまま", async () => {
    const w = await company("JOB-005");
    const wb = await company("JOB-005 別の会社");
    const t = await dueTicket(w);
    const mate = await h.f.person(w.tenantId, w.rootScope, { name: "同じ会社の書ける人", ticketAbility: "edit" });
    await k.pc(mate);
    for (const who of [mate, wb.writer] as Person[])
      expect(await k.fire(who)).toMatchObject({ ok: true, started: 0, not_started: 0, stopped: 0 });
    expect((await k.runs(t.id)).length).toBe(0);
    expect((await k.runTickets(t.id)).length).toBe(0);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(false);
  });

  it("K2022-JOB-006 動かない決まり：止めている・切った・時刻がまだ先 の決まりは、どれも回を作らない", async () => {
    const w = await company("JOB-006");
    const held = await dueTicket(w, { title: "止めている" });
    await k.pause(w.writer, held.id, { paused: true, version: 1 });
    await k.due(held.id);
    const cut = await dueTicket(w, { title: "切った" });
    await k.set(w.writer, cut.id, { on: false, version: 1 });
    await k.due(cut.id);
    const later = await h.ticket(w, { title: "まだ先" });
    await k.midnight(w.writer, later.id);
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 0, not_started: 0, stopped: 0 });
    for (const t of [held, cut, later]) {
      expect((await k.runs(t.id)).length, t.id).toBe(0);
      expect((await k.runTickets(t.id)).length, t.id).toBe(0);
    }
    expect(await jobs(w)).toBe(0);
  });

  it("K2022-JOB-007 元のチケットが消された・完了した：回は作らず決まりが切れる（enabled false・next_run_at null）・証跡 ticket_repeat.stop に訳・完了した方を読むと on false", async () => {
    const w = await company("JOB-007");
    const gone = await dueTicket(w, { title: "消された" });
    await h.removeTicket(gone.id);
    const done = await dueTicket(w, { title: "完了した" });
    await h.finish(done.id);
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 0, not_started: 0, stopped: 2 });
    for (const [t, reason] of [
      [gone, "ticket_deleted"],
      [done, "ticket_done"],
    ] as const) {
      expect((await k.runs(t.id)).length, reason).toBe(0);
      expect(await k.rule(t.id), reason).toMatchObject({ enabled: false, next_run_at: null });
      expect(
        await h.count(
          "select count(*) as n from audit_events where tenant_id = $1 and action = 'ticket_repeat.stop' and target_id = $2 and payload->>'reason' = $3",
          [w.tenantId, t.id, reason],
        ),
        reason,
      ).toBe(1);
    }
    expect(await k.read(w.writer, done.id)).toMatchObject({ on: false, next_kind: "off" });
    expect(await jobs(w)).toBe(0);
  });

  it("K2022-JOB-008 動かす人が元を書けない（読むだけの人が動かす人）：回のチケットは出来ず、run の行は not_started／FORBIDDEN・run_ticket_id null・next_run_at は今より後", async () => {
    const w = await company("JOB-008");
    await k.pc(w.viewer);
    const t = await dueTicket(w);
    await k.runner(t.id, w.viewer);
    expect(await k.fire(w.viewer)).toMatchObject({ ok: true, started: 0, not_started: 1 });
    expect(await k.runs(t.id)).toMatchObject([
      { state: "not_started", reason: "FORBIDDEN", run_ticket_id: null, runner_member_id: w.viewer.id },
    ]);
    expect(await jobs(w)).toBe(0);
    expect(
      await h.count("select count(*) as n from tickets where tenant_id = $1 and title like '%の回）'", [w.tenantId]),
    ).toBe(0);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
  });

  it("K2022-JOB-009 読む口が回を作る：動かす人が getTicketRepeat を呼ぶと 200 で runs に 1 件（鍵は 7・回のチケットの番号つき）、listTicketRepeats でも別の決まりの回が出来る。動かす人でない人が読んでも回は出来ない", async () => {
    const w = await company("JOB-009");
    const t = await dueTicket(w);
    const other = await k.get(w.viewer, t.id);
    expect(other.status).toBe(200);
    expect((await k.dataOf(other)).runs).toEqual([]);
    expect((await k.runs(t.id)).length).toBe(0);

    const r = await k.get(w.writer, t.id);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await k.dataOf(r);
    const made = await k.runTickets(t.id);
    expect(made.length).toBe(1);
    expect(d.runs.length).toBe(1);
    expect(Object.keys(d.runs[0]!).sort()).toEqual(RUN_KEYS);
    expect(d.runs[0]!.result).toBeNull();
    expect(d.runs[0]).toMatchObject({
      state: "started",
      reason: null,
      run_ticket: { id: made[0]!.id, stage_key: "running", stage_name: expect.any(String) },
    });
    expect(d.runs[0]!.run_ticket!.number).not.toBe("");
    expect(new Date(d.runs[0]!.slot_at).toISOString()).toBe(await k.midnightToday());
    expect(d.next_kind).toBe("at");

    const second = await dueTicket(w, { title: "一覧の口で動く" });
    expect((await k.list(w.writer)).status).toBe(200);
    expect((await k.runTickets(second.id)).length).toBe(1);
    expect(await jobs(w)).toBe(2);
  });

  it("K2022-JOB-010 回を作る途中で DB が落ちる：関数は投げずに started 0・回のチケットも run の行も写した確認項目も残らない・next_run_at は過ぎたまま・その間も getTicketRepeat は 200。壊れを外して呼ぶと回が 1 つ出来る", async () => {
    const w = await company("JOB-010");
    const t = await dueTicket(w);
    const tickets = () => h.count("select count(*) as n from tickets where tenant_id = $1", [w.tenantId]);
    const specs = () => h.count("select count(*) as n from test_specs where tenant_id = $1", [w.tenantId]);
    const before = [await tickets(), await specs()];
    const undo = await h.breakAudit(w.tenantId, "ticket_repeat.fire");
    try {
      expect(await k.fire(w.writer)).toMatchObject({ started: 0, not_started: 0 });
      expect((await k.runs(t.id)).length).toBe(0);
      expect([await tickets(), await specs()]).toEqual(before);
      expect(await jobs(w)).toBe(0);
      expect(future((await k.rule(t.id))!.next_run_at)).toBe(false);
      const r = await k.get(w.writer, t.id);
      expect(r.status).toBe(200);
      expect((await k.dataOf(r)).runs).toEqual([]);
    } finally {
      await undo();
    }
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 1 });
    expect((await k.runTickets(t.id)).length).toBe(1);
  });

  it("K2022-JOB-011 1 回に作る数：過ぎた決まりが 23 件でも 1 回の呼び出しで作る回は 20 件まで。次の呼び出しで残りの 3 件", async () => {
    const w = await company("JOB-011", false);
    for (let i = 0; i < 23; i += 1) await dueTicket(w, { title: `回す仕事 ${i + 1}`, specs: false });
    const made = () =>
      h.count("select count(*) as n from app.ticket_repeat_runs where tenant_id = $1", [w.tenantId]);
    const first = await k.fire(w.writer);
    expect(first.started + first.not_started).toBe(20);
    expect(await made()).toBe(20);
    const second = await k.fire(w.writer);
    expect(second.started + second.not_started).toBe(3);
    expect(await made()).toBe(23);
    expect(await k.fire(w.writer)).toMatchObject({ started: 0, not_started: 0 });
  }, 120_000);

  it("K2022-JOB-012 いつまでの最後の回：回が 1 つ出来て、決まりの next_run_at は null・読むと next_kind ended", async () => {
    const w = await company("JOB-012");
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "最後の回でも確かめる" });
    await k.midnight(w.writer, t.id, { until_on: jstYmd() });
    await k.due(t.id);
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 1 });
    expect((await k.runTickets(t.id)).length).toBe(1);
    expect((await k.rule(t.id))!.next_run_at).toBeNull();
    expect(await k.read(w.writer, t.id)).toMatchObject({ on: true, next_kind: "ended", next_run_at: null });
  });

  it("K2022-JOB-013 元に確認項目が無い：任せられて run の行は started・回のチケットの no_spec_reason は決まった文", async () => {
    const w = await company("JOB-013");
    const t = await dueTicket(w, { specs: false });
    expect(await k.fire(w.writer)).toMatchObject({ ok: true, started: 1, not_started: 0 });
    const made = await k.runTickets(t.id);
    expect(made[0]).toMatchObject({ stage: "running", no_spec_reason: NO_SPEC });
    expect((await k.runs(t.id))[0]).toMatchObject({ state: "started", reason: null });
  });

  it("K2022-JOB-018 担当者だがグループの edit を持たない人が動かす人：回のチケットは出来ず、run の行は not_started／FORBIDDEN・next_run_at は今より後", async () => {
    const w = await company("JOB-018");
    const holder = await h.f.person(w.tenantId, w.rootScope, { name: "担当だけの人 2022", ticketAbility: "view" });
    await k.pc(holder);
    const t = await dueTicket(w);
    await h.f.admin.query("update tickets set assignee_member_id = $2 where id = $1", [t.id, holder.id]);
    await k.runner(t.id, holder);
    expect(await k.fire(holder)).toMatchObject({ ok: true, started: 0, not_started: 1 });
    expect(await k.runs(t.id)).toMatchObject([
      { state: "not_started", reason: "FORBIDDEN", run_ticket_id: null, runner_member_id: holder.id },
    ]);
    expect(
      await h.count("select count(*) as n from tickets where tenant_id = $1 and title like '%の回）'", [w.tenantId]),
    ).toBe(0);
    expect(future((await k.rule(t.id))!.next_run_at)).toBe(true);
  });

  it("K2022-JOB-019 落ち続ける決まりが後ろを止めない：落ちる決まり 20 件と落ちない決まり 1 件。1 回目は started 0 で落ちた 20 件に last_tried_at が入り、2 回目の呼び出しで落ちない方の回が 1 つ出来る", async () => {
    const w = await company("JOB-019");
    // 回のチケットを入れる所だけを壊す（題名が「壊れる仕事…の回）」の行を入れると落ちる）。証跡の引き金は触らない
    await h.f.admin.query(
      `create or replace function public.k2022_break_run() returns trigger language plpgsql as $$
       begin raise exception 'K2022-JOB-019 の壊れ'; end $$`,
    );
    await h.f.admin.query(
      `create trigger k2022_break_run before insert on tickets for each row
         when (new.title like '壊れる仕事%の回）') execute function public.k2022_break_run()`,
    );
    try {
      const bad: string[] = [];
      for (let i = 0; i < 20; i += 1) {
        const t = await dueTicket(w, { title: `壊れる仕事 ${i + 1}`, specs: false, daysAgo: 1 });
        bad.push(t.id);
      }
      const good = await dueTicket(w, { title: "落ちない仕事", specs: false });
      const first = await k.fire(w.writer);
      expect(first).toMatchObject({ ok: true, started: 0, not_started: 0 });
      for (const id of bad) {
        const rule = (await k.rule(id))!;
        expect(rule.last_tried_at, id).not.toBeNull();
        expect(future(rule.next_run_at), id).toBe(false);
      }
      expect((await k.rule(good.id))!.last_tried_at).toBeNull();
      expect((await k.runs(good.id)).length).toBe(0);
      const second = await k.fire(w.writer);
      expect(second.started).toBe(1);
      expect(await k.runs(good.id)).toMatchObject([{ state: "started" }]);
      expect((await k.runTickets(good.id)).length).toBe(1);
      for (const id of bad) expect((await k.runs(id)).length, id).toBe(0);
    } finally {
      await h.f.admin.query("drop trigger if exists k2022_break_run on tickets");
      await h.f.admin.query("drop function if exists public.k2022_break_run()");
    }
  }, 120_000);

  it("K2022-JOB-020 使うスキルを写す：スキルを持つ元の回のチケットには同じスキルの行が 1 つ出来て、読むと skill は元と同じ。スキルを持たない元の回には行が出来ない", async () => {
    const w = await company("JOB-020");
    const skill = await k.skillSeed(w, { name: "台帳に入れる", does: "新着を台帳に 1 行ずつ入れる" });
    const withSkill = await dueTicket(w, { title: "スキルを使う仕事" });
    const plain = await dueTicket(w, { title: "スキルを使わない仕事" });
    const set = await k.skill(w.writer, withSkill.id, { skill_id: skill });
    expect(set.status, await set.clone().text()).toBe(200);
    const fired = await k.fire(w.writer);
    expect(fired.started + fired.not_started).toBe(2);
    const run = (await k.runTickets(withSkill.id))[0]!;
    expect(await k.skillRows(run.id)).toEqual([{ distribution_id: skill }]);
    expect((await k.read(w.writer, run.id)).skill).toEqual({ id: skill, name: "台帳に入れる" });
    expect(await k.brief(run.id)).toContain("- 使うスキル: 台帳に入れる（新着を台帳に 1 行ずつ入れる）");
    const plainRun = (await k.runTickets(plain.id))[0]!;
    expect(await k.skillRows(plainRun.id)).toEqual([]);
    expect((await k.read(w.writer, plainRun.id)).skill).toBeNull();
  });
});
