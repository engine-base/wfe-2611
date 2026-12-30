// 一覧の表のまとめ方（K-2069・D-220.2・listTickets の group_by）。DB に触らない純粋な関数だけ。
//   入る行：絞り込みに合う行の全部（一覧と同じ）。親子の段は組まない（絞り込みの外の親も出さない）。
//   まとまり：状態（stage）は会社の段の並び、担当者（assignee）とグループ（scope）は名前の順。担当者なし・自分に見えないグループは最後（id が null）。
//   並び：まとまりの中は、選んだ並び（sort）のまま。まとまりを親・チケットを子にした木（tree.ts）で並べるので、続きの鍵も同じ物を使う：
//     続きは「前に返したまとまりの、前に返した行の後ろ」から始まり、まとまりの途中で切れても次の頁の頭でつながる。
//     まとまりの位置は、何番目かでなくまとまり自身の値（段の並びの番号・名前の字）で持つ：間にまとまりが増えても減ってもずれない。
//   まとまりは行（data・limit）に入れず、全部のまとまりの名前と件数を meta.groups に付ける（どの頁でも全部の分の値）
import { buildTree, compareKeys, type Bone, type Dir, type Tree, type TreeRow } from "./tree.js";

export const LIST_GROUPS = ["stage", "assignee", "scope"] as const;
export type ListGroup = (typeof LIST_GROUPS)[number];

/** 1 本目の文の 1 行。k0・k1 は並びの値（tree.ts の Bone と同じ） */
export interface ListGroupBone {
  id: string;
  k0: number | null;
  k1: number;
  groupId: string | null;
  groupName: string | null;
  /** 段の並びの番号（担当者・グループのまとめ方では null） */
  groupPosition: number | null;
}
export interface ListGroupHead {
  id: string | null;
  name: string | null;
  count: number;
}
export interface ListGroups {
  /** rows はチケットだけ（まとまりは byId にだけ在る） */
  tree: Tree;
  groupOf: ReadonlyMap<string, string | null>;
  groups: readonly ListGroupHead[];
}

/** 「なし」のまとまりの木の上の id（続きの鍵は 16 バイトの id しか持てないので、使われない全部 0 の uuid） */
const NONE_ID = "00000000-0000-0000-0000-000000000000";
/** 名前の 3 字分を 1 つの数にする（16 ビット × 3 ＝ 48 ビット。倍精度の数で正確に持てる） */
const CODE_BASE = 65_536;
const CODE_CHARS = 3;
function nameCode(name: string, from: number): number {
  let code = 0;
  for (let i = from; i < from + CODE_CHARS; i += 1)
    code = code * CODE_BASE + (i < name.length ? name.charCodeAt(i) : 0);
  return code;
}
/** まとまりの位置。どちらの向きの並びでも、まとまりは同じ順に並べる（向きが逆なら符号を返す）。k1 は大きい方が先（tree.ts） */
function positionOf(b: ListGroupBone, dir: Dir): { k0: number; k1: number } {
  if (b.groupId === null) return { k0: Infinity, k1: 0 };
  const sign = dir === "asc" ? 1 : -1;
  if (b.groupPosition !== null) return { k0: sign * b.groupPosition, k1: 0 };
  const name = b.groupName ?? "";
  return { k0: sign * nameCode(name, 0), k1: -nameCode(name, CODE_CHARS) };
}

export function buildListGroups(bones: readonly ListGroupBone[], dir: Dir): ListGroups {
  const heads = new Map<string, ListGroupHead>();
  const keys = new Map<string, TreeRow["key"]>();
  const rows: Bone[] = [];
  for (const b of bones) {
    const key = b.groupId ?? NONE_ID;
    const had = heads.get(key);
    heads.set(key, {
      id: b.groupId,
      name: b.groupId === null ? null : (b.groupName ?? ""),
      count: (had?.count ?? 0) + 1,
    });
    if (!had) keys.set(key, { ...positionOf(b, dir), id: key });
    rows.push({ id: b.id, parentId: key, context: false, k0: b.k0, k1: b.k1 });
  }
  const parents = [...heads.keys()].map((id): Bone => ({ id, parentId: null, context: true, k0: null, k1: 0 }));
  const whole = buildTree([...rows, ...parents], dir);
  // 木はまとまりを「中の一番先の行」の順に並べるので、まとまり自身の位置に置き換えて並べ直す
  const placed = whole.rows
    .filter((r) => heads.has(r.id))
    .map((r): TreeRow => ({ ...r, key: keys.get(r.id)! }))
    .sort((a, b) => compareKeys(a.key, b.key, dir));
  const inGroup = new Map(placed.map((p): [string, TreeRow[]] => [p.id, []]));
  for (const r of whole.rows) if (r.parentId !== null) inGroup.get(r.parentId)?.push(r);
  const ordered = placed.flatMap((p) => inGroup.get(p.id) ?? []);
  return {
    tree: {
      dir,
      rows: ordered,
      byId: new Map([...placed, ...ordered].map((r) => [r.id, r])),
      total: whole.total,
      contextTotal: 0,
    },
    groupOf: new Map(bones.map((b) => [b.id, b.groupId])),
    groups: placed.map((p) => heads.get(p.id)!),
  };
}
