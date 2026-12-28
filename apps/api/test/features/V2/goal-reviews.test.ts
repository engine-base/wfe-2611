// K-2054「自分の目標（/my-progress・A25）・ふりかえり（/review・A26）の口」の試験。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
//   期間は DB の時計から先月・今月・来月を数えて置く（実行した日に依らない）。目標と実績は DB に直に置く（作る口は K-2053）
import { beforeAll, describe, expect, it } from "vitest";
import { guestGroup, guestIn, pc, unplug } from "./ledger-records-ai.harness.js";
import { W, codeOf, f, fieldsOf, json, seedRecord, type J } from "./ledger-records.harness.js";
import {
  BUSY,
  NO_DATA,
  NO_PC,
  STALE,
  addResult,
  addMeasure,
  addTicket,
  askReading,
  createHyp,
  days,
  getReview,
  got,
  land,
  myProgress,
  noteOf,
  putShares,
  seedGoal,
  setStatus,
  setupHypotheses,
  type Days,
} from "./hypotheses.harness.js";

setupHypotheses();

let D: Days;
/** 先月に終わった目標（達成・未達・記録なし・田中の目標）と、期の目標の下の月ごとのゴール */
let G: Record<"met" | "none" | "mate" | "term" | "prev" | "cur" | "next" | "late" | "lateCur", string>;
beforeAll(async () => {
  D = await days();
  const last = { from: D.prevFrom, to: D.prevTo };
  const met = await seedGoal("達成した目標", { ...last, target: 10, entries: [[D.prevTo, 12]] });
  const none = await seedGoal("記録の無い目標", { ...last, target: 5 });
  const mate = await seedGoal("田中の目標", { ...last, target: 4, owner: W.mate, entries: [[D.prevFrom, 4]] });
  const term = await seedGoal("期の目標", { from: D.prevFrom, to: D.nextTo, target: 300 });
  const under = { parent: term, target: 100 };
  const prev = await seedGoal("先月のゴール", { ...under, ...last, entries: [[D.prevTo, 70]] });
  const cur = await seedGoal("今月のゴール", { ...under, from: D.curFrom, to: D.curTo, entries: [[D.today, 130]] });
  const next = await seedGoal("来月のゴール", { ...under, from: D.nextFrom, to: D.nextTo });
  const late = await seedGoal("遅れた期の目標", { from: D.curFrom, to: D.nextTo, target: 200 });
  const lateCur = await seedGoal("遅れた今月のゴール", { parent: late, target: 100, from: D.curFrom, to: D.curTo });
  G = { met, none, mate, term, prev, cur, next, late, lateCur };
});

const periodOf = (r: J, key: string): J | undefined => (r["periods"] as J[]).find((p) => p["key"] === key);
const rowsIn = (p: J | undefined): J[] => (p?.["rows"] as J[] | undefined) ?? [];
const rowOn = (p: J | undefined, goal: string): J | undefined => rowsIn(p).find((r) => r["goal_id"] === goal);
const setAll = (o: Partial<Record<"monthly" | "quarterly" | "carry", J>>): J[] =>
  (["monthly", "quarterly", "carry"] as const).map((key) => ({
    key,
    manager: true,
    member: false,
    viewer: false,
    ...o[key],
  }));
const versionNow = async (): Promise<number> =>
  ((await got(await getReview(W.admin)))["shares"] as J)["version"] as number;

describe("K-2054 自分の目標の口", () => {
  it("K2054-API-031 自分の目標：見える目標の行（自分の物は mine）と、自分が担当で目標に結んだチケットだけ。ほかの人のチケットは出ない", async () => {
    const goal = await seedGoal("チケットの付く目標");
    const h = await got(await createHyp(W.manager, { goal_id: goal, title: "仮説" }), 201);
    await got(await setStatus(W.manager, String(h["id"]), { version: 1, action: "adopt" }));
    const m = (await got(await addMeasure(W.manager, String(h["id"]), { title: "施策" }), 201))["measures"] as J[];
    for (const [title, who] of [
      ["田中の分", W.mate],
      ["山田の分", W.mate2],
    ] as const)
      await got(await addTicket(W.manager, String(m[0]!["id"]), { title, assignee_id: who.id }), 201);
    const p = await got(await myProgress(W.mate));
    expect(Object.keys(p).sort()).toEqual(["goals", "shared", "tickets", "today", "view"]);
    expect(p["view"]).toBe("own");
    expect((p["goals"] as J[]).filter((g) => g["mine"]).map((g) => g["id"])).toEqual([G.mate]);
    expect((p["tickets"] as J[]).map((t) => [t["title"], t["goal_id"], t["done"]])).toEqual([
      ["田中の分", goal, false],
    ]);
    expect(p["shared"]).toEqual([]);
  });

  it("K2054-API-032 閲覧のみ・取引先の人：目標もチケットも出ず、取引先の人には渡された案件だけが出る。ログインなしは 401・別の会社の物は出ない", async () => {
    const v = await got(await myProgress(W.viewer));
    expect(v).toMatchObject({ view: "shared", goals: [], tickets: [], shared: [] });
    const group = await guestGroup("取引先");
    const guest = await guestIn(group, "取引先の人");
    const given = await seedRecord(W.deals, { title: "渡した案件", stage: "offer", amount: 500 });
    await seedRecord(W.deals, { title: "渡していない案件" });
    await f.admin.query(
      "insert into ledger_record_guest_shares (tenant_id, record_id, guest_group_id, shared_by) values ($1, $2, $3, $4)",
      [W.tenantId, given, group, W.admin.id],
    );
    const g = await got(await myProgress(guest));
    expect(g).toMatchObject({ view: "shared", goals: [], tickets: [] });
    expect((g["shared"] as J[]).map((r) => [r["id"], r["title"], r["stage"]])).toEqual([[given, "渡した案件", "提案"]]);
    expect(JSON.stringify(g)).not.toContain("500");
    expect((await myProgress(null)).status).toBe(401);
    expect(await got(await myProgress(W.outsider))).toMatchObject({ view: "own", goals: [], tickets: [], shared: [] });
  });

  it("K2054-API-033 会社の所属（役）が無い人には、目標も案件も出さず 403", async () => {
    const lost = await f.person(W.tenantId, W.g1, { name: "所属の無い人" });
    const r = await myProgress(lost);
    expect([r.status, await codeOf(r)]).toEqual([403, "FORBIDDEN"]);
  });
});

describe("K-2054 ふりかえりの口", () => {
  it("K2054-API-041 先月：実績・差・達成率・達成と未達の数を DB が数える。記録の無い目標は未達に数えない。先月に終わらない親は判定しない行で付く", async () => {
    const p = periodOf(await got(await getReview(W.admin)), "monthly")!;
    expect([p["from"], p["to"], p["form"]]).toEqual([D.prevFrom, D.prevTo, "period"]);
    expect(rowOn(p, G.met)).toMatchObject({ judged: true, actual: 12, target: 10, diff: 2, pct: 120, met: true });
    expect(rowOn(p, G.prev)).toMatchObject({
      judged: true,
      actual: 70,
      target: 100,
      diff: -30,
      pct: 70,
      met: false,
      parent_id: G.term,
    });
    expect(rowOn(p, G.none)).toMatchObject({ judged: true, actual: null, diff: null, pct: null, met: null });
    expect(rowOn(p, G.term)).toMatchObject({ judged: false, met: null });
    expect(rowsIn(p)).toHaveLength(5);
    expect(p["tally"]).toEqual({ met: 2, missed: 1, unrecorded: 1 });
    expect(p["reading"]).toBeNull();
  });

  it("K2054-API-042 繰り越し：先月の足りない分を今月に上乗せし、今月の残りを来月に上乗せする。届いた物は ok・記録の無い物は miss", async () => {
    const p = periodOf(await got(await getReview(W.admin)), "carry")!;
    const rows = p["carry"] as J[];
    expect(rows.find((c) => c["goal_id"] === G.term)).toMatchObject({
      prev_target: 100,
      prev_actual: 70,
      short: 30,
      target: 100,
      carried: 130,
      actual: 130,
      next_target: 100,
      next_carried: 100,
      pct: 100,
      outlook: "ok",
    });
    expect(rows.find((c) => c["goal_id"] === G.late)).toMatchObject({
      prev_target: null,
      short: 0,
      carried: 100,
      actual: 0,
      pct: 0,
      outlook: "miss",
      next_target: null,
    });
    expect(rows).toHaveLength(2);
    expect(p["tally"]).toEqual({ ok: 1, hard: 0, miss: 1 });
  });

  it("K2054-API-043 初めに見られるのは管理者とグループの長だけ：担当者・閲覧のみ・依頼する人は 403。見せる相手の設定は管理者にだけ付く", async () => {
    const a = await got(await getReview(W.admin));
    expect(Object.keys(a).sort()).toEqual(["goals", "lead", "periods", "shares", "today"]);
    expect((a["shares"] as J)["items"]).toHaveLength(3);
    expect(await got(await getReview(W.manager))).toMatchObject({ lead: true, shares: null });
    for (const who of [W.mate, W.viewer, W.guest]) {
      const r = await getReview(who);
      expect([r.status, await codeOf(r)]).toEqual([403, "FORBIDDEN"]);
    }
    expect((await getReview(null)).status).toBe(401);
  });

  it("K2054-API-044 0 件の会社：仮の行を出さず、期間ごとに空の並びと 0 を返す", async () => {
    const r = await got(await getReview(W.outsider));
    expect(r["goals"]).toEqual([]);
    for (const p of r["periods"] as J[]) {
      expect([p["rows"], p["carry"], p["factors"]]).toEqual([[], [], []]);
      expect(Object.values(p["tally"] as J)).toEqual([0, 0, 0]);
    }
  });

  it("K2054-API-045 見せる相手：管理者だけが決められる。担当者に見せると、担当者には自分の目標の行だけが出る。別の会社の設定は変わらない", async () => {
    const version = await versionNow();
    for (const who of [W.manager, W.mate, W.viewer, W.guest])
      expect((await putShares(who, { version, items: setAll({}) })).status).toBe(403);
    const theirs = (await got(await getReview(W.outsider)))["shares"];
    const s = await got(await putShares(W.admin, { version, items: setAll({ monthly: { member: true } }) }));
    expect(s["version"]).toBe(version + 3);
    const seen = await got(await getReview(W.mate));
    expect((seen["periods"] as J[]).map((p) => p["key"])).toEqual(["monthly"]);
    expect(rowsIn(periodOf(seen, "monthly")).map((r) => r["goal_id"])).toEqual([G.mate]);
    expect(periodOf(seen, "monthly")!["tally"]).toEqual({ met: 1, missed: 0, unrecorded: 0 });
    expect(seen).toMatchObject({ lead: false, shares: null });
    expect((await getReview(W.viewer)).status).toBe(403);
    expect((await got(await getReview(W.outsider)))["shares"]).toEqual(theirs);
    await got(await putShares(W.admin, { version: version + 3, items: setAll({}) }));
    expect((await getReview(W.mate)).status).toBe(403);
  });

  it("K2054-API-046 見せる相手の誤りと同時：無い鍵・同じ鍵 2 回・形の違いは 422、古い版は E-HYP-001、同時の 2 本は 1 本だけ通る", async () => {
    const version = await versionNow();
    const [first] = setAll({});
    for (const items of [
      [],
      [{ ...first, key: "yearly" }],
      [first, first],
      [{ key: "monthly" }],
      [{ ...first, member: "yes" }],
      [{ ...first, extra: 1 }],
    ]) {
      const r = await putShares(W.admin, { version, items });
      expect(r.status, JSON.stringify(items)).toBe(422);
      expect(fieldsOf(await json(r))).toContain("items");
    }
    const stale = await putShares(W.admin, { version: version + 9, items: [first] });
    expect([stale.status, await codeOf(stale)]).toEqual([409, STALE]);
    const both = await Promise.all([1, 2].map(() => putShares(W.admin, { version, items: [first] })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await versionNow()).toBe(version + 1);
  });

  it("K2054-API-047 要因：その期間に判定した仮説が、付いた目標の行に出る（効き目は数えた値のまま）", async () => {
    const h = await got(
      await createHyp(W.manager, {
        goal_id: G.met,
        title: "一覧を先に見せる",
        metric: "返信率",
        unit: "%",
        baseline: 10,
        target: 20,
      }),
      201,
    );
    const id = String(h["id"]);
    await got(await setStatus(W.manager, id, { version: 1, action: "adopt" }));
    await got(await addResult(W.manager, id, { version: 2, verdict: "worked", value: 18, note: "効いた" }), 201);
    const factors = async () => periodOf(await got(await getReview(W.manager)), "monthly")!["factors"] as J[];
    expect(await factors()).toEqual([]);
    await f.admin.query(
      "update validations set measured_at = ($2 || ' 12:00+09')::timestamptz where hypothesis_id = $1",
      [id, D.prevTo],
    );
    expect(await factors()).toEqual([
      expect.objectContaining({
        goal_id: G.met,
        title: "一覧を先に見せる",
        verdict: "worked",
        effect: 80,
        value: 18,
        baseline: 10,
        note: "効いた",
      }),
    ]);
  });

  it("K2054-API-048 読みを頼む：PC なし＝E-HYP-003・頼むと 201・作っている間は E-HYP-004・知らない期間＝422・読む目標なし＝E-HYP-005・見られない人＝403。届いた読みは頼んだ本人にだけ出る", async () => {
    await unplug(W.manager);
    const off = await askReading(W.manager, { key: "monthly" });
    expect([off.status, await codeOf(off)]).toEqual([409, NO_PC]);
    await pc(W.manager);
    expect(await got(await askReading(W.manager, { key: "monthly" }), 201)).toEqual({ state: "pending" });
    const again = await askReading(W.manager, { key: "monthly" });
    expect([again.status, await codeOf(again)]).toEqual([409, BUSY]);
    const bad = await askReading(W.manager, { key: "yearly" });
    expect(bad.status).toBe(422);
    expect(fieldsOf(await json(bad))).toContain("key");
    const none = await askReading(W.outsider, { key: "monthly" });
    expect([none.status, await codeOf(none)]).toEqual([409, NO_DATA]);
    expect((await askReading(W.mate, { key: "monthly" })).status).toBe(403);
    const note = await noteOf(W.manager, "review_reading", `monthly:${D.prevFrom}`);
    expect(note.prompt).toContain("達成した目標");
    const body = { summary: "2 本届きました", rows: [{ goal_id: G.met, text: "返信が増えた" }], factors: [] };
    await land(note.id, body);
    expect(periodOf(await got(await getReview(W.manager)), "monthly")!["reading"]).toMatchObject({
      state: "ready",
      body,
    });
    expect(periodOf(await got(await getReview(W.admin)), "monthly")!["reading"]).toBeNull();
  });
});
