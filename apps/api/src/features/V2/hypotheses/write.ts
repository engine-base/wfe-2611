// 仮説と施策を読む・書く口（K-2054・関門 C2）。どれも DB の関数を 1 つの取引で 1 回呼ぶ
//   （役 → 見える → 直せる → 版 → 入力の順に関数が確かめ、仮説・施策・チケット・証跡を一緒に書く）
import type pg from "pg";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { invalidField } from "../../F9/settings/fn-reply.js";
import { isReply, isUuid, without, type Row } from "../records/input.js";
import { datesCheck, hypInput, measureOf, stepsOf } from "./input.js";
import { foundOr, gotOf, hypFn, madeOf } from "./reply.js";

type Before = (a: HookArgs) => Promise<HookReply>;

const BODY = ["title", "goal_id", "need", "reason", "metric", "unit", "baseline", "target", "judge_on", "owner_id"];
const MEASURE = ["title", "owner_id", "budget_yen", "cost_yen", "starts_on", "ends_on"];
const RESULT = ["verdict", "value", "confidence", "sample_size", "note", "next_judge_on"];

export const createInput = hypInput([...BODY, "measure"]);
export const updateInput = hypInput(["version", ...BODY, "learned"]);
export const statusInput = hypInput(["version", "action"]);
export const resultInput = hypInput(["version", ...RESULT]);
export const measureInput = hypInput([...MEASURE, "steps"]);
export const measureUpdateInput = hypInput(["version", ...MEASURE]);
export const ticketInput = hypInput(["title", "assignee_id", "due_on"]);
export const ideasInput = hypInput(["goal_id"]);

/** 道の :id と版（要る口だけ）を確かめ、残りの体を JSON の字にして渡す */
function patchParams(a: HookArgs, body: Row): unknown[] | HookReply {
  if (!isUuid(a.id)) return invalidField("id");
  if (Object.keys(body).length === 0) return invalidField("version");
  return datesCheck(body) ?? [a.id, a.input["version"], JSON.stringify(body)];
}

export const createListHypotheses = (p: pg.Pool): Before =>
  hypFn(p, "仮説の一覧を読む", "select app.hypothesis_list() as v", () => [], gotOf);

export const createCreateHypothesis = (p: pg.Pool): Before =>
  hypFn(
    p,
    "仮説を足す",
    "select app.hypothesis_create($1::jsonb) as v",
    (a) => {
      const measure = measureOf(a.input["measure"]);
      if (isReply(measure)) return measure;
      return (
        datesCheck(a.input) ?? [JSON.stringify({ ...without(a.input, ["measure"]), ...(measure ? { measure } : {}) })]
      );
    },
    madeOf,
  );

export const createUpdateHypothesis = (p: pg.Pool): Before =>
  hypFn(
    p,
    "仮説を直す",
    "select app.hypothesis_update($1, $2, $3::jsonb) as v",
    (a) => patchParams(a, without(a.input, ["version"])),
    foundOr(gotOf),
  );

export const createSetHypothesisStatus = (p: pg.Pool): Before =>
  hypFn(
    p,
    "仮説を採る・落とす",
    "select app.hypothesis_status($1, $2, $3) as v",
    (a) => (isUuid(a.id) ? [a.id, a.input["version"], a.input["action"]] : invalidField("id")),
    foundOr(gotOf),
  );

export const createRecordHypothesisResult = (p: pg.Pool): Before =>
  hypFn(
    p,
    "仮説の判定を残す",
    "select app.hypothesis_result($1, $2, $3::jsonb) as v",
    (a) => patchParams(a, without(a.input, ["version"])),
    foundOr(madeOf),
  );

export const createCreateHypothesisMeasure = (p: pg.Pool): Before =>
  hypFn(
    p,
    "施策を足す",
    "select app.hypothesis_measure_create($1, $2::jsonb) as v",
    (a) => {
      if (!isUuid(a.id)) return invalidField("id");
      const steps = stepsOf(a.input["steps"]);
      if (steps === null) return invalidField("steps");
      return datesCheck(a.input) ?? [a.id, JSON.stringify({ ...a.input, steps })];
    },
    foundOr(madeOf),
  );

export const createUpdateHypothesisMeasure = (p: pg.Pool): Before =>
  hypFn(
    p,
    "施策を直す",
    "select app.hypothesis_measure_update($1, $2, $3::jsonb) as v",
    (a) => patchParams(a, without(a.input, ["version"])),
    foundOr(gotOf),
  );

export const createCreateMeasureTicket = (p: pg.Pool): Before =>
  hypFn(
    p,
    "施策にチケットを足す",
    "select app.hypothesis_ticket_create($1, $2::jsonb) as v",
    (a) => (isUuid(a.id) ? (datesCheck(a.input) ?? [a.id, JSON.stringify(a.input)]) : invalidField("id")),
    foundOr(madeOf),
  );

export const createRequestHypothesisIdeas = (p: pg.Pool): Before =>
  hypFn(
    p,
    "仮説の案を頼む",
    "select app.hypothesis_ideas_request($1) as v",
    (a) => [a.input["goal_id"] ?? null],
    foundOr(madeOf),
  );
