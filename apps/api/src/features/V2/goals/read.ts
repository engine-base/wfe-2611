// 目標を読む口（K-2053・D-032・D-034）：listGoals・getGoalTrend・getGoalAllocation・getGoalRevision。
//   見える範囲・数の計算は DB の関数（app.goal_rows ほか）。画面は返った数をそのまま出す
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { gone, inTenant } from "../../F7/task-day/reply.js";
import { forbidden, invalidField, unavailable } from "../../F9/settings/fn-reply.js";
import { cascadeOf, subtreeOf, type CascadeRow, type CascadeStep } from "./cascade.js";
import { goalReadRefusal, goalRows, type Ask, type Before, type GoalDeps, type Row } from "./reply.js";

/** グラフの点の数（期を等しく分ける） */
const TREND_POINTS = 25;
const PLAN = "select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) as v from app.goal_plan_rows() p";
const SPEND = "select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) as v from app.goal_spend($1) s";
export const list = (v: Row): Row[] => v as unknown as Row[];

/** その種類の、この目標（か全部）の案。無ければ null */
export async function noteOf(ask: Ask, kind: string, ref: string): Promise<Row | null> {
  const v = await ask("select app.goal_ai_notes_of($1) as v", [kind]);
  return list(v).find((n) => n["ref"] === ref) ?? null;
}

export function createListGoals(d: GoalDeps): Before {
  return (a: HookArgs): Promise<HookReply> =>
    inTenant(d, a, "目標を読むことが", async (ask) => {
      const board = await ask("select app.goal_board_read() as v", []);
      if (board["ok"] !== true) return board["error"] === "forbidden" ? forbidden() : unavailable();
      const rows = await goalRows(ask);
      // 施策ごとの投資と成果は、いちばん上の目標から（下の施策を含む）。同じ施策は 1 回だけ
      const spend = new Map<string, Row>();
      for (const r of rows.filter((x) => x["parent_id"] === null))
        for (const s of list(await ask(SPEND, [r["id"]]))) spend.set(String(s["id"]), s);
      const plan = list(await ask(PLAN, []));
      const landing = await noteOf(ask, "goal_landing", "all");
      return {
        status: 200,
        body: { data: { ...(board["data"] as Row), rows, plan, spend: [...spend.values()], landing } },
      };
    });
}

export function createGetGoalTrend(d: GoalDeps): Before {
  return async (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    return inTenant(d, a, "実績のグラフを読むことが", async (ask) => {
      const v = await ask("select app.goal_trend($1, $2) as v", [a.id, TREND_POINTS]);
      return v["ok"] === true ? { status: 200, body: { data: v["data"] } } : goalReadRefusal(v);
    });
  };
}

export function createGetGoalAllocation(d: GoalDeps): Before {
  return async (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    return inTenant(d, a, "目標の配分を読むことが", async (ask) => {
      const v = await ask("select app.goal_alloc_read($1) as v", [a.id]);
      if (v["ok"] !== true) return goalReadRefusal(v);
      const rows = await goalRows(ask);
      const goal = rows.find((r) => r["id"] === a.id);
      if (!goal) return gone(); // 終えた目標は配れない
      const links = rows.filter((r) => r["parent_id"] === a.id);
      // 新しくつなげる目標：親が無く、直せて、この目標より上でない物
      const free = rows.filter((r) => r["parent_id"] === null && r["can_edit"] === true && r["id"] !== a.id);
      const top = rootOf(rows, String(a.id));
      return {
        status: 200,
        body: {
          data: { ...(v["data"] as Row), goal, children: links, linkable: free.filter((r) => r["id"] !== top) },
        },
      };
    });
  };
}
function rootOf(rows: readonly Row[], id: string): string {
  const byId = new Map(rows.map((r) => [String(r["id"]), r] as const));
  let at = id;
  for (let n = 0; n < rows.length; n += 1) {
    const up = byId.get(at)?.["parent_id"];
    if (typeof up !== "string") break;
    at = up;
  }
  return at;
}

/** 逆算の案（AI の案が在れば、その割合で）。合意を待っている目標は、待っている数を今の数として割る */
export async function planOf(
  ask: Ask,
  rows: readonly Row[],
  id: string,
  target: number | null,
  note: Row | null,
): Promise<CascadeStep[]> {
  const waiting = await ask("select app.goal_waiting_values() as v", []);
  const now = rows.map((r) => ({ ...r, target_value: waiting[String(r["id"])] ?? r["target_value"] }));
  const body = note?.["state"] === "ready" ? (note["body"] as Row | null) : null;
  const w = new Map(
    ((body?.["rows"] as Row[] | undefined) ?? []).map((r) => [String(r["goal_id"]), Number(r["value"])] as const),
  );
  return cascadeOf(now as unknown as CascadeRow[], id, target, w);
}

const TARGET = /^[0-9]{1,15}([.][0-9]{1,6})?$/;
/** 問い合わせの target（改訂の前に、直した数で案を見る）。無い・空なら undefined・数でなければ null */
function targetOf(q: Record<string, string>): number | null | undefined {
  const raw = q["target"];
  if (raw === undefined || raw === "") return undefined;
  return TARGET.test(raw) ? Number(raw) : null;
}

export function createGetGoalRevision(d: GoalDeps): Before {
  return async (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    const target = targetOf(a.c.req.query());
    if (target === null) return invalidField("target");
    return inTenant(d, a, "目標の版を読むことが", async (ask) => {
      const id = String(a.id);
      const v = await ask("select app.goal_revision_read($1) as v", [id]);
      if (v["ok"] !== true) return goalReadRefusal(v);
      const all = (await goalRows(ask, true)) as (Row & { id: string; parent_id: string | null })[];
      const rows = subtreeOf(all, id);
      const goal = rows.find((r) => r.id === id);
      if (!goal) return gone();
      const mine = new Set(rows.map((r) => r.id));
      const next = target ?? (goal["target_value"] as number | null);
      const cascadeNote = await noteOf(ask, "goal_cascade", id);
      return {
        status: 200,
        body: {
          data: {
            ...(v["data"] as Row),
            goal,
            rows,
            target: next,
            cascade: await planOf(ask, rows, id, next, cascadeNote),
            cascade_note: cascadeNote,
            settle_note: await noteOf(ask, "goal_settle", id),
            plan: list(await ask(PLAN, [])).filter((p) => mine.has(String(p["goal_id"]))),
            // 付け替え先に選べる目標（終えていない・この目標の下でない）
            targets: all
              .filter((r) => r["ended_at"] === null && !mine.has(r.id))
              .map((r) => ({ id: r.id, label: `${String(r["owner_name"])} › ${String(r["title"])}` })),
          },
        },
      };
    });
  };
}
