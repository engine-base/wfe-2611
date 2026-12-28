// 自分のAI が返す「仮説の案」と「ふりかえりの読み」の読み取り（K-2054・D-210.7）。K-2053 の一覧（features/V2/goals/ai-kinds.ts の GOAL_AI_KINDS）に並べて使う。
//   parse は形が違えば null（口が 422 にして、仕事も案も変えない）。決めた欄だけで組み直し、知らない欄は残さない。
//   目標が頼んだ人に見える物かは DB が確かめる（app.hypothesis_ideas_land・画面は読みを自分に見える目標にだけ付ける）
import { charLength, isObj, isRealDate, isUuid, type Row } from "../records/input.js";
import { TITLE_MAX, isYen, stepsOf } from "./input.js";

interface AiKind {
  readonly kind: string;
  readonly parse: (raw: Record<string, unknown>) => Record<string, unknown> | null;
}

const IDEAS_MAX = 5;
const IDEA_STEPS_MAX = 5;
const READING_MAX = 200;
const AMOUNT_MAX = 999_999_999_999;
const VERDICTS: readonly unknown[] = ["worked", "failed", "unknown"];

const text = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s !== "" && charLength(s) <= max ? s : null;
};
/** 無くてもよい欄：無ければ null・在るのに形が違えば undefined */
const orNull = <T>(v: unknown, read: (v: unknown) => T | null): T | null | undefined =>
  v === undefined || v === null || v === "" ? null : (read(v) ?? undefined);
const numberOf = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= AMOUNT_MAX ? v : null;
const dateOf = (v: unknown): string | null => (typeof v === "string" && isRealDate(v) ? v : null);
const yenOf = (v: unknown): number | null => (isYen(v) ? (v as number) : null);

/** 欄が全部読めた時だけ、その物を返す（1 つでも undefined か、要る欄が null なら null） */
function whole<T extends Row>(row: T, required: readonly (keyof T)[]): T | null {
  if (Object.values(row).some((v) => v === undefined)) return null;
  return required.some((k) => row[k] === null) ? null : row;
}

function measureIdea(v: unknown): Row | null | undefined {
  if (v === undefined || v === null) return null;
  if (!isObj(v)) return undefined;
  const steps = stepsOf(v["steps"]);
  if (steps === null || steps.length > IDEA_STEPS_MAX) return undefined;
  const starts_on = orNull(v["starts_on"], dateOf);
  const ends_on = orNull(v["ends_on"], dateOf);
  if (starts_on && ends_on && ends_on < starts_on) return undefined;
  const title = text(v["title"], TITLE_MAX);
  return (
    whole({ title, budget_yen: orNull(v["budget_yen"], yenOf), starts_on, ends_on, steps }, ["title"]) ?? undefined
  );
}

function idea(v: unknown): Row | null {
  if (!isObj(v) || !isUuid(v["goal_id"])) return null;
  return whole(
    {
      goal_id: v["goal_id"],
      need: orNull(v["need"], (x) => text(x, 200)),
      title: text(v["title"], TITLE_MAX),
      reason: orNull(v["reason"], (x) => text(x, 2000)),
      metric: orNull(v["metric"], (x) => text(x, 60)),
      unit: orNull(v["unit"], (x) => text(x, 20)),
      baseline: orNull(v["baseline"], numberOf),
      target: orNull(v["target"], numberOf),
      judge_on: orNull(v["judge_on"], dateOf),
      measure: measureIdea(v["measure"]),
    },
    ["title"],
  );
}

/** 全部の行が読めた並び。1 行でも形が違えば null */
function rowsOf(v: unknown, max: number, read: (v: unknown) => Row | null): Row[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const rows = v.map(read);
  return rows.every((r): r is Row => r !== null) ? rows : null;
}

/** 仮説の案：{ text, items: [{ goal_id, need, title, reason, metric, unit, baseline, target, judge_on, measure }] } */
const ideas: AiKind = {
  kind: "hypothesis_ideas",
  parse: (raw) => {
    const said = text(raw["text"], 2000);
    const items = rowsOf(raw["items"], IDEAS_MAX, idea);
    return said === null || items === null || items.length === 0 ? null : { text: said, items };
  },
};

const readingRow = (v: unknown): Row | null =>
  isObj(v) && isUuid(v["goal_id"]) ? whole({ goal_id: v["goal_id"], text: text(v["text"], 2000) }, ["text"]) : null;
const factorRow = (v: unknown): Row | null =>
  isObj(v) && isUuid(v["goal_id"]) && VERDICTS.includes(v["verdict"])
    ? whole(
        {
          goal_id: v["goal_id"],
          title: text(v["title"], 200),
          verdict: v["verdict"],
          note: orNull(v["note"], (x) => text(x, 2000)),
        },
        ["title"],
      )
    : null;

/** ふりかえりの読み：{ summary, rows: [{ goal_id, text }], factors: [{ goal_id, title, verdict, note }] } */
const reading: AiKind = {
  kind: "review_reading",
  parse: (raw) => {
    const summary = text(raw["summary"], 2000);
    const rows = rowsOf(raw["rows"], READING_MAX, readingRow);
    const factors = rowsOf(raw["factors"] ?? [], READING_MAX, factorRow);
    return summary === null || rows === null || factors === null ? null : { summary, rows, factors };
  },
};

export const HYPOTHESIS_AI_KINDS: readonly AiKind[] = [ideas, reading];
