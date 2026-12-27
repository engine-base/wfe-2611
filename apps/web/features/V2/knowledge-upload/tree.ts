// ナレッジ（作成でアップロード）の木の組み立て（K-2005・下絵）。状態を持たない関数だけ：
//   本体の見本の木（棚ごとの並び）に、この下絵で足したページ・フォルダを入れた場所へ差し込み、開き閉じを写す
import type { TreeNode } from "@/features/F9/knowledge/types";
import { KU_ROOT } from "./sample";
import type { KuPage, KuShelf } from "./views";

/** この下絵で足したフォルダ */
export interface KuFolder {
  id: string;
  name: string;
  shelf: KuShelf;
  /** 入れた場所（フォルダの id・棚の直下は root） */
  parent: string;
}

export interface KuTreeInput {
  shelf: KuShelf;
  pages: readonly KuPage[];
  folders: readonly KuFolder[];
  /** 押して開き閉じを替えたフォルダ */
  toggled: ReadonlySet<string>;
}

/** 棚の木：足したページ（上）・足したフォルダ・元の並び。足した物が入っているフォルダは開いた形から始める */
export function shelfTree(nodes: readonly TreeNode[], x: KuTreeInput, parent: string = KU_ROOT): TreeNode[] {
  const here = <T extends { shelf: KuShelf }>(list: readonly T[], at: (v: T) => string): T[] =>
    list.filter((v) => v.shelf === x.shelf && at(v) === parent);
  const folder = (id: string, name: string, open: boolean, children: readonly TreeNode[]): TreeNode => {
    const filled = x.pages.some((p) => p.shelf === x.shelf && p.folder === id);
    const base = open || filled;
    return { kind: "folder", id, name, open: x.toggled.has(id) ? !base : base, children: shelfTree(children, x, id) };
  };
  return [
    ...here(x.pages, (p) => p.folder).map((p): TreeNode => ({
      kind: "page",
      id: p.id,
      title: p.title,
      ...(p.draft ? { mark: "draft" as const } : {}),
    })),
    ...here(x.folders, (f) => f.parent).map((f) => folder(f.id, f.name, false, [])),
    ...nodes.map((n) => (n.kind === "folder" ? folder(n.id, n.name, Boolean(n.open), n.children) : n)),
  ];
}

/** 押したフォルダの開き閉じだけを写す（足す物の無い棚） */
export const toggledTree = (nodes: readonly TreeNode[], ids: ReadonlySet<string>): TreeNode[] =>
  nodes.map((n) =>
    n.kind === "folder"
      ? { ...n, open: ids.has(n.id) ? !n.open : Boolean(n.open), children: toggledTree(n.children, ids) }
      : n,
  );

/** 「入れる場所」の選択肢：棚の直下 → 棚の中のフォルダを木の順に（入れ子は「経理 › 請求」。本体の小窓と同じ並び） */
export function folderOptions(nodes: readonly TreeNode[], shelfName: string): { value: string; label: string }[] {
  const walk = (ns: readonly TreeNode[], path: readonly string[]): { value: string; label: string }[] =>
    ns.flatMap((n) => {
      if (n.kind !== "folder") return [];
      const next = [...path, n.name];
      return [{ value: n.id, label: next.join(" › ") }, ...walk(n.children, next)];
    });
  return [{ value: KU_ROOT, label: `（${shelfName}の棚の直下）` }, ...walk(nodes, [])];
}

/** フォルダまでの名前の並び（棚の直下・見つからない時は空） */
export function folderPath(nodes: readonly TreeNode[], id: string): string[] {
  for (const n of nodes) {
    if (n.kind !== "folder") continue;
    if (n.id === id) return [n.name];
    const below = folderPath(n.children, id);
    if (below.length > 0) return [n.name, ...below];
  }
  return [];
}
