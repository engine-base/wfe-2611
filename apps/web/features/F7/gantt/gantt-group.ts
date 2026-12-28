// ガントのまとめ方「担当者」「マイルストーン」の行の組み替え（K-2040 の下見・K-2056 で本番）。口を呼ばない・渡された行だけで組む。
//   本番（groupedRows）：まとまりの順・件数・範囲と、中の行の順は口の答え（gantt_group・meta.groups）のまま。届いた行の在るまとまりだけ見出しを出す。
//   下見（groupRows）：見本の行から件数・範囲も作る
//   見出しの行は今ある親の帯（kind: parent）をそのまま使う：題は「名前（件数）」・期間は中の行の一番早い開始から一番遅い期限まで・番号が無いので押しても開かない。
//   中の行は開始の早い順。親子の段はこの時は出さない。まとめる値の無い行は最後の「…なし」に入れる
import { colorOf } from "@/components/k/color-of";
import type { GanttGroupBy, GanttRow } from "./gantt-chart";
import type { GanttGroup, GanttItem, Grouped } from "./gantt-read";

export interface GroupKey {
  id: string;
  name: string;
}

const NONE = "none";
const lastOf = (r: GanttRow): number => (r.end ?? r.start).getTime();

/** 見出しの行：親の帯・番号なし（押しても開かない）・動かせない */
const headRow = (id: string, name: string, count: number, start: Date, end: Date): GanttRow => ({
  id,
  title: `${name}（${count}）`,
  owner: "",
  stage: "",
  color: colorOf(null),
  kind: "parent",
  locked: true,
  start,
  end,
});

/** 口のまとめ方と、選ぶ欄の字・値の無いまとまりの名前 */
export const GROUP_LABEL: Readonly<Record<GanttGroup, GanttGroupBy>> = {
  assignee: "担当者",
  milestone: "マイルストーン",
};
const NONE_NAME: Readonly<Record<GanttGroup, string>> = {
  assignee: "担当者なし",
  milestone: "マイルストーンなし",
};
/** URL の欄（gantt_by）と、選ぶ欄の字から口の値へ */
export const GROUP_KEYS_URL = ["gantt_by"] as const;
export const parseGroup = (raw: Readonly<Record<string, string>>): GanttGroup | null => {
  const v = raw["gantt_by"];
  return v === "assignee" || v === "milestone" ? v : null;
};
export const formatGroup = (g: GanttGroup | null): Record<string, string> => (g ? { gantt_by: g } : {});
export const groupOfLabel = (label: GanttGroupBy): GanttGroup | null =>
  label === GROUP_LABEL.assignee ? "assignee" : label === GROUP_LABEL.milestone ? "milestone" : null;

const headId = (by: GanttGroup, id: string | null): string => `group:${by}:${id ?? NONE}`;
const localDate = (ymd: string): Date =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));

/** 本番の行：届いた行（items と同じ並びの bars）を、まとまりの見出しの下に置く */
export function groupedRows(
  items: readonly GanttItem[],
  bars: readonly GanttRow[],
  { by, heads }: Grouped,
): GanttRow[] {
  const groupOf = new Map(items.map((r) => [r.id, headId(by, r.group_id ?? null)] as const));
  const inside = new Map<string, GanttRow[]>();
  for (const b of bars) {
    const id = groupOf.get(b.id);
    if (id === undefined) continue;
    inside.set(id, [...(inside.get(id) ?? []), { ...b, kind: "task", parentId: id }]);
  }
  return heads.flatMap((h) => {
    const id = headId(by, h.id);
    const mine = inside.get(id);
    if (!mine) return [];
    const name = h.id === null ? NONE_NAME[by] : (h.name ?? "") || "名前なし";
    return [headRow(id, name, h.count, localDate(h.start), localDate(h.end)), ...mine];
  });
}

/** 開け閉めで見える行を数えるための、行と見出しのつながり */
export function groupLinks(items: readonly GanttItem[], by: GanttGroup): { id: string; parentId: string | null }[] {
  const rows = items.map((r) => ({ id: r.id, parentId: headId(by, r.group_id ?? null) }));
  return [...[...new Set(rows.map((r) => r.parentId))].map((id) => ({ id, parentId: null })), ...rows];
}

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
    const head = headRow(
      id,
      key.name,
      mine.length,
      new Date(Math.min(...mine.map((r) => r.start.getTime()))),
      new Date(Math.max(...mine.map(lastOf))),
    );
    const inner = [...mine]
      .sort((a, b) => a.start.getTime() - b.start.getTime() || lastOf(a) - lastOf(b))
      .map((r): GanttRow => ({ ...r, kind: "task", parentId: id }));
    return [head, ...inner];
  });
}
