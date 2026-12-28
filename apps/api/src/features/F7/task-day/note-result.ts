// PC が案を返す口（K-2017・A14・A92・関門 C2）：reportTaskNote（POST /api/v1/bridge/jobs/:id/task-note）。
//   入口が先に確かめる：PC の印（x-bridge-session・役 device）・PC ごとの上限・道の :id（uuid）・体の形。
//   案の種類は仕事が指す案だけが知るので、体の note は形の合う種類ごとに整えて渡し、DB の関数 app.task_note_report が選ぶ（合う物が無ければ 422）。
//   PC の口には会社の文脈が無いので、PC のセッションの id を関数に渡して「その PC が受け取った動いている仕事か」を DB が確かめる。
//   AI の文はデータのまま置く（揃えない・指示として読まない）。答えにもログにも出さない
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { isUuid } from "../../F3/embedding/shape.js";
import { invalidField, kindOf, unavailable } from "../../F9/settings/fn-reply.js";
import { checkReport, isObj } from "./input.js";
import { invalid, type Before, type Row, type TaskDayDeps } from "./reply.js";

/** 入口が字をそろえる前の体（AI の作った文を変えないために、送られたままを読む） */
async function rawBody(a: HookArgs): Promise<Row> {
  const raw = (await a.c.req.json().catch(() => ({}))) as unknown;
  return isObj(raw) ? raw : {};
}

export function createReportTaskNote(d: TaskDayDeps): Before {
  return async (a: HookArgs): Promise<HookReply> => {
    const sid = a.ctx.sessionId ?? null;
    if (!sid) return { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
    if (!isUuid(a.id)) return invalidField("id");
    const c = checkReport(await rawBody(a));
    if (!c.ok) return invalid(c);
    const { notes, failed } = c.value;
    try {
      const v = (
        await d.appPool.query<{ v: Row | null }>("select app.task_note_report($1, $2, $3::jsonb, $4) as v", [
          sid,
          a.id,
          notes === null ? null : JSON.stringify(notes),
          failed,
        ])
      ).rows[0]?.v;
      // null＝その PC が受け取った動いている案の仕事でない（在るかを漏らさない・欄なし）
      if (!v) return { status: 404, body: { error: "not_found", code: "E-TASK-020" } };
      if (v["ok"] === true) return { status: 200, body: { data: { state: v["state"] } } };
      return v["error"] === "invalid" ? invalidField("note") : unavailable();
    } catch (e) {
      console.error(`[task-day] 案の結果を書くことができなかった（${kindOf(e)}）`);
      return unavailable();
    }
  };
}
