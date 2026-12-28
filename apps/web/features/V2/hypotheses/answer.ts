// 仮説と施策の口（K-2054・listHypotheses ほか）の答えの形と、受け取る時の確かめ。鍵は契約 HypothesisBoard・Hypothesis と同じ。
//   goals は K-2053 の app.goal_rows の行（features/V2/goals/goal-shape の GoalRow）
import type { GoalRow } from "@/features/V2/goals/goal-shape";
import type { HypStatus } from "./detail";

export interface Person {
  id: string;
  name: string;
  ai: boolean;
}
export interface MeasureTicket {
  id: string;
  number: string | null;
  title: string;
  done: boolean;
  due_on: string | null;
  start_on: string | null;
  stage: string | null;
  color_key: string | null;
  owner: Person | null;
}
export interface MeasureItem {
  id: string;
  title: string;
  owner: Person | null;
  budget_yen: number | null;
  cost_yen: number | null;
  starts_on: string | null;
  ends_on: string | null;
  /** 採るとチケットになる題（採った後は空） */
  draft_steps: string[];
  version: number;
  minutes: number | null;
  tickets: MeasureTicket[];
}
export interface HypResult {
  id: string;
  value: number | null;
  verdict: "worked" | "failed" | "unknown";
  effect: number | null;
  confidence: "low" | "middle" | "high" | null;
  sample_size: number | null;
  note: string | null;
  at: string;
  by: Person | null;
}
export interface HypItem {
  id: string;
  goal_id: string;
  need: string | null;
  title: string;
  reason: string | null;
  status: HypStatus;
  source: string;
  created_by: Person | null;
  created_at: string;
  owner: Person | null;
  mine: boolean;
  can_edit: boolean;
  version: number;
  metric: string | null;
  unit: string | null;
  baseline: number | null;
  target: number | null;
  judge_on: string | null;
  judged_at: string | null;
  adopted_at: string | null;
  learned: string | null;
  results: HypResult[];
  measures: MeasureItem[];
}
/** 自分のAI に頼んだ案（ref は目標の id か all） */
export interface IdeaNote {
  ref: string;
  state: "pending" | "ready" | "failed";
  text: string | null;
  failed_reason: string | null;
  requested_at: string | null;
  done_at: string | null;
}
export interface HypBoard {
  today: string;
  goals: GoalRow[];
  items: HypItem[];
  people: Person[];
  ideas: IdeaNote[];
}

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** 仮説 1 件か（画面が読む鍵が在るか） */
export const isHypItem = (v: unknown): v is HypItem =>
  isObj(v) &&
  typeof v["id"] === "string" &&
  typeof v["goal_id"] === "string" &&
  typeof v["title"] === "string" &&
  typeof v["status"] === "string" &&
  typeof v["version"] === "number" &&
  Array.isArray(v["results"]) &&
  Array.isArray(v["measures"]);

export const isHypBoard = (v: unknown): v is HypBoard =>
  isObj(v) &&
  typeof v["today"] === "string" &&
  [v["goals"], v["people"], v["ideas"]].every(Array.isArray) &&
  Array.isArray(v["items"]) &&
  v["items"].every(isHypItem);
