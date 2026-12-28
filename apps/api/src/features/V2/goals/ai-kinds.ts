// 自分のAI が返す目標の案の、種類ごとの読み取り（K-2053・K-2054）。種類を足す時は、ここの並びに { kind, parse } を 1 つ足す。
//   parse は形が違えば null（口が 422 にして、仕事も案も変えない）。決めた欄だけで組み直し、知らない欄は残さない
import { isUuid } from "../../F3/embedding/shape.js";
import { isObj } from "../../F7/task-day/input.js";
import { HYPOTHESIS_AI_KINDS } from "../hypotheses/ai-kinds.js";

export interface GoalAiKind {
  kind: string;
  parse: (raw: Record<string, unknown>) => Record<string, unknown> | null;
}

export const TEXT_MAX = 2000;
export const ROWS_MAX = 200;
export const textOf = (v: unknown, max = TEXT_MAX): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s !== "" && [...s].length <= max ? s : null;
};

/** 着地の読み：{ text } */
const landing: GoalAiKind = {
  kind: "goal_landing",
  parse: (raw) => {
    const text = textOf(raw["text"]);
    return text === null ? null : { text };
  },
};
/** 逆算の案の配り直し：{ text, rows: [{ goal_id, value }] }。value は割合としてだけ使う（cascade.ts） */
const cascade: GoalAiKind = {
  kind: "goal_cascade",
  parse: (raw) => {
    const text = textOf(raw["text"]);
    const rows = raw["rows"];
    if (text === null || !Array.isArray(rows) || rows.length > ROWS_MAX) return null;
    const ok = rows.every((r) => isObj(r) && isUuid(r["goal_id"]) && typeof r["value"] === "number" && r["value"] >= 0);
    return ok ? { text, rows: rows.map((r) => ({ goal_id: r.goal_id, value: r.value })) } : null;
  },
};
const TO: readonly unknown[] = ["retarget", "self", "stop"];
/** 終える目標のチケットの振り分け：{ text, items: [{ ticket_id, to, goal_id }] } */
const settle: GoalAiKind = {
  kind: "goal_settle",
  parse: (raw) => {
    const text = textOf(raw["text"]);
    const items = raw["items"];
    if (text === null || !Array.isArray(items) || items.length > ROWS_MAX) return null;
    const ok = items.every(
      (r) =>
        isObj(r) && isUuid(r["ticket_id"]) && TO.includes(r["to"]) && (r["to"] !== "retarget" || isUuid(r["goal_id"])),
    );
    if (!ok) return null;
    return {
      text,
      items: items.map((r) => ({
        ticket_id: r.ticket_id,
        to: r.to,
        goal_id: r.to === "retarget" ? r.goal_id : null,
      })),
    };
  },
};

export const GOAL_AI_KINDS: readonly GoalAiKind[] = [landing, cascade, settle, ...HYPOTHESIS_AI_KINDS];
