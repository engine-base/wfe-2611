// ガントのまとめ方「担当者」「マイルストーン」の行の組み替え（K-2040 の下見）。口を呼ばない・渡された行だけで組む。
//   見出しの行は今ある親の帯（kind: parent）をそのまま使う：題は「名前（件数）」・期間は中の行の一番早い開始から一番遅い期限まで・番号が無いので押しても開かない。
//   中の行は開始の早い順。親子の段はこの時は出さない。まとめる値の無い行は最後の「…なし」に入れる
import { colorOf } from "@/components/k/color-of";
import type { GanttRow } from "./gantt-chart";

export interface GroupKey {
  id: string;
  name: string;
}

const NONE = "none";
const lastOf = (r: GanttRow): number => (r.end ?? r.start).getTime();

/** keyOf が null を返した行は noneName の組へ。旗の行（milestone）と、絞り込みの外の親（ctx）は出さない */
export function groupRows(
  rows: readonly GanttRow[],
  keyOf: (row: GanttRow) => GroupKey | null,
  noneName: string,
): GanttRow[] {
  const groups = new Map<string, { key: GroupKey; rows: readonly GanttRow[] }>();
  for (const r of rows) {
    if (r.kind === "milestone" || r.ctx) continue;
    const key = keyOf(r) ?? { id: NONE, name: noneName };
    groups.set(key.id, { key, rows: [...(groups.get(key.id)?.rows ?? []), r] });
  }
  const none = groups.get(NONE);
  const ordered = [...[...groups.values()].filter((g) => g !== none), ...(none ? [none] : [])];
  return ordered.flatMap(({ key, rows: mine }) => {
    const id = `group:${key.id}`;
    const head: GanttRow = {
      id,
      title: `${key.name}（${mine.length}）`,
      owner: "",
      stage: "",
      color: colorOf(null),
      kind: "parent",
      start: new Date(Math.min(...mine.map((r) => r.start.getTime()))),
      end: new Date(Math.max(...mine.map(lastOf))),
    };
    const inner = [...mine]
      .sort((a, b) => a.start.getTime() - b.start.getTime() || lastOf(a) - lastOf(b))
      .map((r): GanttRow => ({ ...r, kind: "task", parentId: id }));
    return [head, ...inner];
  });
}
