// K-2053 目標の口 18 本の試験（goals-read・goals-write・goals-alloc・goals-revise・goals-ai）が使う道具：会社と人・目標を口で作る・数を読む・PC をつなぐ。
//   土台は段 11 の F10/me.harness.ts と、チケットを置く F7/task-day.world.ts。DB はファイルごとに立てるので、各ファイルの頭で goalWorld() を 1 回呼ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { expect } from "vitest";
import { goalHooks } from "../../../src/hooks/goals.js";
import { setupMe, type MeWorld, type P } from "../F10/me.harness.js";
import { device, type RW } from "../F11/requests-world.js";
import { jst, taskWorld, type Row } from "../F7/task-day.world.js";

export { jst };
export type { P, Row };
export const NONE = "00000000-0000-4000-8000-00000000dead";

/** 口の名前 → その口を 1 回叩く（id＝:id に入れる物）。どの口も形の正しい体 */
export const CALLS: Readonly<Record<string, (id: string) => [string, string, unknown?]>> = {
  listGoals: () => ["GET", "/goals"],
  createGoal: () => ["POST", "/goals", { title: "目標" }],
  updateGoal: (id) => ["PATCH", `/goals/${id}`, { version: 1, title: "別の題" }],
  getGoalTrend: (id) => ["GET", `/goals/${id}/trend`],
  recordGoalActual: (id) => ["POST", `/goals/${id}/entries`, { occurred_on: jst(0), value: 1 }],
  removeGoalActual: (id) => ["DELETE", `/goal-entries/${id}`],
  createGoalUnit: () => ["POST", "/goal-units", { label: "口数" }],
  getGoalAllocation: (id) => ["GET", `/goals/${id}/allocation`],
  allocateGoal: (id) => [
    "PUT",
    `/goals/${id}/allocation`,
    { alloc_version: 1, rows: [{ key: `ai:${NONE}`, value: 1 }] },
  ],
  answerGoalAllocation: (id) => ["POST", `/goals/${id}/answer`, { answer: "agree" }],
  setGoalLayerRule: () => ["PUT", "/goal-rules", { key: "member", version: 0, hand_mode: "direct" }],
  getGoalRevision: (id) => ["GET", `/goals/${id}/revision`],
  reviseGoal: (id) => ["POST", `/goals/${id}/revisions`, { version: 1, target_value: 7 }],
  applyGoalCascade: (id) => ["POST", `/goals/${id}/cascade`, { version: 1 }],
  endGoal: (id) => ["POST", `/goals/${id}/end`, { version: 1 }],
  moveGoalLinks: (id) => ["POST", `/goals/${id}/links`, { items: [{ ticket_id: NONE, to: "self" }] }],
  requestGoalNote: () => ["POST", "/goal-notes", { kind: "goal_landing" }],
};

export interface GoalPeople extends MeWorld {
  /** 受託開発のマネージャー */
  boss: P;
  /** 受託開発のメンバー */
  dev: P;
  /** 受託開発の閲覧のみの人 */
  viewer: P;
  /** ゲスト（依頼する人） */
  guest: P;
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function goalWorld() {
  const h = setupMe("goals.ts");
  const { world: base, ticket, complete } = taskWorld(h);

  async function world(): Promise<GoalPeople> {
    const w = await base();
    for (const op of [...Object.keys(CALLS), "submitGoalAiResult"]) h.limits[op] = 10_000;
    const at = { scope: w.jd };
    return {
      ...w,
      boss: await h.make(w, "boss", "佐藤 花子", { ...at, role: "manager", groupRole: "manager" }),
      dev: await h.make(w, "dev", "田中 次郎", { ...at, groupRole: "member" }),
      viewer: await h.make(w, "viewer", "見るだけの人", { ...at, role: "viewer", groupRole: "viewer" }),
      guest: await h.make(w, "guest", "取引先の人", { role: "requester" }),
    };
  }
  const run = (p: P, op: string, id = NONE) => {
    const [method, path, body] = CALLS[op]!(id);
    return h.call(p, method, path, body === undefined ? {} : { body });
  };
  /** 状態を確かめて data を返す */
  async function ok<T = Row>(r: Response | Promise<Response>, status = 200): Promise<T> {
    const res = await r;
    expect(res.status, await res.clone().text()).toBe(status);
    return (await h.json(res))["data"] as unknown as T;
  }
  /** 断り：状態と番号だけ（どの目標・どのチケットが駄目かを答えない） */
  async function refused(r: Response | Promise<Response>, status: number, code?: string): Promise<void> {
    const res = await r;
    expect(res.status, await res.clone().text()).toBe(status);
    if (code === undefined) return;
    const j = (await h.json(res)) as Row;
    expect(j["code"]).toBe(code);
    if (status < 500) expect(Object.keys(j).sort()).toEqual(["code", "error"]);
  }
  const goal = async (p: P, body: Row, key?: string): Promise<string> =>
    String((await ok(h.call(p, "POST", "/goals", { body, ...(key ? { key } : {}) }), 201))["id"]);
  /** 会社の根の目標（管理者）・受託開発の目標（マネージャー） */
  const rootGoal = (w: GoalPeople, o: Row = {}) =>
    goal(w.admin, { title: "受注", owner_kind: "scope", owner_scope_id: w.eg, target_value: 100, unit: "件", ...o });
  const teamGoal = (w: GoalPeople, o: Row = {}) =>
    goal(w.boss, {
      title: "開発の受注",
      owner_kind: "scope",
      owner_scope_id: w.jd,
      target_value: 60,
      unit: "件",
      ...o,
    });

  const board = (p: P) => ok(h.call(p, "GET", "/goals"));
  const rowsOf = async (p: P) => (await board(p))["rows"] as Row[];
  const row = async (p: P, id: string): Promise<Row | undefined> => (await rowsOf(p)).find((r) => r["id"] === id);
  const alloc = (p: P, id: string) => ok(h.call(p, "GET", `/goals/${id}/allocation`));
  /** いまの alloc_version を読んで配る */
  async function hand(p: P, id: string, rows: Row[]): Promise<Response> {
    const { alloc_version } = await alloc(p, id);
    return h.call(p, "PUT", `/goals/${id}/allocation`, { body: { alloc_version, rows } });
  }
  /** 配った先の目標の id */
  async function childOf(p: P, id: string, key: string): Promise<string> {
    const r = ((await alloc(p, id))["receivers"] as Row[]).find((x) => x["key"] === key);
    expect(r?.["child_goal_id"], key).toEqual(expect.any(String));
    return String(r?.["child_goal_id"]);
  }
  const revision = (p: P, id: string, q = "") => ok(h.call(p, "GET", `/goals/${id}/revision${q}`));
  const answer = (p: P, id: string, a: string) => h.call(p, "POST", `/goals/${id}/answer`, { body: { answer: a } });
  const revise = (p: P, id: string, version: number, o: Row) =>
    h.call(p, "POST", `/goals/${id}/revisions`, { body: { version, ...o } });
  /** DB の今の数（画面の口を通さずに見る） */
  const db = (id: string) =>
    h.one<{ target: number | null; version: number; ended: boolean; versions: number }>(
      `select g.target_value::float as target, g.version, g.ended_at is not null as ended,
              (select count(*)::int from goal_versions v where v.goal_id = g.id) as versions from goals g where g.id = $1`,
      [id],
    );
  /** チケットを目標に結ぶ（結んだ時刻は 1 分前） */
  const link = (w: MeWorld, t: string, goalId: string, by: P) =>
    h.f.admin.query(
      `insert into app.ticket_task_marks (ticket_id, tenant_id, goal_state, goal_id, updated_by, updated_at)
       values ($1, $2, 'goal', $3, $4, now() - interval '1 minute')`,
      [t, w.tenantId, goalId, by.id],
    );
  const markOf = (t: string) =>
    h.one<{ goal_state: string; goal_id: string | null; from_goal_id: string | null }>(
      "select goal_state, goal_id, from_goal_id from app.ticket_task_marks where ticket_id = $1",
      [t],
    );
  /** その人の PC がつながっている形にする。返す印は PC が叩く口に載せる */
  async function pcOn(w: MeWorld, p: P): Promise<Record<string, string>> {
    Object.assign(h.f.hooks, goalHooks({ appPool: h.f.pool }));
    h.f.limits["submitGoalAiResult"] = 10_000;
    const d = await device(h.f, { tenantId: w.tenantId } as RW, p);
    await h.f.admin.query("update sessions set alive_at = now(), last_seen_at = now() where id = $1", [d.sessionId]);
    return d.headers;
  }
  return {
    h,
    world,
    run,
    ok,
    refused,
    goal,
    rootGoal,
    teamGoal,
    board,
    rowsOf,
    row,
    alloc,
    hand,
    childOf,
    revision,
    answer,
    revise,
    db,
    link,
    markOf,
    pcOn,
    ticket,
    complete,
  };
}
