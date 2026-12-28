// K-2054「仮説と施策（/hypotheses・A27）の口」の試験（本物の Postgres・本物の口の入口）。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
//   役：高本＝会社の管理者・佐藤＝g1（営業）の長・田中＝g1 の担当者・閲覧のみ・依頼する人・経理の人（g2）・別の会社の管理者
import { describe, expect, it } from "vitest";
import type { Person } from "../fixture.js";
import { W, codeOf, f, fieldsOf, json, one, type J } from "./ledger-records.harness.js";
import {
  BAD_GOAL,
  BAD_OWNER,
  NOBODY_ID,
  STALE,
  STATE,
  addMeasure,
  addResult,
  addTicket,
  askIdeas,
  auditCount,
  createHyp,
  got,
  hypCount,
  hypRow,
  hypTickets,
  listHyps,
  madeOf,
  patchHyp,
  patchMeasure,
  seedGoal,
  setStatus,
  setupHypotheses,
} from "./hypotheses.harness.js";

setupHypotheses();

const KEYS = [
  "adopted_at",
  "baseline",
  "can_edit",
  "created_at",
  "created_by",
  "goal_id",
  "id",
  "judge_on",
  "judged_at",
  "learned",
  "measures",
  "metric",
  "mine",
  "need",
  "owner",
  "reason",
  "results",
  "source",
  "status",
  "target",
  "title",
  "unit",
  "version",
];
const itemsOf = (board: J): J[] => board["items"] as J[];
const measuresOf = (h: J): J[] => h["measures"] as J[];
const resultsOf = (h: J): J[] => h["results"] as J[];
/** 佐藤（g1 の長）が、新しい目標に仮説を 1 つ足す */
async function fresh(body: J = {}): Promise<{ goal: string; hyp: J; id: string }> {
  const goal = await seedGoal(`受注 ${Math.random().toString(36).slice(2, 7)}`);
  const hyp = await got(
    await createHyp(W.manager, { goal_id: goal, title: "一覧を最初に見せると返信が増える", ...body }),
    201,
  );
  return { goal, hyp, id: String(hyp["id"]) };
}
const adopt = async (id: string, version = 1): Promise<J> =>
  got(await setStatus(W.manager, id, { version, action: "adopt" }));

describe("K-2054 仮説と施策の口", () => {
  it("K2054-API-001 0 件：目標も仮説も無い会社では、空の並びだけを返す（仮の値を出さない）", async () => {
    const board = await got(await listHyps(W.outsider));
    expect(Object.keys(board).sort()).toEqual(["goals", "ideas", "items", "people", "today"]);
    expect([board["goals"], board["items"], board["ideas"]]).toEqual([[], [], []]);
    expect((board["people"] as J[]).map((p) => p["id"])).toContain(W.outsider.id);
  });

  it("K2054-API-002 役：担当者・閲覧のみ・依頼する人・別のグループの担当者は読む・足す・頼むのどれも 403、ログインなしは 401。何も書かれない", async () => {
    const goal = await seedGoal("役を見る目標");
    for (const who of [W.mate, W.viewer, W.guest, W.other]) {
      for (const r of [
        await listHyps(who),
        await createHyp(who, { goal_id: goal, title: "足せない" }),
        await askIdeas(who, { goal_id: goal }),
      ]) {
        expect(r.status, who.id).toBe(403);
        expect(await codeOf(r)).toBe("FORBIDDEN");
      }
    }
    expect((await listHyps(null)).status).toBe(401);
    expect(await hypCount(goal)).toBe(0);
  });

  it("K2054-API-003 足す：候補として置き、担当の初めは足した本人、題の前後の空白は落とす。一緒に渡した施策も入り、証跡が 1 行残る。手順はまだチケットにならない", async () => {
    const goal = await seedGoal("受注を増やす");
    const r = await createHyp(W.manager, {
      goal_id: goal,
      title: "  一覧を最初に見せると返信が増える ",
      need: "提案の返信が遅い",
      reason: "",
      metric: "返信率",
      unit: "%",
      baseline: 10,
      target: 20,
      judge_on: "2027-01-31",
      measure: {
        title: "提案の 1 枚目を替える",
        budget_yen: 50_000,
        starts_on: "2027-01-05",
        ends_on: "2027-01-20",
        steps: ["1 枚目を作る"],
      },
    });
    const h = await got(r, 201);
    expect(Object.keys(h).sort()).toEqual(KEYS);
    expect(h).toMatchObject({
      goal_id: goal,
      title: "一覧を最初に見せると返信が増える",
      need: "提案の返信が遅い",
      reason: null,
      status: "candidate",
      source: "person",
      baseline: 10,
      target: 20,
      judge_on: "2027-01-31",
      mine: true,
      can_edit: true,
      version: 1,
      adopted_at: null,
      results: [],
    });
    expect((h["owner"] as J)["id"]).toBe(W.manager.id);
    expect(measuresOf(h)).toHaveLength(1);
    expect(measuresOf(h)[0]).toMatchObject({
      title: "提案の 1 枚目を替える",
      budget_yen: 50_000,
      cost_yen: null,
      minutes: null,
      draft_steps: ["1 枚目を作る"],
      tickets: [],
    });
    expect(await auditCount("hypotheses.create", String(h["id"]))).toBe(1);
    expect(await hypTickets(String(h["id"]))).toEqual([]);
    expect(itemsOf(await got(await listHyps(W.manager))).find((x) => x["id"] === h["id"])).toEqual(h);
  });

  it("K2054-API-004 入力の誤り：形・長さ・暦に無い日・金額・知らない欄は 422 と欄の名前。1 件も書かれない", async () => {
    const goal = await seedGoal("入力を見る目標");
    const ok = { goal_id: goal, title: "よい題" };
    const cases: readonly (readonly [J, string])[] = [
      [{ title: "目標なし" }, "goal_id"],
      [{ ...ok, title: "   " }, "title"],
      [{ ...ok, title: "あ".repeat(201) }, "title"],
      [{ ...ok, title: "改行\nあり" }, "title"],
      [{ ...ok, goal_id: "x" }, "goal_id"],
      [{ ...ok, judge_on: "2027-02-30" }, "judge_on"],
      [{ ...ok, target: "20" }, "target"],
      [{ ...ok, reason: "あ".repeat(2001) }, "reason"],
      [{ ...ok, status: "worked" }, "status"],
      [{ ...ok, measure: { title: "" } }, "measure.title"],
      [{ ...ok, measure: { title: "施策", budget_yen: -1 } }, "measure.budget_yen"],
      [{ ...ok, measure: { title: "施策", starts_on: "2027-01-10", ends_on: "2027-01-09" } }, "measure.ends_on"],
      [{ ...ok, measure: { title: "施策", steps: [""] } }, "measure.steps"],
      [{ ...ok, measure: { title: "施策", extra: 1 } }, "measure.extra"],
    ];
    for (const [body, field] of cases) {
      const r = await createHyp(W.manager, body);
      expect(r.status, field).toBe(422);
      expect(fieldsOf(await json(r)), JSON.stringify(body).slice(0, 80)).toContain(field);
    }
    expect(await hypCount(goal)).toBe(0);
  });

  it("K2054-API-005 つなげない目標と担当：見えない目標・別の会社の目標・終えた目標・無い目標は E-HYP-006、会社に居ない人は E-HYP-007（在るかを漏らさない同じ答え）", async () => {
    const hidden = await seedGoal("経営だけの目標", { scope: W.root });
    const theirs = await seedGoal("別の会社の目標", { tenant: W.tenantB, scope: W.dealsB.scope });
    const ended = await seedGoal("終えた目標", { ended: true });
    const answers: J[] = [];
    for (const goal_id of [hidden, theirs, ended, NOBODY_ID]) {
      const r = await createHyp(W.manager, { goal_id, title: "つなげない" });
      expect(r.status).toBe(422);
      answers.push(await json(r));
    }
    expect(JSON.stringify(answers[0])).toContain(BAD_GOAL);
    for (const a of answers.slice(1)) expect(a).toEqual(answers[0]);
    const goal = await seedGoal("担当を見る目標");
    const r = await createHyp(W.manager, { goal_id: goal, title: "担当が居ない", owner_id: W.outsider.id });
    expect(r.status).toBe(422);
    expect(JSON.stringify(await json(r))).toContain(BAD_OWNER);
    expect(await hypCount(goal)).toBe(0);
  });

  it("K2054-API-006 見える範囲：グループの長には見える目標の仮説だけ。別の会社には 1 件も出ず、id を指しても 404", async () => {
    const hidden = await seedGoal("経営だけの目標 2", { scope: W.root });
    const secret = await got(await createHyp(W.admin, { goal_id: hidden, title: "経営だけの仮説" }), 201);
    const { id } = await fresh();
    const mine = JSON.stringify(await got(await listHyps(W.manager)));
    expect(mine).toContain(id);
    expect(mine).not.toContain("経営だけの仮説");
    expect(JSON.stringify(await got(await listHyps(W.admin)))).toContain("経営だけの仮説");
    expect(itemsOf(await got(await listHyps(W.outsider)))).toEqual([]);
    for (const [who, target] of [
      [W.manager, String(secret["id"])],
      [W.outsider, id],
      [W.manager, NOBODY_ID],
    ] as const) {
      const r = await patchHyp(who, target, { version: 1, title: "書き換え" });
      expect(r.status).toBe(404);
      expect(Object.keys(await json(r)).sort()).toEqual(["code", "error"]);
    }
    expect((await hypRow(id)).version).toBe(1);
  });

  it("K2054-API-007 直す：渡した欄だけが変わり版が 1 つ進む。古い版は E-HYP-001、変える欄なしは 422、見えるが直せない仮説は 403", async () => {
    const { id } = await fresh({ need: "元の課題", metric: "返信率" });
    const h = await got(await patchHyp(W.manager, id, { version: 1, title: "直した題", learned: "学び" }));
    expect(h).toMatchObject({ title: "直した題", learned: "学び", need: "元の課題", metric: "返信率", version: 2 });
    const stale = await patchHyp(W.manager, id, { version: 1, title: "古い版" });
    expect([stale.status, await codeOf(stale)]).toEqual([409, STALE]);
    const none = await patchHyp(W.manager, id, { version: 2 });
    expect(none.status).toBe(422);
    expect(fieldsOf(await json(none))).toContain("version");
    const open = await seedGoal("全員に見せる会社の目標", { scope: W.root, showTo: "all" });
    const top = await got(await createHyp(W.admin, { goal_id: open, title: "会社の仮説" }), 201);
    const seen = itemsOf(await got(await listHyps(W.manager))).find((x) => x["id"] === top["id"]);
    expect(seen?.["can_edit"]).toBe(false);
    expect((await patchHyp(W.manager, String(top["id"]), { version: 1, title: "直せない" })).status).toBe(403);
    expect((await hypRow(String(top["id"]))).statement).toBe("会社の仮説");
  });

  it("K2054-API-008 採る：試しているになり、手順が 1 つずつチケットになる（目標の印・期限・担当つき）。もう一度採るのは E-HYP-002", async () => {
    const { id, goal } = await fresh({
      measure: { title: "1 枚目を替える", ends_on: "2027-01-20", owner_id: W.mate.id, steps: ["a 作る", "b 送る"] },
    });
    const r = await setStatus(W.manager, id, { version: 1, action: "adopt" });
    const h = await got(r);
    expect(h).toMatchObject({ status: "running", version: 2 });
    expect(h["adopted_at"]).toEqual(expect.any(String));
    expect(measuresOf(h)[0]!["draft_steps"]).toEqual([]);
    const tickets = await hypTickets(id);
    expect((await madeOf(r)).sort()).toEqual(tickets.map((t) => t.id).sort());
    expect(tickets.map((t) => [t.title, t.goal, t.due, t.assignee])).toEqual([
      ["a 作る", goal, "2027-01-20", W.mate.id],
      ["b 送る", goal, "2027-01-20", W.mate.id],
    ]);
    const again = await setStatus(W.manager, id, { version: 2, action: "adopt" });
    expect([again.status, await codeOf(again)]).toEqual([409, STATE]);
    expect(await hypTickets(id)).toHaveLength(2);
  });

  it("K2054-API-009 同時：同じ版で 2 本が採ると、通るのは 1 本だけ（もう 1 本は E-HYP-001）。チケットは 1 回分", async () => {
    const { id } = await fresh({ measure: { title: "施策", steps: ["1 つだけ"] } });
    const both = await Promise.all([1, 2].map(() => setStatus(W.manager, id, { version: 1, action: "adopt" })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await codeOf(both.find((r) => r.status === 409)!)).toBe(STALE);
    expect(await hypTickets(id)).toHaveLength(1);
    expect((await hypRow(id)).version).toBe(2);
  });

  it("K2054-API-010 落とす・戻す：落としても消えず、候補は候補に、採った物は試しているに戻る。戻してもチケットは作り直さない", async () => {
    const { id } = await fresh({ measure: { title: "施策", steps: ["手順"] } });
    expect((await got(await setStatus(W.manager, id, { version: 1, action: "drop" })))["status"]).toBe("dropped");
    expect(itemsOf(await got(await listHyps(W.manager))).some((x) => x["id"] === id)).toBe(true);
    const blocked = await addMeasure(W.manager, id, { title: "やめた物には足せない" });
    expect([blocked.status, await codeOf(blocked)]).toEqual([409, STATE]);
    expect((await got(await setStatus(W.manager, id, { version: 2, action: "reopen" })))["status"]).toBe("candidate");
    await adopt(id, 3);
    await got(await setStatus(W.manager, id, { version: 4, action: "drop" }));
    expect((await got(await setStatus(W.manager, id, { version: 5, action: "reopen" })))["status"]).toBe("running");
    expect(await hypTickets(id)).toHaveLength(1);
    expect((await setStatus(W.manager, id, { version: 6, action: "erase" })).status).toBe(422);
  });

  it("K2054-API-011 効いたかを残す：効き目は DB が道のりから数える（はみ出しは ±100・数が足りなければ null）。前の判定は残り、目標の数を直すと数え直す", async () => {
    const { id } = await fresh({ metric: "返信率", baseline: 10, target: 20 });
    const early = await addResult(W.manager, id, { version: 1, verdict: "worked", value: 15 });
    expect([early.status, await codeOf(early)]).toEqual([409, STATE]);
    await adopt(id);
    const first = await got(
      await addResult(W.manager, id, {
        version: 2,
        verdict: "unknown",
        value: 15,
        confidence: "low",
        sample_size: 12,
        note: "もう少し見る",
        next_judge_on: "2027-02-28",
      }),
      201,
    );
    expect(first).toMatchObject({ status: "unknown", version: 3, learned: "もう少し見る", judge_on: "2027-02-28" });
    expect(resultsOf(first)[0]).toMatchObject({ value: 15, effect: 50, confidence: "low", sample_size: 12 });
    const second = await got(await addResult(W.manager, id, { version: 3, verdict: "failed", value: -100 }), 201);
    expect(second).toMatchObject({ status: "failed", learned: "もう少し見る" });
    expect(resultsOf(second).map((v) => [v["verdict"], v["effect"]])).toEqual([
      ["failed", -100],
      ["unknown", 50],
    ]);
    const fixed = await got(await patchHyp(W.manager, id, { version: 4, target: 15 }));
    expect(resultsOf(fixed).map((v) => v["effect"])).toEqual([-100, 100]);
    const bare = await fresh();
    await adopt(bare.id);
    const none = await got(await addResult(W.manager, bare.id, { version: 2, verdict: "worked" }), 201);
    expect(resultsOf(none)[0]).toMatchObject({ value: null, effect: null });
    const sent = await addResult(W.manager, bare.id, { version: 3, verdict: "worked", effect: 99 });
    expect(sent.status).toBe(422);
    expect(fieldsOf(await json(sent))).toContain("effect");
  });

  it("K2054-API-012 施策：予算・使ったお金・期間・担当を足す・直す。始まりより前の終わりは 422、古い版は E-HYP-001。採った後に足した施策の手順はその場でチケットになる", async () => {
    const { id } = await fresh();
    const one1 = measuresOf(
      await got(await addMeasure(W.manager, id, { title: "広告", budget_yen: 80_000, starts_on: "2027-01-10" }), 201),
    )[0]!;
    expect(one1).toMatchObject({
      title: "広告",
      budget_yen: 80_000,
      cost_yen: null,
      starts_on: "2027-01-10",
      version: 1,
    });
    expect((one1["owner"] as J)["id"]).toBe(W.manager.id);
    const mid = String(one1["id"]);
    const spent = measuresOf(
      await got(await patchMeasure(W.manager, mid, { version: 1, cost_yen: 61_200, owner_id: W.mate.id })),
    )[0]!;
    expect(spent).toMatchObject({ title: "広告", budget_yen: 80_000, cost_yen: 61_200, version: 2 });
    expect((spent["owner"] as J)["id"]).toBe(W.mate.id);
    const back = await patchMeasure(W.manager, mid, { version: 2, ends_on: "2027-01-09" });
    expect(back.status).toBe(422);
    expect(fieldsOf(await json(back))).toContain("ends_on");
    const stale = await patchMeasure(W.manager, mid, { version: 1, cost_yen: 1 });
    expect([stale.status, await codeOf(stale)]).toEqual([409, STALE]);
    expect((await patchMeasure(W.outsider, mid, { version: 2, cost_yen: 1 })).status).toBe(404);
    expect((await patchMeasure(W.mate, mid, { version: 2, cost_yen: 1 })).status).toBe(403);
    await adopt(id);
    await got(await addMeasure(W.manager, id, { title: "後から足す", steps: ["すぐ作る"] }), 201);
    expect((await hypTickets(id)).map((t) => t.title)).toEqual(["すぐ作る"]);
    expect((await one<{ cost: string }>("select cost_yen as cost from measures where id = $1", [mid])).cost).toBe(
      "61200",
    );
  });

  it("K2054-API-013 施策にチケットを足す：採る前は E-HYP-002。採った後は期限と担当つきで 1 件でき、目標の印が付く。別の会社の人は E-HYP-007・別の会社からは 404", async () => {
    const { id, goal, hyp } = await fresh({ measure: { title: "施策" } });
    const mid = String(measuresOf(hyp)[0]!["id"]);
    const early = await addTicket(W.manager, mid, { title: "まだ早い" });
    expect([early.status, await codeOf(early)]).toEqual([409, STATE]);
    await adopt(id);
    const r = await addTicket(W.manager, mid, { title: "数を取る", assignee_id: W.mate.id, due_on: "2027-01-31" });
    const h = await got(r, 201);
    expect(await madeOf(r)).toHaveLength(1);
    expect(measuresOf(h)[0]!["tickets"]).toEqual([
      expect.objectContaining({ title: "数を取る", due_on: "2027-01-31", done: false }),
    ]);
    expect((await hypTickets(id)).map((t) => [t.goal, t.assignee])).toEqual([[goal, W.mate.id]]);
    const bad = await addTicket(W.manager, mid, { title: "居ない人", assignee_id: W.outsider.id });
    expect(bad.status).toBe(422);
    const said = await json(bad);
    expect(fieldsOf(said)).toContain("assignee_id");
    expect(JSON.stringify(said)).toContain(BAD_OWNER);
    expect((await addTicket(W.outsider, mid, { title: "よその会社" })).status).toBe(404);
    expect(await hypTickets(id)).toHaveLength(1);
  });

  it("K2054-API-014 目標を替える：施策のグループと、できているチケットの目標の印も一緒に替わる", async () => {
    const { id } = await fresh({ measure: { title: "施策", steps: ["手順"] } });
    await adopt(id);
    const to = await seedGoal("替えた先の目標");
    expect(await got(await patchHyp(W.manager, id, { version: 2, goal_id: to }))).toMatchObject({
      goal_id: to,
      version: 3,
    });
    expect((await hypTickets(id)).map((t) => t.goal)).toEqual([to]);
  });

  it("K2054-API-015 DB の関数が使えない時は 503 と E-PAGE-003。仮説は残らない", async () => {
    const goal = await seedGoal("落ちる目標");
    await f.admin.query(
      "create or replace function public.k2054_break() returns trigger language plpgsql as $$ begin raise exception 'k2054 試験が起こした失敗'; end $$",
    );
    await f.admin.query(
      `create trigger k2054_break before insert on hypotheses for each row when (new.goal_id = '${goal}'::uuid) execute function public.k2054_break()`,
    );
    try {
      const r = await createHyp(W.manager, { goal_id: goal, title: "残らない" });
      expect([r.status, await codeOf(r)]).toEqual([503, "E-PAGE-003"]);
      expect(await hypCount(goal)).toBe(0);
    } finally {
      await f.admin.query("drop trigger if exists k2054_break on hypotheses");
    }
  });

  it("K2054-API-016 書く口の役と相手：担当者は 403・別の会社の人と無い id は 404・同じ版の古い判定は E-HYP-001・形の誤りは 422。何も変わらない", async () => {
    const { id, hyp } = await fresh({ measure: { title: "施策" } });
    const mid = String(measuresOf(hyp)[0]!["id"]);
    await adopt(id);
    const tries = [
      (who: Person, to: string) => setStatus(who, to, { version: 2, action: "drop" }),
      (who: Person, to: string) => addResult(who, to, { version: 2, verdict: "worked" }),
      (who: Person, to: string) => addMeasure(who, to, { title: "足せない" }),
    ];
    for (const run of tries) {
      expect((await run(W.mate, id)).status).toBe(403);
      expect((await run(W.outsider, id)).status).toBe(404);
      expect((await run(W.manager, NOBODY_ID)).status).toBe(404);
    }
    expect((await addTicket(W.mate, mid, { title: "足せない" })).status).toBe(403);
    const old = await addResult(W.manager, id, { version: 1, verdict: "worked" });
    expect([old.status, await codeOf(old)]).toEqual([409, STALE]);
    for (const [body, field] of [
      [{ title: "" }, "title"],
      [{ title: "施策", budget_yen: 1.5 }, "budget_yen"],
      [{ title: "施策", steps: ["あ".repeat(201)] }, "steps"],
    ] as const) {
      const r = await addMeasure(W.manager, id, body);
      expect(r.status, field).toBe(422);
      expect(fieldsOf(await json(r))).toContain(field);
    }
    expect(await hypRow(id)).toMatchObject({ status: "running", version: 2 });
    expect(await hypTickets(id)).toEqual([]);
  });

  it("K2054-API-017 混んだ時と二重の送り：同時に 50 本（一覧 25・別々の仮説の直し 25）でも全部 200。同じ冪等の鍵で同時に 5 本足しても、できる仮説は 1 つ", async () => {
    const goal = await seedGoal("混んだ時の目標");
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) {
      const made = await got(await createHyp(W.manager, { goal_id: goal, title: `仮説 ${i}` }), 201);
      ids.push(String(made["id"]));
    }
    const rs = await Promise.all(
      ids.flatMap((id, i) => [listHyps(W.manager), patchHyp(W.manager, id, { version: 1, title: `直した ${i}` })]),
    );
    expect(rs.map((r) => r.status)).toEqual(Array.from({ length: 50 }, () => 200));
    const once = await seedGoal("二重に押した目標");
    const headers = { ...W.manager.auth, "idempotency-key": `k2054-017-${once}` };
    const five = await Promise.all(
      Array.from({ length: 5 }, () =>
        f.req("POST", "/hypotheses", { body: { goal_id: once, title: "二重に押した" }, headers }),
      ),
    );
    expect(five.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await hypCount(once)).toBe(1);
  });

  it("K2054-API-018 役を外された直後：前は読めて直せたグループの長が、長でなくなった次の 1 回から読む・足す・直す・採るのどれも 403 で、何も変わらない", async () => {
    const { id, goal } = await fresh();
    const role = (r: string) =>
      f.admin.query(
        "update scope_memberships set role = $3 where tenant_id = $1 and member_id = $2 and deleted_at is null",
        [W.tenantId, W.manager.id, r],
      );
    await role("member");
    try {
      for (const r of [
        await listHyps(W.manager),
        await createHyp(W.manager, { goal_id: goal, title: "足せない" }),
        await patchHyp(W.manager, id, { version: 1, title: "直せない" }),
        await setStatus(W.manager, id, { version: 1, action: "adopt" }),
      ])
        expect(r.status).toBe(403);
      expect(await hypCount(goal)).toBe(1);
      expect(await hypRow(id)).toMatchObject({ status: "candidate", version: 1 });
      expect(await hypTickets(id)).toEqual([]);
    } finally {
      await role("manager");
    }
  });
});
