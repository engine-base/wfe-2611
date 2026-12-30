// まとまりの見出しの共通の作り（ガント：gantt-groups.ts・一覧の表：list-groups.ts）。DB に触らない純粋な関数だけ。
//   まとまりは木（tree.ts）の一番上の親として入れる。担当者・マイルストーン・グループの無い行は「なし」のまとまり（id も name も null）
import type { Bone } from "./tree.js";

/** 「なし」のまとまりの木の上の id（続きの鍵は 16 バイトの id しか持てないので、使われない全部 0 の uuid） */
const NONE_ID = "00000000-0000-0000-0000-000000000000";

interface Grouped {
  groupId: string | null;
  groupName: string | null;
}
export interface GroupHead {
  id: string | null;
  name: string | null;
  count: number;
}

/** 行が入るまとまりの、木の上の id */
export const groupKeyOf = (b: Grouped): string => b.groupId ?? NONE_ID;

/** 1 行を足した後の見出し（had は今までの見出し。無ければ 1 件目） */
export const countIn = (b: Grouped, had: GroupHead | undefined): GroupHead => ({
  id: b.groupId,
  name: b.groupId === null ? null : (b.groupName ?? ""),
  count: (had?.count ?? 0) + 1,
});

/** まとまりを木の親にする（自分の位置は持たない） */
export const groupBones = (keys: Iterable<string>): Bone[] =>
  [...keys].map((id): Bone => ({ id, parentId: null, context: true, k0: null, k1: 0 }));
