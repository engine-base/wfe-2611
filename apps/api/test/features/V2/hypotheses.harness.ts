// K-2054「仮説と施策・自分の目標・ふりかえりの口」の試験の土台（ledger-records.harness.ts の会社と人に、目標を足す）。
//   行 ID（K2054-API-…）は 11_tickets/K-2054.md の行の表と 1 対 1。目標の表と関数は K-2053（20261229130000・130100）の物。
//   目標・実績・自分のAI の答えは DB に直に置く（目標を作る口・答えを返す口は K-2053 の持ち物）。
import { beforeAll } from "vitest";
import { leafHooks } from "../F3/leaf-hooks.js";
import type { Person } from "../fixture.js";
import { W, f, json, metaOf, one, rowOf, setupLedgerRecords, type J } from "./ledger-records.harness.js";

export const STALE = "E-HYP-001";
export const STATE = "E-HYP-002";
export const NO_PC = "E-HYP-003";
export const BUSY = "E-HYP-004";
export const NO_DATA = "E-HYP-005";
export const BAD_GOAL = "E-HYP-006";
export const BAD_OWNER = "E-HYP-007";
export const NOBODY_ID = "0193c5a0-0000-7000-8000-00000000dead";

export const OPS = [
  "listHypotheses",
  "createHypothesis",
  "updateHypothesis",
  "setHypothesisStatus",
  "recordHypothesisResult",
  "createHypothesisMeasure",
  "updateHypothesisMeasure",
  "createMeasureTicket",
  "requestHypothesisIdeas",
  "getMyProgress",
  "getReview",
  "requestReviewReading",
  "setReviewShares",
] as const;

type Who = Person | null;
const send = (method: string, path: string, who: Who, body?: unknown) =>
  f.req(method, path, { ...(body === undefined ? {} : { body }), ...(who ? { headers: who.auth } : {}) });

export const listHyps = (who: Who) => send("GET", "/hypotheses", who);
export const createHyp = (who: Who, body: unknown) => send("POST", "/hypotheses", who, body);
export const patchHyp = (who: Who, id: string, body: unknown) => send("PATCH", `/hypotheses/${id}`, who, body);
export const setStatus = (who: Who, id: string, body: unknown) => send("POST", `/hypotheses/${id}/status`, who, body);
export const addResult = (who: Who, id: string, body: unknown) => send("POST", `/hypotheses/${id}/results`, who, body);
export const addMeasure = (who: Who, id: string, body: unknown) =>
  send("POST", `/hypotheses/${id}/measures`, who, body);
export const patchMeasure = (who: Who, id: string, body: unknown) => send("PATCH", `/measures/${id}`, who, body);
export const addTicket = (who: Who, id: string, body: unknown) => send("POST", `/measures/${id}/tickets`, who, body);
export const askIdeas = (who: Who, body: unknown) => send("POST", "/hypothesis-ideas", who, body);
export const myProgress = (who: Who) => send("GET", "/my-progress", who);
export const getReview = (who: Who) => send("GET", "/review", who);
export const askReading = (who: Who, body: unknown) => send("POST", "/review/readings", who, body);
export const putShares = (who: Who, body: unknown) => send("PUT", "/review/shares", who, body);

/** 2xx を確かめて data を返す */
export async function got(r: Response, status = 200): Promise<J> {
  const j = await json(r);
  if (r.status !== status) throw new Error(`${r.status}（${status} のはず）：${JSON.stringify(j)}`);
  return rowOf(j);
}
export const madeOf = async (r: Response): Promise<string[]> =>
  (metaOf(await json(r))["made"] as string[] | undefined) ?? [];

export interface GoalSeed {
  tenant?: string;
  scope?: string;
  parent?: string;
  /** 渡すと人の目標 */
  owner?: Person;
  target?: number | null;
  from?: string;
  to?: string;
  rollup?: "sum" | "avg" | "convert" | "none";
  showTo?: "top" | "managers" | "group" | "owner" | "all";
  ended?: boolean;
  /** 実績（日・数） */
  entries?: readonly (readonly [string, number])[];
}
/** 目標を 1 つ DB に直に置く。渡さなければ g1（営業）のグループの目標 */
export async function seedGoal(title: string, o: GoalSeed = {}): Promise<string> {
  const tenant = o.tenant ?? W.tenantId;
  const id = (
    await one<{ id: string }>(
      `insert into goals (tenant_id, scope_id, parent_id, owner_kind, owner_member_id, title, target_value, period_start, period_end,
                          rollup_kind_id, show_to, ended_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8::date, $9::date, $10, $11, case when $12::boolean then now() end) returning id`,
      [
        tenant,
        o.scope ?? W.g1,
        o.parent ?? null,
        o.owner ? "member" : "scope",
        o.owner?.id ?? null,
        title,
        o.target === undefined ? 100 : o.target,
        o.from ?? null,
        o.to ?? null,
        o.parent ? (o.rollup ?? "sum") : null,
        o.showTo ?? null,
        o.ended === true,
      ],
    )
  ).id;
  for (const [day, value] of o.entries ?? [])
    await f.admin.query(
      "insert into app.goal_entries (tenant_id, goal_id, occurred_on, value, created_by) values ($1, $2, $3::date, $4, $5)",
      [tenant, id, day, value, (o.owner ?? (tenant === W.tenantId ? W.admin : W.outsider)).id],
    );
  return id;
}

export interface Days {
  today: string;
  /** 先月の初日と末日 */
  prevFrom: string;
  prevTo: string;
  /** 今月の初日と末日 */
  curFrom: string;
  curTo: string;
  /** 来月の初日と末日 */
  nextFrom: string;
  nextTo: string;
}
/** 日本時間の今日から見た月の区切り（DB の時計で数える） */
export const days = (): Promise<Days> =>
  one<Days>(
    `select to_char(t.d, 'YYYY-MM-DD') as today,
            to_char(t.m - interval '1 month', 'YYYY-MM-DD') as "prevFrom", to_char(t.m - interval '1 day', 'YYYY-MM-DD') as "prevTo",
            to_char(t.m, 'YYYY-MM-DD') as "curFrom", to_char(t.m + interval '1 month - 1 day', 'YYYY-MM-DD') as "curTo",
            to_char(t.m + interval '1 month', 'YYYY-MM-DD') as "nextFrom", to_char(t.m + interval '2 months - 1 day', 'YYYY-MM-DD') as "nextTo"
       from (select (now() at time zone 'Asia/Tokyo')::date as d, date_trunc('month', now() at time zone 'Asia/Tokyo') as m) t`,
  );

/** 仮説の行を DB から直に読む */
export const hypRow = (id: string) =>
  one<{ status: string; version: number; statement: string; goal_id: string; adopted: boolean; deleted: boolean }>(
    `select status, version, statement, goal_id, adopted_at is not null as adopted, deleted_at is not null as deleted
       from hypotheses where id = $1`,
    [id],
  );
/** 仮説の施策から作ったチケット（作った順） */
export const hypTickets = async (id: string) =>
  (
    await f.admin.query<{ id: string; title: string; goal: string | null; due: string | null; assignee: string }>(
      `select t.id, t.title, k.goal_id as goal, to_char(t.due_on, 'YYYY-MM-DD') as due, t.assignee_member_id as assignee
         from measures m join app.measure_tickets mt on mt.measure_id = m.id join tickets t on t.id = mt.ticket_id
         left join app.ticket_task_marks k on k.ticket_id = t.id
        where m.hypothesis_id = $1 order by t.title`,
      [id],
    )
  ).rows;
export const hypCount = async (goal: string): Promise<number> =>
  Number(
    (await one<{ n: string }>("select count(*) as n from hypotheses where goal_id = $1 and deleted_at is null", [goal]))
      .n,
  );
export const auditCount = async (action: string, target: string): Promise<number> =>
  Number(
    (
      await one<{ n: string }>("select count(*) as n from audit_events where action = $1 and target_id = $2", [
        action,
        target,
      ])
    ).n,
  );

/** その人が頼んだ案の行 */
export const noteOf = (p: Person, kind: string, ref: string) =>
  one<{ id: string; state: string; job: string; prompt: string }>(
    `select n.id, n.state, n.bridge_job_id as job, j.prompt from app.goal_ai_notes n join bridge_jobs j on j.id = n.bridge_job_id
      where n.member_id = $1 and n.kind = $2 and n.ref = $3`,
    [p.id, kind, ref],
  );
/** 自分のAI の答えが届いた形にする（答えを返す口 submitGoalAiResult が書く行と同じ） */
export const land = (note: string, body: J) =>
  f.admin.query("update app.goal_ai_notes set state = 'ready', body = $2::jsonb, done_at = now() where id = $1", [
    note,
    JSON.stringify(body),
  ]);

/** 会社と人（ledger-records.harness）の上に、K-2054 の口 13 本を足す */
export function setupHypotheses(): void {
  setupLedgerRecords();
  beforeAll(() => {
    for (const op of OPS) f.limits[op] = 100_000;
    leafHooks(f, ["hypotheses", "goal-reviews"]);
  });
}
