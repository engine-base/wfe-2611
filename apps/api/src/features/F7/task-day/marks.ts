// チケットに付ける印・道しるべの 3 つの見え方・まとめの 1 行（K-2017・A50・A92・関門 C2）：setTicketTaskMark・listMyTaskQueue・updateTalkDigestItem。
//   見える・書ける・使える目標か・行の変え方の決まりは DB の関数が 1 つの取引で確かめ、証跡も同じ取引で書く
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { forbidden, invalidField, unavailable } from "../../F9/settings/fn-reply.js";
import { todayOf } from "./index.js";
import { checkDigestItem, checkMark, checkQueue } from "./input.js";
import { gone, inTenant, invalid, refuse, type Before, type Row, type TaskDayDeps } from "./reply.js";

function markRefusal(v: Row): HookReply {
  switch (v["error"]) {
    case "forbidden":
      return forbidden();
    case "not_found":
      return gone();
    case "goal":
      return refuse(409, "E-TASK-040");
    default:
      return unavailable();
  }
}

export function createSetTaskMark(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    if (!isUuid(a.id)) return invalidField("id");
    const c = checkMark(a.input);
    if (!c.ok) return invalid(c);
    return inTenant(d, a, "チケットの印を書くことが", async (ask) => {
      const v = await ask("select app.ticket_task_mark_set($1, $2::jsonb) as v", [a.id, JSON.stringify(c.value)]);
      return v["ok"] === true ? { status: 200, body: { data: v["mark"] } } : markRefusal(v);
    });
  };
}

export function createListTaskQueue(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const c = checkQueue(a.c.req.query());
    if (!c.ok) return invalid(c);
    return inTenant(d, a, "道しるべを読むことが", async (ask) => {
      const v = await ask("select app.my_task_queue($1, $2::date) as v", [c.value["view"], todayOf(d)]);
      if (v["ok"] === true) return { status: 200, body: { data: v["queue"] } };
      return v["error"] === "forbidden" ? forbidden() : unavailable();
    });
  };
}

function digestRefusal(v: Row): HookReply {
  switch (v["error"]) {
    case "forbidden":
      return forbidden();
    case "not_found":
      return gone();
    case "invalid":
      return refuse(409, "E-TASK-030");
    default:
      return unavailable();
  }
}

export function createUpdateDigestItem(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    if (!isUuid(a.id)) return invalidField("id");
    const c = checkDigestItem(a.input);
    if (!c.ok) return invalid(c);
    return inTenant(d, a, "まとめの行を直すことが", async (ask) => {
      const v = await ask("select app.talk_digest_item_update($1, $2::jsonb) as v", [a.id, JSON.stringify(c.value)]);
      return v["ok"] === true ? { status: 200, body: { data: v["item"] } } : digestRefusal(v);
    });
  };
}
