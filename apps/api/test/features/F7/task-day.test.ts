// K-2017 今日（今日やる事・朝の計画・夕方の締め）の口の試験（本物の DB・偽の画面のログイン。土台 F10/me.harness.ts）。
//   行 ID（K2017-API-…）は 11_tickets/K-2017.md の行の表と 1 対 1。
//   getMyToday     GET  /me/today?date=YYYY-MM-DD → 200 { data: Today }
//   commitMyToday  PUT  /me/today        体 { date, ticket_ids, capacity_minutes? } → 200 { data: Today }
//   closeMyToday   POST /me/today/close  体 { date, moves? }                      → 200 { data: Today }
//   Today：{ date, today, plan: { state, capacity_minutes, committed_at, closed_at, estimate_minutes, unestimated, over }, items, candidates, more }
//   行（TodayItem）：{ id, number, title, stage: { id, name, key, color_key }, due_on, start_on, estimate_minutes, actual_minutes,
//                      done, overdue, delegated_to_clone, reason, moved }
//   今日やる事の行はチケット（tickets）。タスクの表（tasks）は読まない。日は日本時間。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "../F10/me.harness.js";

const h = setupMe("today.ts");
const OPS = ["getMyToday", "commitMyToday", "closeMyToday"] as const;

/** 日本時間の日付（今日から offset 日）。口の今日（features/F4/create-ticket/input.ts の todayJst）と同じ式 */
const jst = (offset = 0): string => new Date(Date.now() + 9 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const TODAY_KEYS = ["candidates", "date", "items", "more", "plan", "today"];
const PLAN_KEYS = [
  "capacity_minutes",
  "closed_at",
  "committed_at",
  "estimate_minutes",
  "over",
  "state",
  "unestimated",
];
const ITEM_KEYS = [
  "actual_minutes",
  "delegated_to_clone",
  "done",
  "due_on",
  "estimate_minutes",
  "id",
  "moved",
  "number",
  "overdue",
  "reason",
  "stage",
  "start_on",
  "title",
];
const OPEN_PLAN = {
  state: "open",
  capacity_minutes: null,
  committed_at: null,
  closed_at: null,
  estimate_minutes: 0,
  unestimated: 0,
  over: false,
};

type Row = Record<string, unknown>;
interface Today {
  date: string;
  today: string;
  plan: Row;
  items: Row[];
  candidates: Row[];
  more: boolean;
}
interface TicketOpts {
  title?: string;
  due?: string | null;
  start?: string | null;
  est?: number | null;
  /** 置くグループ（既定は営業） */
  scope?: string;
  /** 置く会社（既定は w の会社） */
  tenantId?: string;
}

/** 上限は上限の行だけで確かめる。ほかの行では上げておく */
async function world(): Promise<MeWorld> {
  await h.ready();
  for (const op of OPS) h.limits[op] = 10_000;
  return h.world();
}
/** チケットを 1 本、DB に直に入れる（担当＝to・未着手） */
async function ticket(w: { tenantId: string; eg: string }, to: P, o: TicketOpts = {}): Promise<string> {
  const tenant = o.tenantId ?? w.tenantId;
  const kind = (
    await h.one<{ id: string }>(
      "select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null",
      [tenant],
    )
  ).id;
  const stage = (
    await h.one<{ id: string }>(
      "select id from ticket_stages where tenant_id = $1 and key = 'todo' and deleted_at is null",
      [tenant],
    )
  ).id;
  return (
    await h.one<{ id: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, due_on, start_on, estimate_minutes, created_by, updated_by)
       values ($1, $2, '', $3, $4, $5, $6, $7, $8, $9, $6, $6) returning id`,
      [
        tenant,
        o.scope ?? w.eg,
        kind,
        stage,
        o.title ?? "見積もりを送る",
        to.id,
        o.due ?? null,
        o.start ?? null,
        o.est ?? null,
      ],
    )
  ).id;
}
const complete = (id: string) =>
  h.f.admin.query(
    `update tickets t set stage_id = s.id, completed_at = now(), completed_by = t.assignee_member_id
       from ticket_stages s where t.id = $1 and s.tenant_id = t.tenant_id and s.key = 'done'`,
    [id],
  );
const read = (p: P, date?: string, headers?: Record<string, string>) =>
  h.call(p, "GET", `/me/today${date === undefined ? "" : `?date=${encodeURIComponent(date)}`}`, headers ? { headers } : {});
const commit = (p: P, body: unknown, headers?: Record<string, string>) =>
  h.call(p, "PUT", "/me/today", { body, ...(headers ? { headers } : {}) });
const close = (p: P, body: unknown, headers?: Record<string, string>) =>
  h.call(p, "POST", "/me/today/close", { body, ...(headers ? { headers } : {}) });
const dataOf = async (r: Response): Promise<Today> => {
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as unknown as Today;
};
const ids = (rows: Row[]) => rows.map((x) => x["id"]);
const plans = (p: P) => h.num("select count(*) as n from daily_plans where member_id = $1 and deleted_at is null", [p.id]);
const picks = (p: P, date: string) =>
  h.rows<{ ticket_id: string; position: number }>(
    `select i.ticket_id, i.position from app.today_plan_items i join daily_plans d on d.id = i.daily_plan_id
      where d.member_id = $1 and d.plan_date = $2 and d.deleted_at is null order by i.position`,
    [p.id, date],
  );

describe("K-2017 今日（getMyToday・commitMyToday・closeMyToday）", () => {
  it("K2017-API-001 読む・形：計画の無い日は 200・state open・今日やる事は空。候補は 持ち越し → 期限切れ → 今日が期限 → 開始日が来た の順で、鍵はちょうど決めた数", async () => {
    const w = await world();
    const start = await ticket(w, w.member, { title: "開始日が来た", start: jst(-1), due: jst(5), est: 30 });
    const due = await ticket(w, w.member, { title: "今日が期限", due: jst(0), est: 20 });
    const late = await ticket(w, w.member, { title: "期限切れ", due: jst(-2) });
    const d = await dataOf(await read(w.member));
    expect(Object.keys(d).sort()).toEqual(TODAY_KEYS);
    expect(d.date).toBe(jst(0));
    expect(d.today).toBe(jst(0));
    expect(Object.keys(d.plan).sort()).toEqual(PLAN_KEYS);
    expect(d.plan).toEqual(OPEN_PLAN);
    expect(d.items).toEqual([]);
    expect(d.more).toBe(false);
    expect(ids(d.candidates)).toEqual([late, due, start]);
    expect(d.candidates.map((x) => x["reason"])).toEqual(["overdue", "due", "start"]);
    const row = d.candidates[1]!;
    expect(Object.keys(row).sort()).toEqual(ITEM_KEYS);
    expect(row).toMatchObject({
      id: due,
      title: "今日が期限",
      due_on: jst(0),
      start_on: null,
      estimate_minutes: 20,
      actual_minutes: null,
      done: false,
      overdue: false,
      delegated_to_clone: false,
      moved: null,
    });
    expect(String(row["number"])).toMatch(/^EG-\d+$/);
    expect(Object.keys(row["stage"] as Row).sort()).toEqual(["color_key", "id", "key", "name"]);
    expect((row["stage"] as Row)["key"]).toBe("todo");
    expect(d.candidates[0]!["overdue"]).toBe(true);
    // date を付けない読みと、今日の日付を付けた読みは同じ
    expect(await dataOf(await read(w.member, jst(0)))).toEqual(d);
  });

  it("K2017-API-002 候補に出さない物：ほかの人の担当・完了・消した・別の会社・期限も開始日も先・日付の無いチケット。読むだけでは計画の行を作らない", async () => {
    const w = await world();
    const mine = await ticket(w, w.member, { due: jst(0) });
    await ticket(w, w.admin, { title: "ほかの人の担当", due: jst(0) });
    await complete(await ticket(w, w.member, { title: "完了", due: jst(0) }));
    const gone = await ticket(w, w.member, { title: "消した", due: jst(0) });
    await h.f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    await ticket(w.other, w.outsider, { title: "別の会社", due: jst(0), tenantId: w.other.tenantId });
    await ticket(w, w.member, { title: "期限は明日", due: jst(1) });
    await ticket(w, w.member, { title: "開始日は明日", start: jst(1) });
    await ticket(w, w.member, { title: "日付なし" });
    const d = await dataOf(await read(w.member));
    expect(ids(d.candidates)).toEqual([mine]);
    expect(await plans(w.member)).toBe(0);
  });

  it("K2017-API-003 確定する：200・state committed・渡した順に並ぶ・候補から外れる・見込みの合計と見込みなしの数・計画 1 行と選んだ行 2 行と証跡 1 つ・読み直しても同じ", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "A", due: jst(0), est: 20 });
    const b = await ticket(w, w.member, { title: "B", due: jst(0) });
    const c = await ticket(w, w.member, { title: "C", due: jst(0), est: 40 });
    const d = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [b, a], capacity_minutes: 240 }));
    expect(d.plan["state"]).toBe("committed");
    expect(d.plan["capacity_minutes"]).toBe(240);
    expect(new Date(String(d.plan["committed_at"])).toISOString()).toBe(d.plan["committed_at"]);
    expect(d.plan["closed_at"]).toBeNull();
    expect(d.plan["estimate_minutes"]).toBe(20);
    expect(d.plan["unestimated"]).toBe(1);
    expect(d.plan["over"]).toBe(false);
    expect(ids(d.items)).toEqual([b, a]);
    expect(d.items.map((x) => x["reason"])).toEqual(["picked", "picked"]);
    expect(ids(d.candidates)).toEqual([c]);
    expect(await picks(w.member, jst(0))).toEqual([
      { ticket_id: b, position: 1 },
      { ticket_id: a, position: 2 },
    ]);
    const plan = await h.one<Row>(
      "select capacity_minutes, committed_at, closed_at, tenant_id from daily_plans where member_id = $1 and plan_date = $2",
      [w.member.id, jst(0)],
    );
    expect(plan["capacity_minutes"]).toBe(240);
    expect(plan["committed_at"]).not.toBeNull();
    expect(plan["closed_at"]).toBeNull();
    expect(plan["tenant_id"]).toBe(w.tenantId);
    expect(await h.audits(w.tenantId, "today.commit")).toBe(1);
    expect(await dataOf(await read(w.member))).toEqual(d);
  });

  it("K2017-API-004 直す（確定した後にもう一度）：選んだ物が入れ替わる・確定の時刻は最初のまま・使える時間を渡さなければ前の値・計画の行は 1 つ・見込みが使える時間を超えたら over true・0 件でも確定できる", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "A", due: jst(0), est: 20 });
    const b = await ticket(w, w.member, { title: "B", due: jst(0), est: 25 });
    const c = await ticket(w, w.member, { title: "C", due: jst(0), est: 40 });
    const first = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b], capacity_minutes: 240 }));
    const second = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, c] }));
    expect(ids(second.items)).toEqual([a, c]);
    expect(ids(second.candidates)).toEqual([b]);
    expect(second.plan["committed_at"]).toBe(first.plan["committed_at"]);
    expect(second.plan["capacity_minutes"]).toBe(240);
    expect(second.plan["estimate_minutes"]).toBe(60);
    expect(await plans(w.member)).toBe(1);
    expect(await h.audits(w.tenantId, "today.commit")).toBe(2);
    const over = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, c], capacity_minutes: 30 }));
    expect(over.plan["capacity_minutes"]).toBe(30);
    expect(over.plan["over"]).toBe(true);
    const none = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [], capacity_minutes: 0 }));
    expect(none.plan["state"]).toBe("committed");
    expect(none.items).toEqual([]);
    expect(none.plan["over"]).toBe(false);
    expect(await picks(w.member, jst(0))).toEqual([]);
  });

  it("K2017-API-005 確定の入力の誤り：422・欄つき・何も書かない（日付が無い・形の違う日付・無い日・31 日より先／選んだ物が無い・並びでない・uuid でない・51 個・重なり／使える時間が負・1441・小数・字／知らない欄）", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const many = Array.from({ length: 51 }, () => randomUUID());
    const cases: [unknown, string][] = [
      [{ ticket_ids: [a] }, "date"],
      [{ date: "12/28", ticket_ids: [a] }, "date"],
      [{ date: "2026-13-40", ticket_ids: [a] }, "date"],
      [{ date: jst(31), ticket_ids: [a] }, "date"],
      [{ date: jst(0) }, "ticket_ids"],
      [{ date: jst(0), ticket_ids: a }, "ticket_ids"],
      [{ date: jst(0), ticket_ids: ["abc"] }, "ticket_ids"],
      [{ date: jst(0), ticket_ids: many }, "ticket_ids"],
      [{ date: jst(0), ticket_ids: [a, a] }, "ticket_ids"],
      [{ date: jst(0), ticket_ids: [a], capacity_minutes: -1 }, "capacity_minutes"],
      [{ date: jst(0), ticket_ids: [a], capacity_minutes: 1441 }, "capacity_minutes"],
      [{ date: jst(0), ticket_ids: [a], capacity_minutes: 1.5 }, "capacity_minutes"],
      [{ date: jst(0), ticket_ids: [a], capacity_minutes: "60" }, "capacity_minutes"],
      [{ date: jst(0), ticket_ids: [a], member_id: w.admin.id }, "member_id"],
    ];
    for (const [body, field] of cases) {
      const r = await commit(w.member, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      const j = await h.json(r);
      expect(j["error"]).toBe("validation_failed");
      expect(JSON.stringify(j["details"]), JSON.stringify(body)).toContain(field);
    }
    expect(await plans(w.member)).toBe(0);
    expect(await h.audits(w.tenantId, "today.commit")).toBe(0);
    // 30 日先までは確定できる（端の値）
    expect((await commit(w.member, { date: jst(30), ticket_ids: [] })).status).toBe(200);
  });

  it("K2017-API-006 確定で選べないチケット：409・E-TODAY-002（error と code だけ・どれが駄目かを答えない）・何も書かない（ほかの人の担当・完了・消した・別の会社・無い id・見えないグループ）", async () => {
    const w = await world();
    const ok = await ticket(w, w.member, { due: jst(0) });
    const others = await ticket(w, w.admin, { due: jst(0) });
    const done = await ticket(w, w.member, { due: jst(0) });
    await complete(done);
    const gone = await ticket(w, w.member, { due: jst(0) });
    await h.f.admin.query("update tickets set deleted_at = now() where id = $1", [gone]);
    const foreign = await ticket(w.other, w.outsider, { due: jst(0), tenantId: w.other.tenantId });
    // 受託開発（営業の子）だけに席が在る人からは、営業のチケットは見えない
    const kid = await h.make({ tenantId: w.tenantId, eg: w.eg }, "kid", "受託開発の人", {
      scope: w.jd,
      groupRole: "member",
    });
    for (const [who, bad] of [
      [w.member, others],
      [w.member, done],
      [w.member, gone],
      [w.member, foreign],
      [w.member, randomUUID()],
      [kid, ok],
    ] as [P, string][]) {
      const r = await commit(who, { date: jst(0), ticket_ids: who === kid ? [bad] : [ok, bad] });
      expect(r.status, bad).toBe(409);
      expect(await h.json(r)).toEqual({ error: "conflict", code: "E-TODAY-002" });
    }
    expect(await plans(w.member)).toBe(0);
    expect(await plans(kid)).toBe(0);
    expect(await h.audits(w.tenantId, "today.commit")).toBe(0);
  });

  it("K2017-API-007 時間：過ぎた日の確定は 409・E-TODAY-001／明日の分は確定でき、今日の計画には触らない／読む日が 31 日より前・30 日より先・形の違う日付は 422／計画の無い過ぎた日は open で候補は空", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const past = await commit(w.member, { date: jst(-1), ticket_ids: [a] });
    expect(past.status).toBe(409);
    expect(await h.json(past)).toEqual({ error: "conflict", code: "E-TODAY-001" });
    expect(await plans(w.member)).toBe(0);
    const tomorrow = await dataOf(await commit(w.member, { date: jst(1), ticket_ids: [a] }));
    expect(tomorrow.date).toBe(jst(1));
    expect(tomorrow.today).toBe(jst(0));
    expect(ids(tomorrow.items)).toEqual([a]);
    const today = await dataOf(await read(w.member));
    expect(today.plan["state"]).toBe("open");
    expect(ids(today.candidates)).toEqual([a]);
    for (const bad of [jst(-32), jst(31), "2026-02-30", "today", ""]) {
      const r = await read(w.member, bad);
      expect(r.status, bad).toBe(422);
      expect(JSON.stringify((await h.json(r))["details"])).toContain("date");
    }
    expect((await read(w.member, jst(-31))).status).toBe(200);
    const old = await dataOf(await read(w.member, jst(-3)));
    expect(old.plan).toEqual(OPEN_PLAN);
    expect(old.candidates).toEqual([]);
  });

  it("K2017-API-008 選んだ後に変わったチケット：完了した物は done true で残り見込みの合計から外れる・直しても完了した物は残る・完了した物を選ぶと 409／消した・担当が替わった物は答えに出ない", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "A", due: jst(0), est: 20 });
    const b = await ticket(w, w.member, { title: "B", due: jst(0), est: 25 });
    const c = await ticket(w, w.member, { title: "C", due: jst(0), est: 40 });
    const x = await ticket(w, w.member, { title: "消す", due: jst(0) });
    const y = await ticket(w, w.member, { title: "担当が替わる", due: jst(0) });
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b, x, y] }));
    await complete(a);
    await h.f.admin.query("update tickets set deleted_at = now() where id = $1", [x]);
    await h.f.admin.query("update tickets set assignee_member_id = $2 where id = $1", [y, w.admin.id]);
    const d = await dataOf(await read(w.member));
    expect(ids(d.items)).toEqual([a, b]);
    expect(d.items[0]).toMatchObject({ id: a, done: true });
    expect(d.plan["estimate_minutes"]).toBe(25);
    const again = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [c] }));
    expect(ids(again.items)).toEqual([a, c]);
    expect(ids(again.candidates)).toEqual([b]);
    const r = await commit(w.member, { date: jst(0), ticket_ids: [a, c] });
    expect(r.status).toBe(409);
    expect((await h.json(r))["code"]).toBe("E-TODAY-002");
  });

  it("K2017-API-009 締める：200・state closed・残りは渡した先（渡さない物は明日へ）・完了した物は moved null・候補は空・持ち越しの記録と証跡 1 つ・明日の候補の先頭に持ち越しが出る", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "終える" });
    const b = await ticket(w, w.member, { title: "外す" });
    const c = await ticket(w, w.member, { title: "明日へ" });
    const due = await ticket(w, w.member, { title: "明日が期限", due: jst(1) });
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b, c] }));
    await complete(a);
    const d = await dataOf(await close(w.member, { date: jst(0), moves: [{ ticket_id: b, to: "drop" }] }));
    expect(d.plan["state"]).toBe("closed");
    expect(new Date(String(d.plan["closed_at"])).toISOString()).toBe(d.plan["closed_at"]);
    expect(d.items.map((x) => [x["id"], x["done"], x["moved"]])).toEqual([
      [a, true, null],
      [b, false, "drop"],
      [c, false, "tomorrow"],
    ]);
    expect(d.candidates).toEqual([]);
    const carry = (
      await h.one<{ carry_over: Row }>("select carry_over from daily_plans where member_id = $1 and plan_date = $2", [
        w.member.id,
        jst(0),
      ])
    ).carry_over;
    expect(carry).toEqual({ tomorrow: [c], dropped: [b] });
    expect(await h.audits(w.tenantId, "today.close")).toBe(1);
    expect(await dataOf(await read(w.member))).toEqual(d);
    const next = await dataOf(await read(w.member, jst(1)));
    expect(ids(next.candidates)).toEqual([c, due]);
    expect(next.candidates.map((x) => x["reason"])).toEqual(["carry", "due"]);
  });

  it("K2017-API-010 締められない状態：確定していない日・先の日は 409・E-TODAY-004／締めた後の締め・確定は 409・E-TODAY-003／残りに無いチケット（完了・選んでいない・無い id）を渡すと 409・E-TODAY-002。どれも何も変わらない", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { title: "終える" });
    const b = await ticket(w, w.member, { title: "残る" });
    const c = await ticket(w, w.member, { title: "選ばない" });
    const none = await close(w.member, { date: jst(0) });
    expect(none.status).toBe(409);
    expect(await h.json(none)).toEqual({ error: "conflict", code: "E-TODAY-004" });
    await dataOf(await commit(w.member, { date: jst(1), ticket_ids: [b] }));
    const future = await close(w.member, { date: jst(1) });
    expect(future.status).toBe(409);
    expect((await h.json(future))["code"]).toBe("E-TODAY-004");
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b] }));
    await complete(a);
    for (const bad of [a, c, randomUUID()]) {
      const r = await close(w.member, { date: jst(0), moves: [{ ticket_id: bad, to: "drop" }] });
      expect(r.status, bad).toBe(409);
      expect(await h.json(r)).toEqual({ error: "conflict", code: "E-TODAY-002" });
    }
    expect((await dataOf(await read(w.member))).plan["state"]).toBe("committed");
    expect(await h.audits(w.tenantId, "today.close")).toBe(0);
    await dataOf(await close(w.member, { date: jst(0) }));
    const twice = await close(w.member, { date: jst(0) });
    expect(twice.status).toBe(409);
    expect(await h.json(twice)).toEqual({ error: "conflict", code: "E-TODAY-003" });
    const late = await commit(w.member, { date: jst(0), ticket_ids: [b, c] });
    expect(late.status).toBe(409);
    expect((await h.json(late))["code"]).toBe("E-TODAY-003");
    expect(await h.audits(w.tenantId, "today.close")).toBe(1);
    expect((await picks(w.member, jst(0))).map((x) => x.ticket_id)).toEqual([a, b]);
  });

  it("K2017-API-011 締めの入力の誤り：422・欄つき・何も変わらない（日付が無い・形の違う日付／moves が並びでない・51 個・行き先が tomorrow と drop のほか・uuid でない・同じチケットが 2 回／知らない欄）", async () => {
    const w = await world();
    const a = await ticket(w, w.member);
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a] }));
    const many = Array.from({ length: 51 }, () => ({ ticket_id: randomUUID(), to: "drop" }));
    const cases: [unknown, string][] = [
      [{}, "date"],
      [{ date: "2026/12/28" }, "date"],
      [{ date: jst(0), moves: { ticket_id: a, to: "drop" } }, "moves"],
      [{ date: jst(0), moves: many }, "moves"],
      [{ date: jst(0), moves: [{ ticket_id: a, to: "later" }] }, "moves"],
      [{ date: jst(0), moves: [{ ticket_id: "abc", to: "drop" }] }, "moves"],
      [{ date: jst(0), moves: [{ ticket_id: a }] }, "moves"],
      [
        {
          date: jst(0),
          moves: [
            { ticket_id: a, to: "drop" },
            { ticket_id: a, to: "tomorrow" },
          ],
        },
        "moves",
      ],
      [{ date: jst(0), force: true }, "force"],
    ];
    for (const [body, field] of cases) {
      const r = await close(w.member, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect(JSON.stringify((await h.json(r))["details"]), JSON.stringify(body)).toContain(field);
    }
    expect((await dataOf(await read(w.member))).plan["state"]).toBe("committed");
  });

  it("K2017-API-012 守り：計画は本人の分だけ（同じ会社のほかの人・別の会社の人からは見えず、書いても混ざらない）。閲覧のみの人も自分の分は使える。ログインなしは 3 つの口とも 401", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const mine = await ticket(w, w.admin, { due: jst(0) });
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a], capacity_minutes: 120 }));
    const admin = await dataOf(await read(w.admin));
    expect(admin.plan).toEqual(OPEN_PLAN);
    expect(ids(admin.candidates)).toEqual([mine]);
    await dataOf(await commit(w.admin, { date: jst(0), ticket_ids: [mine] }));
    expect(ids((await dataOf(await read(w.member))).items)).toEqual([a]);
    const out = await dataOf(await read(w.outsider));
    expect(out.plan).toEqual(OPEN_PLAN);
    expect(out.candidates).toEqual([]);
    const viewer = await h.make({ tenantId: w.tenantId, eg: w.eg }, "viewer", "閲覧のみの人", { role: "viewer" });
    expect((await commit(viewer, { date: jst(0), ticket_ids: [] })).status).toBe(200);
    expect((await close(viewer, { date: jst(0) })).status).toBe(200);
    const anon = { authorization: "" };
    expect((await read(w.member, undefined, anon)).status).toBe(401);
    expect((await commit(w.member, { date: jst(0), ticket_ids: [a] }, anon)).status).toBe(401);
    expect((await close(w.member, { date: jst(0) }, anon)).status).toBe(401);
    expect((await picks(w.member, jst(0))).map((x) => x.ticket_id)).toEqual([a]);
  });

  it("K2017-API-013 失敗：DB が落ちたら 3 つの口とも 503・E-PAGE-003（data を返さない）。証跡を書く所で落ちた確定・締めは 503 で、計画も選んだ行も前のまま（1 つの取引）", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const b = await ticket(w, w.member, { due: jst(0) });
    await h.breakPool([...OPS], async () => {
      for (const r of [
        await read(w.member),
        await commit(w.member, { date: jst(0), ticket_ids: [a] }),
        await close(w.member, { date: jst(0) }),
      ]) {
        expect(r.status).toBe(503);
        const j = await h.json(r);
        expect(j["code"]).toBe("E-PAGE-003");
        expect(j["data"]).toBeUndefined();
      }
    });
    await h.breakOn("audit_events", w.tenantId, "insert", async () => {
      const r = await commit(w.member, { date: jst(0), ticket_ids: [a] });
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    });
    expect(await plans(w.member)).toBe(0);
    await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a] }));
    await h.breakOn("audit_events", w.tenantId, "insert", async () => {
      expect((await commit(w.member, { date: jst(0), ticket_ids: [b] })).status).toBe(503);
      expect((await close(w.member, { date: jst(0) })).status).toBe(503);
    });
    const d = await dataOf(await read(w.member));
    expect(d.plan["state"]).toBe("committed");
    expect(ids(d.items)).toEqual([a]);
  });

  it("K2017-API-014 上限：1 分あたりの上限を超えた確定は 429・retry_after_sec が付き、計画は 2 回目のまま", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const b = await ticket(w, w.member, { due: jst(0) });
    h.limits["commitMyToday"] = 2;
    try {
      expect((await commit(w.member, { date: jst(0), ticket_ids: [a] })).status).toBe(200);
      expect((await commit(w.member, { date: jst(0), ticket_ids: [b] })).status).toBe(200);
      const r = await commit(w.member, { date: jst(0), ticket_ids: [a, b] });
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limits["commitMyToday"] = 10_000;
    }
    expect((await picks(w.member, jst(0))).map((x) => x.ticket_id)).toEqual([b]);
  });

  it("K2017-API-015 操作の揺れ：同じ確定を 2 回送っても行は増えない。2 本を同時に送るとどちらも 200 で、計画は 1 行・選んだ行はどちらか片方の並びがそのまま残る（番号は 1 から 1 つずつ）", async () => {
    const w = await world();
    const a = await ticket(w, w.member, { due: jst(0) });
    const b = await ticket(w, w.member, { due: jst(0) });
    const c = await ticket(w, w.member, { due: jst(0) });
    const one = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b] }));
    const two = await dataOf(await commit(w.member, { date: jst(0), ticket_ids: [a, b] }));
    expect(two).toEqual(one);
    expect((await picks(w.member, jst(0))).length).toBe(2);
    const [x, y] = await Promise.all([
      commit(w.member, { date: jst(0), ticket_ids: [c, a] }),
      commit(w.member, { date: jst(0), ticket_ids: [b] }),
    ]);
    expect(x.status).toBe(200);
    expect(y.status).toBe(200);
    expect(await plans(w.member)).toBe(1);
    const left = await picks(w.member, jst(0));
    expect([
      JSON.stringify([
        { ticket_id: c, position: 1 },
        { ticket_id: a, position: 2 },
      ]),
      JSON.stringify([{ ticket_id: b, position: 1 }]),
    ]).toContain(JSON.stringify(left));
  });

  it("K2017-API-016 候補の上限：候補が 51 本あるときは 50 本だけ返し more が true（並びは 期限切れ → 今日が期限 のまま）", async () => {
    const w = await world();
    for (let i = 0; i < 51; i += 1) await ticket(w, w.member, { title: `今日が期限 ${i}`, due: jst(0) });
    const late = await ticket(w, w.member, { title: "期限切れ", due: jst(-1) });
    const d = await dataOf(await read(w.member));
    expect(d.candidates.length).toBe(50);
    expect(d.more).toBe(true);
    expect(d.candidates[0]!["id"]).toBe(late);
  });
});
