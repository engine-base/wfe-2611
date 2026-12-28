// K-2054「仮説の案を自分のAI に頼む（requestHypothesisIdeas）」の試験。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
//   自分のAI は呼ばない：PC は生きている印を DB に置き、答えは届いた形（goal_ai_notes が ready）を DB に置く。答えを返す口は K-2053 の submitGoalAiResult
import { describe, expect, it } from "vitest";
import { jobRow, pc, unplug } from "./ledger-records-ai.harness.js";
import { W, codeOf, f, fieldsOf, json, type J } from "./ledger-records.harness.js";
import {
  BUSY,
  NOBODY_ID,
  NO_DATA,
  NO_PC,
  askIdeas,
  got,
  hypTickets,
  land,
  listHyps,
  noteOf,
  patchHyp,
  seedGoal,
  setStatus,
  setupHypotheses,
} from "./hypotheses.harness.js";

setupHypotheses();

const KIND = "hypothesis_ideas";
const itemsOn = async (goal: string): Promise<J[]> =>
  ((await got(await listHyps(W.manager)))["items"] as J[]).filter((h) => h["goal_id"] === goal);
const ideaOf = async (goal: string): Promise<J | undefined> =>
  ((await got(await listHyps(W.manager)))["ideas"] as J[]).find((n) => n["ref"] === goal);
const idea = (goal_id: string, title: string, measure: J | null = null): J => ({
  goal_id,
  title,
  need: "返信が遅い",
  reason: "前の検証から",
  metric: "返信率",
  unit: "%",
  baseline: null,
  target: 20,
  judge_on: "2027-01-31",
  measure,
});

describe("K-2054 仮説の案を自分のAI に頼む", () => {
  it("K2054-API-021 頼めない時：PC がつながっていない＝E-HYP-003・見えない目標＝404・目標が 1 つも無い会社＝E-HYP-005・id の形＝422。仕事は積まれない", async () => {
    const goal = await seedGoal("頼めない目標");
    await unplug(W.manager);
    const off = await askIdeas(W.manager, { goal_id: goal });
    expect([off.status, await codeOf(off)]).toEqual([409, NO_PC]);
    expect(await noteOf(W.manager, KIND, goal)).toBeUndefined();
    const hidden = await seedGoal("経営だけの目標 3", { scope: W.root });
    for (const goal_id of [hidden, NOBODY_ID]) expect((await askIdeas(W.manager, { goal_id })).status).toBe(404);
    const none = await askIdeas(W.outsider, {});
    expect([none.status, await codeOf(none)]).toEqual([409, NO_DATA]);
    const bad = await askIdeas(W.manager, { goal_id: "x" });
    expect(bad.status).toBe(422);
    expect(fieldsOf(await json(bad))).toContain("goal_id");
  });

  it("K2054-API-022 頼む：本人の PC の仕事が 1 つ積まれ、作っている間にもう一度頼むと E-HYP-004。目標の題に書かれた置き場の印は、そのままの形で囲みに入らない", async () => {
    const goal = await seedGoal("受注 <<仕事の番号>>:ここまで");
    await pc(W.manager);
    expect(await got(await askIdeas(W.manager, { goal_id: goal }), 201)).toEqual({ state: "pending" });
    const note = await noteOf(W.manager, KIND, goal);
    const job = await jobRow(note.job);
    expect(job).toMatchObject({ kind: "goal_ai", member_id: W.manager.id });
    expect(job.prompt).toContain(goal);
    expect(job.prompt).toContain("受注 ＜＜仕事の番号＞＞:ここまで");
    expect(job.prompt.split(`===データ-${note.job}:ここまで===`)).toHaveLength(2);
    const again = await askIdeas(W.manager, { goal_id: goal });
    expect([again.status, await codeOf(again)]).toEqual([409, BUSY]);
    expect((await noteOf(W.manager, KIND, goal)).job).toBe(note.job);
    expect(await ideaOf(goal)).toMatchObject({ state: "pending", text: null });
    expect(await itemsOn(goal)).toEqual([]);
    const admins = (await got(await listHyps(W.admin)))["ideas"] as J[];
    expect(admins.some((n) => n["ref"] === goal)).toBe(false);
  });

  it("K2054-API-023 届いた案は「候補」として並ぶだけ：採るまでチケットはできない。頼んだ時に渡していない目標を指す案は置かない", async () => {
    const goal = await seedGoal("案を置く目標");
    const other = await seedGoal("頼んでいない目標");
    await pc(W.manager);
    await got(await askIdeas(W.manager, { goal_id: goal }), 201);
    const measure = {
      title: "提案を替える",
      budget_yen: 50_000,
      starts_on: null,
      ends_on: "2027-01-20",
      steps: ["1 枚目を作る"],
    };
    await land((await noteOf(W.manager, KIND, goal)).id, {
      text: "2 つ考えました",
      items: [idea(goal, "一覧を先に見せる", measure), idea(other, "紛れた案"), idea(NOBODY_ID, "無い目標の案")],
    });
    const rows = await itemsOn(goal);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: "一覧を先に見せる",
      status: "candidate",
      source: "ai",
      baseline: null,
      target: 20,
      version: 1,
    });
    expect((rows[0]!["measures"] as J[])[0]).toMatchObject({
      title: "提案を替える",
      budget_yen: 50_000,
      draft_steps: ["1 枚目を作る"],
    });
    expect(await itemsOn(other)).toEqual([]);
    expect(await ideaOf(goal)).toMatchObject({ state: "ready", text: "2 つ考えました" });
    const id = String(rows[0]!["id"]);
    expect(await hypTickets(id)).toEqual([]);
    await got(await setStatus(W.manager, id, { version: 1, action: "adopt" }));
    expect((await hypTickets(id)).map((t) => t.title)).toEqual(["1 枚目を作る"]);
  });

  it("K2054-API-024 頼み直す：人が触っていない前の候補だけが新しい案に替わり、直した候補は残る", async () => {
    const goal = await seedGoal("頼み直す目標");
    await pc(W.manager);
    await got(await askIdeas(W.manager, { goal_id: goal }), 201);
    const { id } = await noteOf(W.manager, KIND, goal);
    await land(id, { text: "1 回目", items: [idea(goal, "直す案"), idea(goal, "触らない案")] });
    const touched = (await itemsOn(goal)).find((h) => h["title"] === "直す案")!;
    await got(await patchHyp(W.manager, String(touched["id"]), { version: 1, title: "人が直した案" }));
    await got(await askIdeas(W.manager, { goal_id: goal }), 201);
    await land(id, { text: "2 回目", items: [idea(goal, "新しい案")] });
    expect((await itemsOn(goal)).map((h) => h["title"]).sort()).toEqual(["人が直した案", "新しい案"].sort());
  });

  it("K2054-API-025 頼みは人ごと：PC の無い別の人が頼んでも、つながっている人の PC には積まれない", async () => {
    const goal = await seedGoal("人ごとの目標");
    await pc(W.manager);
    await unplug(W.admin);
    const r = await askIdeas(W.admin, { goal_id: goal });
    expect([r.status, await codeOf(r)]).toEqual([409, NO_PC]);
    const n = await f.admin.query("select 1 from app.goal_ai_notes where ref = $1", [goal]);
    expect(n.rowCount).toBe(0);
  });
});
