// ガントのまとめ方（K-2056・listTickets の gantt=true に gantt_group を付けた読み）。DB に触らない純粋な関数だけ。
//   入る行：絞り込みに合う期限のある行だけ（期限の無い親・絞り込みの外の親・マイルストーンの旗は出さない）。親子の段も出さない。
//   まとまり：担当者（assignee）かマイルストーン（milestone）ごと。どちらも無い行は、最後の「なし」のまとまり（id が null）。
//   並び：まとまりは中の一番早い開始の順（「なし」はいつも最後）。中の行は開始（無ければ期限）の早い順 → 期限の早い順 → id。
//   まとまりを親・チケットを子にした木（tree.ts）で並べるので、続きの鍵（覚えた位置の後ろから続ける）も同じ物を使う。
//     まとまりは行（data・limit）に入れず、全部のまとまりの名前・件数・範囲を meta.groups に付ける（どの頁でも全部の分の値）
import type { Period, Span } from "./gantt.js";
import { buildTree, type Bone, type Tree } from "./tree.js";

export const GANTT_GROUPS = ["assignee", "milestone"] as const;
export type GanttGroup = (typeof GANTT_GROUPS)[number];

/** 1 本目の文の 1 行 */
export interface GroupBone {
  id: string;
  start: string | null;
  due: string;
  groupId: string | null;
  groupName: string | null;
}
/** 答えの meta.groups の 1 つ（「なし」は id も name も null） */
export interface GroupHead {
  id: string | null;
  name: string | null;
  count: number;
  start: string;
  end: string;
}
export interface GanttGroups {
  /** rows はチケットだけ（まとまりは byId にだけ在る） */
  tree: Tree;
  spans: ReadonlyMap<string, Span>;
  groupOf: ReadonlyMap<string, string | null>;
  groups: readonly GroupHead[];
  period: Period | null;
}

/** 「なし」のまとまりの木の上の id（続きの鍵は 16 バイトの id しか持てないので、使われない全部 0 の uuid） */
const NONE_ID = "00000000-0000-0000-0000-000000000000";
/** 「なし」の行の位置に足す日数（DB の date の日の数は 22 億まで＝必ずほかの後ろ） */
const NONE_AT = 1e10;
const DAY_MS = 86_400_000;
const dayNo = (ymd: string): number => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY_MS);
const min = (a: string, b: string): string => (a < b ? a : b);
const max = (a: string, b: string): string => (a > b ? a : b);
const spanOf = (b: GroupBone): Span => ({ start: b.start ?? b.due, end: b.due });

export function buildGanttGroups(bones: readonly GroupBone[]): GanttGroups {
  const heads = new Map<string, GroupHead>();
  const rows: Bone[] = [];
  let period: Period | null = null;
  for (const b of bones) {
    const { start, end } = spanOf(b);
    const [from, to] = [min(start, end), max(start, end)];
    const key = b.groupId ?? NONE_ID;
    const had = heads.get(key);
    heads.set(key, {
      id: b.groupId,
      name: b.groupId === null ? null : (b.groupName ?? ""),
      count: (had?.count ?? 0) + 1,
      start: had ? min(had.start, from) : from,
      end: had ? max(had.end, to) : to,
    });
    period = period ? { from: min(period.from, from), to: max(period.to, to) } : { from, to };
    const k0 = dayNo(start) + (b.groupId === null ? NONE_AT : 0);
    // k1 は大きい方が先（tree.ts）なので、期限の早い順は符号を返す
    rows.push({ id: b.id, parentId: key, context: false, k0, k1: -dayNo(end) });
  }
  const parents = [...heads.keys()].map((id): Bone => ({ id, parentId: null, context: true, k0: null, k1: 0 }));
  const whole = buildTree([...rows, ...parents], "asc");
  return {
    tree: { ...whole, rows: whole.rows.filter((r) => !heads.has(r.id)), contextTotal: 0 },
    spans: new Map(bones.map((b) => [b.id, spanOf(b)])),
    groupOf: new Map(bones.map((b) => [b.id, b.groupId])),
    groups: whole.rows.flatMap((r) => heads.get(r.id) ?? []),
    period,
  };
}
