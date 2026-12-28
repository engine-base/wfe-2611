// チケットの「今日やること」の今日の分を読む・確定する・締める（K-2017・D-068・関門 C2）：getMyTaskDay・commitMyTaskDay・closeMyTaskDay。
//   行はチケット（tickets）。選んだ物と計画だけを daily_plans と app.task_day_items に持つ。
//   使えるチケットか・締めたか・証跡は DB の関数（20261228100000_task_day.sql）が 1 つの取引で持つ。ここは入力と断りの写しだけ
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { forbidden, unavailable } from "../../F9/settings/fn-reply.js";
import { todayJst } from "../../F4/create-ticket/input.js";
import { checkClose, checkCommit, checkRead } from "./input.js";
import { inTenant, invalid, refuse, type Before, type Row, type TaskDayDeps } from "./reply.js";

export type { TaskDayDeps } from "./reply.js";

/** 日本の暦の今日（試験は now を渡せる） */
export const todayOf = (d: TaskDayDeps): string => todayJst(new Date(d.now?.() ?? Date.now()));

function readRefusal(v: Row): HookReply {
  return v["error"] === "forbidden" ? forbidden() : unavailable();
}
function commitRefusal(v: Row): HookReply {
  switch (v["error"]) {
    case "forbidden":
      return forbidden();
    case "past":
      return refuse(409, "E-TASK-001");
    case "ticket":
      return refuse(409, "E-TASK-002");
    case "closed":
      return refuse(409, "E-TASK-003");
    default:
      return unavailable();
  }
}
function closeRefusal(v: Row): HookReply {
  switch (v["error"]) {
    case "forbidden":
      return forbidden();
    case "ticket":
      return refuse(409, "E-TASK-002");
    case "closed":
      return refuse(409, "E-TASK-003");
    case "not_ready":
      return refuse(409, "E-TASK-004");
    default:
      return unavailable();
  }
}

export function createReadTaskDay(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const today = todayOf(d);
    const c = checkRead(a.c.req.query(), today);
    if (!c.ok) return invalid(c);
    return inTenant(d, a, "今日の分を読むことが", async (ask) => {
      const v = await ask("select app.my_task_day($1::date, $2::date) as v", [c.value["date"], today]);
      return v["error"] === undefined ? { status: 200, body: { data: v } } : readRefusal(v);
    });
  };
}

export function createCommitTaskDay(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const today = todayOf(d);
    const c = checkCommit(a.input, today);
    if (!c.ok) return invalid(c);
    const { date, ids, capacity, hasCapacity } = c.value;
    return inTenant(d, a, "今日の分を確定することが", async (ask) => {
      const v = await ask("select app.my_task_day_commit($1::date, $2::date, $3::uuid[], $4::int, $5::boolean) as v", [
        date,
        today,
        ids,
        capacity,
        hasCapacity,
      ]);
      return v["ok"] === true ? { status: 200, body: { data: v["day"] } } : commitRefusal(v);
    });
  };
}

export function createCloseTaskDay(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const today = todayOf(d);
    const c = checkClose(a.input, today);
    if (!c.ok) return invalid(c);
    return inTenant(d, a, "今日の分を締めることが", async (ask) => {
      const v = await ask("select app.my_task_day_close($1::date, $2::date, $3::jsonb) as v", [
        c.value["date"],
        today,
        JSON.stringify(c.value["moves"]),
      ]);
      return v["ok"] === true ? { status: 200, body: { data: v["day"] } } : closeRefusal(v);
    });
  };
}
