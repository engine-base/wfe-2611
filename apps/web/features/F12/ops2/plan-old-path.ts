// 古い道 /ops/skills/plans とその下から、新しい道 /ops/plans の同じ下の道へ送る時の行き先（K-2030）。
//   プランは配るものの外に出た（決める人 2026-12-27）。問い合わせの字（?plan= ・ ?kind= など）はそのまま付ける。画面の外の純粋な関数だけ
import type { Route } from "next";
import { PLANS_PATH } from "./plan-crumbs-shape";

export type OldQuery = Readonly<Record<string, string | string[] | undefined>>;

/** 下の道（""・"/history"・"/mcp"・"/new"・"/proposals/<id>"）と問い合わせの字から、新しい道を作る */
export function planNewPath(tail: string, query: OldQuery = {}): Route {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (typeof v === "string") q.append(k, v);
    else if (Array.isArray(v)) for (const one of v) q.append(k, one);
  }
  const s = q.toString();
  return `${PLANS_PATH}${tail}${s === "" ? "" : `?${s}`}` as Route;
}
