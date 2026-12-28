// スキルの口の値 → 画面の部品 SkillsView の値（K-2021）。口は呼ばない（features/V2 の決まり）。
//   口 listMySkills の 1 行（SkillItemApi・鍵 11）と、口 listMySkillRuns の行（SkillRunApi・鍵 5）を受ける。時刻は日本の時刻で出す
import type { SkillOut, SkillRecent, SkillView } from "./views";

export interface SkillItemApi {
  id: string;
  key: string;
  name: string;
  summary: string;
  does: string;
  out: SkillOut;
  service: { name: string; linked: boolean } | null;
  version: number;
  released_at: string | null;
  in_use: boolean;
  workspace_off: boolean;
}
export interface SkillRunApi {
  id: string;
  ticket_id: string;
  ticket_title: string;
  note: string;
  used_at: string;
}
export interface SkillsMetaApi {
  count: number;
  using: number;
  can_manage: boolean;
}

/** 預けたログイン情報の画面 */
export const CREDENTIALS_HREF = "/settings/credentials";
const NO_DAY = "—";
const JST_MS = 9 * 60 * 60 * 1000;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";

export function isSkillItem(v: unknown): v is SkillItemApi {
  if (!isRow(v)) return false;
  const service = v["service"];
  return (
    isText(v["id"]) &&
    isText(v["name"]) &&
    isText(v["summary"]) &&
    isText(v["does"]) &&
    (v["out"] === "none" || v["out"] === "approval") &&
    (service === null || (isRow(service) && isText(service["name"]) && typeof service["linked"] === "boolean")) &&
    typeof v["version"] === "number" &&
    (v["released_at"] === null || isText(v["released_at"])) &&
    typeof v["in_use"] === "boolean" &&
    typeof v["workspace_off"] === "boolean"
  );
}
export function isSkillRun(v: unknown): v is SkillRunApi {
  return isRow(v) && isText(v["id"]) && isText(v["ticket_title"]) && isText(v["note"]) && isText(v["used_at"]);
}
export function isSkillsMeta(v: unknown): v is SkillsMetaApi {
  return isRow(v) && typeof v["can_manage"] === "boolean";
}

/** 日本の時刻の年・月・日・時・分（読めない時刻は null） */
function jstParts(iso: string): { y: string; mo: string; d: string; h: string; mi: string } | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const s = new Date(t + JST_MS).toISOString();
  return { y: s.slice(0, 4), mo: s.slice(5, 7), d: s.slice(8, 10), h: s.slice(11, 13), mi: s.slice(14, 16) };
}
/** 配った日：YYYY/MM/DD（無い・読めない時は「—」） */
export function dealtDay(iso: string | null): string {
  const p = iso === null ? null : jstParts(iso);
  return p ? `${p.y}/${p.mo}/${p.d}` : NO_DAY;
}
/** 使った時：月/日 時:分（月と日は頭の 0 を落とす） */
export function usedAt(iso: string): string {
  const p = jstParts(iso);
  return p ? `${Number(p.mo)}/${Number(p.d)} ${p.h}:${p.mi}` : NO_DAY;
}

const toRecent = (r: SkillRunApi): SkillRecent => ({
  id: r.id,
  title: r.ticket_title,
  note: `${usedAt(r.used_at)} · ${r.note}`,
});

export function toSkillView(item: SkillItemApi, runs: readonly SkillRunApi[]): SkillView {
  return {
    id: item.id,
    name: item.name,
    desc: item.summary,
    on: item.in_use,
    out: item.out,
    does: item.does,
    ...(item.service ? { service: { ...item.service, href: CREDENTIALS_HREF } } : {}),
    version: `第 ${item.version} 版`,
    dealtAt: dealtDay(item.released_at),
    recent: runs.map(toRecent),
    wsOff: item.workspace_off,
  };
}
