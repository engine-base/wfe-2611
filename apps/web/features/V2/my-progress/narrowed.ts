// 自分の目標の絞り込み（React を描かない関数だけ）
import type { TreeNode } from "@/features/V2/goals/tree";

export type Scope = "all" | "mine";

/** 範囲と言葉に合う行と、その上の目標だけを残す（木は親の後に子が並ぶ） */
export function narrowed(nodes: readonly TreeNode[], scope: Scope, query: string): readonly TreeNode[] {
  const q = query.trim().toLowerCase();
  if (scope === "all" && q === "") return nodes;
  const parent = new Map(nodes.map((n) => [n.id, n.parentId] as const));
  const keep = new Set<string>();
  for (const n of nodes) {
    if (scope === "mine" && !n.mine) continue;
    if (q !== "" && ![n.title, n.layer, n.owner.name].some((s) => s.toLowerCase().includes(q))) continue;
    for (let at: string | null | undefined = n.id; at && !keep.has(at); at = parent.get(at)) keep.add(at);
  }
  return nodes.filter((n) => keep.has(n.id));
}
