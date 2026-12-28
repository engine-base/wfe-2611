// 運営：配るもの の口（K-2032・getOpsCatalog ほか）の答えの形。どの口も同じ形（一覧の全部）を返す。値だけ（口は呼ばない）。
//   行 1 つ＝スキル・フック・テンプレのどれか。draft＝まだ出していない直し・versions＝出した版（新しい順）
import type { HookAction, HookScope } from "./hooks";
import type { AbilityBody } from "./abilities";
import type { SkillFolder } from "./skill-folder";
import type { TemplateDesign } from "./template-design";
import type { TemplateSource } from "./template-file";

export type CatalogKind = "skill" | "hook" | "template";
export type Content = Readonly<Record<string, unknown>>;

export interface CatalogVersion {
  version: number;
  at: string;
  note: string;
  content: Content;
}
export interface CatalogDraft {
  name: string;
  plan_ids: readonly string[];
  content: Content;
  note: string;
  at: string;
}
export interface CatalogItem {
  id: string;
  kind: CatalogKind;
  name: string;
  state: "draft" | "live" | "stopped";
  version: number;
  plan_ids: readonly string[];
  tag_ids: readonly string[];
  /** 配ってあるワークスペースの数（フックは画面が数える） */
  using: number;
  rev: number;
  stopped_at: string | null;
  created_at: string;
  draft: CatalogDraft | null;
  versions: readonly CatalogVersion[];
}
export interface OpsCatalog {
  items: readonly CatalogItem[];
  tags: readonly { id: string; mark: string | null; name: string; color_key: string }[];
  plans: readonly { id: string; name: string }[];
  workspaces: readonly { id: string; name: string; plan_id: string | null }[];
  changed_id: string | null;
}

/** 送る中身（種類ごと） */
export interface SkillContent {
  summary: string;
  body: Pick<AbilityBody, "what" | "steps" | "checks" | "done" | "goal">;
  folder: SkillFolder;
  out: "inside" | "approval";
  login?: string;
  templates: readonly string[];
}
export interface HookContent {
  action: HookAction;
  scope: HookScope;
  target_id: string | null;
  message: string;
  why: string;
  cond: string;
}
export interface TemplateContent {
  base: string;
  design: TemplateDesign;
  source?: TemplateSource;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isRows = (v: unknown, test: (r: Record<string, unknown>) => boolean): boolean =>
  Array.isArray(v) && v.every((r) => isObj(r) && test(r));

const isDraft = (v: unknown): boolean =>
  v === null ||
  (isObj(v) && isStr(v["name"]) && isStrs(v["plan_ids"]) && isObj(v["content"]) && isStr(v["note"]) && isStr(v["at"]));
const isItem = (r: Record<string, unknown>): boolean =>
  isStr(r["id"]) &&
  (r["kind"] === "skill" || r["kind"] === "hook" || r["kind"] === "template") &&
  isStr(r["name"]) &&
  (r["state"] === "draft" || r["state"] === "live" || r["state"] === "stopped") &&
  typeof r["version"] === "number" &&
  isStrs(r["plan_ids"]) &&
  isStrs(r["tag_ids"]) &&
  typeof r["using"] === "number" &&
  typeof r["rev"] === "number" &&
  isStr(r["created_at"]) &&
  isDraft(r["draft"]) &&
  isRows(r["versions"], (v) => typeof v["version"] === "number" && isStr(v["note"]) && isObj(v["content"]));

/** 口の答えが、画面の読める形か（違えば信じない） */
export const isOpsCatalog = (v: unknown): v is OpsCatalog =>
  isObj(v) &&
  isRows(v["items"], isItem) &&
  isRows(v["tags"], (t) => isStr(t["id"]) && isStr(t["name"]) && isStr(t["color_key"])) &&
  isRows(v["plans"], (p) => isStr(p["id"]) && isStr(p["name"])) &&
  isRows(v["workspaces"], (w) => isStr(w["id"]) && isStr(w["name"]));
