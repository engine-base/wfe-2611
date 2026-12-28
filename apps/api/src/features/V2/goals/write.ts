// 目標を書く口（K-2053・D-034・D-035・D-061）：createGoal・updateGoal・createGoalUnit・recordGoalActual・removeGoalActual・
//   allocateGoal・answerGoalAllocation・setGoalLayerRule・reviseGoal・applyGoalCascade・endGoal・moveGoalLinks。
//   直せるか・版・冪等・証跡は DB の関数が 1 つの取引で持つ
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { dateOf } from "../../F7/task-day/input.js";
import { gone } from "../../F7/task-day/reply.js";
import { invalidField, kindOf, unavailable } from "../../F9/settings/fn-reply.js";
import { subtreeOf } from "./cascade.js";
import { allocRowsOf, checkGoal, linkItemsOf } from "./input.js";
import { noteOf, planOf } from "./read.js";
import { goalFn, goalFnOn, goalRefusal, goalRows, type Ask, type Before, type GoalDeps, type Row } from "./reply.js";

const keyOf = (a: HookArgs): string | null => a.c.req.header("idempotency-key") ?? null;
const without = (p: Row, k: string): Row => Object.fromEntries(Object.entries(p).filter(([x]) => x !== k));
const okWith =
  (status: number, keys: readonly string[]) =>
  (v: Row): HookReply => ({ status, body: { data: Object.fromEntries(keys.map((k) => [k, v[k] ?? null])) } });
/** :id を持つ口：id の形を先に見る */
const withId = (f: (a: HookArgs) => unknown[] | HookReply) => (a: HookArgs) =>
  isUuid(a.id) ? f(a) : invalidField("id");

export const createCreateGoal = (d: GoalDeps): Before =>
  goalFn(
    d,
    "目標を作ることが",
    "select app.goal_create($1::jsonb, $2) as v",
    (a) => checkGoal(a.input) ?? [JSON.stringify(a.input), keyOf(a)],
    "title",
    okWith(201, ["id"]),
  );

export const createUpdateGoal = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "目標を直すことが",
    "select app.goal_update($1, $2, $3::jsonb) as v",
    withId((a) => checkGoal(a.input) ?? [a.id, a.input["version"], JSON.stringify(without(a.input, "version"))]),
    "title",
    okWith(200, ["id"]),
  );

export const createCreateGoalUnit = (d: GoalDeps): Before =>
  goalFn(
    d,
    "単位を作ることが",
    "select app.goal_unit_create($1, $2, $3) as v",
    (a) => [a.input["label"], a.input["symbol"] ?? null, a.input["decimals"] ?? 0],
    "label",
    (v) => ({ status: 201, body: { data: v["unit"] } }),
  );

export const createRecordGoalActual = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "実績を入れることが",
    "select app.goal_entry_add($1, $2::date, $3, $4, $5) as v",
    withId((a) =>
      dateOf(a.input["occurred_on"]) === null
        ? invalidField("occurred_on")
        : [a.id, a.input["occurred_on"], a.input["value"], a.input["note"] ?? null, keyOf(a)],
    ),
    "value",
    okWith(201, ["id"]),
  );

export const createRemoveGoalActual = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "実績を取り消すことが",
    "select app.goal_entry_remove($1) as v",
    withId((a) => [a.id]),
    "id",
    okWith(200, ["id"]),
  );

export const createAllocateGoal = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "目標を配ることが",
    "select app.goal_allocate($1, $2, $3::jsonb) as v",
    withId((a) => {
      const rows = allocRowsOf(a.input["rows"]);
      return rows === null ? invalidField("rows") : [a.id, a.input["alloc_version"], JSON.stringify(rows)];
    }),
    "rows",
    okWith(200, ["changed", "waiting", "alloc_version"]),
  );

export const createAnswerGoalAllocation = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "配られた目標に答えることが",
    "select app.goal_answer($1, $2) as v",
    withId((a) => [a.id, a.input["answer"]]),
    "answer",
    okWith(200, ["agreement"]),
  );

export const createSetGoalLayerRule = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "層の決まりを変えることが",
    "select app.goal_layer_rule_set($1, $2, $3::jsonb) as v",
    (a) => [a.input["key"], a.input["version"], JSON.stringify(without(without(a.input, "version"), "key"))],
    "key",
    okWith(200, ["key", "version"]),
  );

export const createReviseGoal = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "目標を改訂することが",
    "select app.goal_revise($1, $2, $3::jsonb) as v",
    withId((a) => checkGoal(a.input) ?? [a.id, a.input["version"], JSON.stringify(without(a.input, "version"))]),
    "target_value",
    okWith(201, ["id", "version"]),
  );

export const createEndGoal = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "目標を終えることが",
    "select app.goal_end($1, $2) as v",
    withId((a) => [a.id, a.input["version"]]),
    "version",
    okWith(200, ["id", "ended"]),
  );

export const createMoveGoalLinks = (d: GoalDeps): Before =>
  goalFnOn(
    d,
    "チケットの行き先を決めることが",
    "select app.goal_links_move($1, $2::jsonb) as v",
    withId((a) => {
      const items = linkItemsOf(a.input["items"]);
      return items === null ? invalidField("items") : [a.id, JSON.stringify(items)];
    }),
    "items",
    okWith(200, ["moved"]),
  );

/** 途中で断られたら、そこまでに配った分も残さない（取引ごと巻き戻す） */
class Refused extends Error {
  constructor(readonly reply: HookReply) {
    super("refused");
  }
}

/** 逆算の案で配る：上から順に、直せる目標だけ。合意を待つ先の下は、その人が受けてから配る */
async function applyCascade(ask: Ask, id: string, version: unknown): Promise<{ changed: number; waiting: number }> {
  const stop = (error: string): never => {
    throw new Refused(error === "not_found" ? gone() : goalRefusal({ error }, "version"));
  };
  const all = (await goalRows(ask)) as (Row & { id: string; parent_id: string | null })[];
  const rows = subtreeOf(all, id);
  const goal = rows.find((r) => r.id === id);
  if (!goal) {
    // 終えた目標はいまの並びに出ない。見える人には「もう終えている」と返す
    const past = (await goalRows(ask, true)).find((r) => r["id"] === id);
    if (!past) return stop("not_found");
    return stop(past["can_edit"] === true ? "ended" : "forbidden");
  }
  if (goal["can_edit"] !== true) return stop("forbidden");
  if (goal["version"] !== version) return stop("stale");
  const note = await noteOf(ask, "goal_cascade", id);
  const steps = await planOf(ask, rows, id, goal["target_value"] as number | null, note);
  const editable = new Set(rows.filter((r) => r["can_edit"] === true).map((r) => r.id));
  // 合意を待っている目標（前から待っている物も）：その下は動かさない
  const held = new Set(rows.filter((r) => r["agreement"] === "waiting").map((r) => r.id));
  let changed = 0;
  let waiting = 0;
  // 行は親の後に子の順なので、上から順に配れる
  for (const parent of rows) {
    const mine = steps.filter((s) => s.parent_id === parent.id);
    if (parent.parent_id !== null && held.has(parent.parent_id)) held.add(parent.id);
    if (mine.length === 0 || held.has(parent.id) || !editable.has(parent.id)) continue;
    const read = await ask("select app.goal_alloc_read($1) as v", [parent.id]);
    const data = (read["data"] ?? {}) as Row;
    const keyBy = new Map(((data["receivers"] ?? []) as Row[]).map((r) => [r["child_goal_id"], r["key"]] as const));
    const put = mine.flatMap((s) => (keyBy.has(s.goal_id) ? [{ key: keyBy.get(s.goal_id), value: s.to }] : []));
    // 配る先に出ない目標（つなぎだけの目標）は変えない。その下も動かさない
    for (const m of mine) if (!keyBy.has(m.goal_id)) held.add(m.goal_id);
    if (put.length === 0) continue;
    const v = await ask("select app.goal_allocate($1, $2, $3::jsonb) as v", [
      parent.id,
      data["alloc_version"],
      JSON.stringify(put),
    ]);
    if (v["ok"] !== true) return stop(String(v["error"]));
    changed += Number(v["changed"]);
    waiting += Number(v["waiting"]);
    if (Number(v["waiting"]) > 0) {
      const after = await goalRows(ask);
      for (const r of after) if (r["agreement"] === "waiting") held.add(String(r["id"]));
    }
  }
  return { changed, waiting };
}

export function createApplyGoalCascade(d: GoalDeps): Before {
  return async (a) => {
    if (!isUuid(a.id)) return invalidField("id");
    try {
      const data = await withTenant(d.appPool, a.ctx, async (cl) => {
        const ask: Ask = async (sql, params) => {
          const v = (await cl.query<{ v: Row | null }>(sql, [...params])).rows[0]?.v;
          if (!v) throw new Error("関数の答えが無い");
          return v;
        };
        // 要求 1 つの取引の中なので、断りの時はここまでを自分で巻き戻す（例外だけでは commit される・packages/db/src/context.ts の withRequest）
        await cl.query("savepoint goal_cascade");
        try {
          return await applyCascade(ask, String(a.id), a.input["version"]);
        } catch (e) {
          await cl.query("rollback to savepoint goal_cascade");
          throw e;
        }
      });
      return { status: 200, body: { data } };
    } catch (e) {
      if (e instanceof Refused) return e.reply;
      console.error(`[goals] 逆算の案で配れなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}
