// 運営：スキルに付けるタグのマスター（K-2032）の並びの確かめ。形・字数・色・同じ名前だけを見る（在る id か・印の付いたタグが残っているかは DB が見る）
import { COLOR_KEYS } from "@kaname/contracts";
import { isUuid } from "../../F3/embedding/shape.js";
import { isObj, type Json } from "./content.js";

export const TAG_NAME_MAX = 20;
const colors: readonly string[] = COLOR_KEYS;

/** 送られた並び → DB に渡す並び（id が無い行は足す）。形に合わなければ null */
export function tagsOf(v: unknown): Json[] | null {
  if (!Array.isArray(v)) return null;
  const rows: Json[] = [];
  for (const t of v as unknown[]) {
    if (!isObj(t) || Object.keys(t).some((k) => !["id", "name", "color_key"].includes(k))) return null;
    const { id, name, color_key: color } = t;
    if (id !== undefined && !isUuid(id)) return null;
    if (typeof name !== "string" || typeof color !== "string" || !colors.includes(color)) return null;
    const clean = name.trim();
    if (clean === "" || Array.from(clean).length > TAG_NAME_MAX) return null;
    rows.push({ id: typeof id === "string" ? id.toLowerCase() : null, name: clean, color_key: color });
  }
  const distinct = (xs: readonly unknown[]): boolean => new Set(xs).size === xs.length;
  return distinct(rows.map((r) => r["name"])) && distinct(rows.flatMap((r) => (r["id"] ? [r["id"]] : [])))
    ? rows
    : null;
}
