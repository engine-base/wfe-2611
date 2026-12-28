// K-2017 タスク /tasks の口の試験 2 本（task-day.test.ts・task-notes.test.ts）が使う道具（会社と人・チケットを置く・口を叩く）。
//   土台は段 11 の F10/me.harness.ts。DB はファイルごとに立てるので、各ファイルの頭で taskWorld(setupMe("task-day.ts")) を 1 回呼ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { expect } from "vitest";
import type { MeHarness, MeWorld, P } from "../F10/me.harness.js";

export const TASK_OPS = [
  "getMyTaskDay",
  "commitMyTaskDay",
  "closeMyTaskDay",
  "getMyTaskNotes",
  "requestMyTaskNote",
  "setTicketTaskMark",
  "listMyTaskQueue",
  "updateTalkDigestItem",
] as const;
/** 日本時間の日付（今日から offset 日）。口の今日（features/F4/create-ticket/input.ts の todayJst）と同じ式 */
export const jst = (offset = 0): string =>
  new Date(Date.now() + 9 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);

export type Row = Record<string, unknown>;
export interface Today {
  date: string;
  today: string;
  plan: Row;
  items: Row[];
  candidates: Row[];
  more: boolean;
}
export interface TicketOpts {
  title?: string;
  due?: string | null;
  start?: string | null;
  est?: number | null;
  /** 置くグループ（既定は営業） */
  scope?: string;
  /** 置く会社（既定は w の会社） */
  tenantId?: string;
}
export const ids = (rows: Row[]): unknown[] => rows.map((x) => x["id"]);

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function taskWorld(h: MeHarness) {
  /** 上限は上限の行だけで確かめる。ほかの行では上げておく */
  async function world(): Promise<MeWorld> {
    await h.ready();
    for (const op of TASK_OPS) h.limits[op] = 10_000;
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
    h.call(p, "GET", `/me/task-day${date === undefined ? "" : `?date=${encodeURIComponent(date)}`}`, headers ? { headers } : {});
  const commit = (p: P, body: unknown, headers?: Record<string, string>) =>
    h.call(p, "PUT", "/me/task-day", { body, ...(headers ? { headers } : {}) });
  const close = (p: P, body: unknown, headers?: Record<string, string>) =>
    h.call(p, "POST", "/me/task-day/close", { body, ...(headers ? { headers } : {}) });
  const dataOf = async (r: Response): Promise<Today> => {
    expect(r.status, await r.clone().text()).toBe(200);
    return (await h.json(r)).data as unknown as Today;
  };
  const plans = (p: P) => h.num("select count(*) as n from daily_plans where member_id = $1 and deleted_at is null", [p.id]);
  const picks = (p: P, date: string) =>
    h.rows<{ ticket_id: string; position: number }>(
      `select i.ticket_id, i.position from app.task_day_items i join daily_plans d on d.id = i.daily_plan_id
        where d.member_id = $1 and d.plan_date = $2 and d.deleted_at is null order by i.position`,
      [p.id, date],
    );

  return { world, ticket, complete, read, commit, close, dataOf, plans, picks };
}
