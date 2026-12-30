// 一覧の表の行のまとまり（K-2069・D-220.2・D-220.4）。口（listTickets の group_by）の答えの meta.groups と行の group_id から、見出しと行の組にする。
//   行は口の並び（まとまりの順 → 選んだ並び）で届くので、同じ group_id の行を届いた順に集めるだけ：続きの分は前の分の同じ見出しの下に入る。
//   件数は口が数えた全部の数（まだ読んでいない行も入る）。口が見出しを返さなかったまとまりも、行は落とさず見出しの字を行から引く
import type { ListItem } from "./use-ticket-list";

/** 口の group_by の値 */
export type RowGroupBy = "stage" | "assignee" | "scope";
export interface RowGroupHead {
  id: string | null;
  name: string | null;
  count: number;
}
export interface RowGroups {
  by: RowGroupBy;
  heads: readonly RowGroupHead[];
}
export interface RowGroup {
  /** 見出しの鍵（なしのまとまりは "none"） */
  key: string;
  label: string;
  /** 口が数えた件数（見出しが無ければ null） */
  count: number | null;
  rows: ListItem[];
}

const NONE_LABEL: Readonly<Record<RowGroupBy, string>> = {
  stage: "状態なし",
  assignee: "担当者なし",
  scope: "ほかのグループ",
};

const isHead = (v: unknown): v is RowGroupHead => {
  if (typeof v !== "object" || v === null) return false;
  const h = v as Record<string, unknown>;
  const text = (x: unknown) => x === null || typeof x === "string";
  return text(h["id"]) && text(h["name"]) && Number.isInteger(h["count"]);
};

/** 答えの meta.groups（形の違う物は捨てる） */
export function rowGroupsOf(by: RowGroupBy, meta: Record<string, unknown>): RowGroups {
  const raw = meta["groups"];
  return { by, heads: Array.isArray(raw) ? raw.filter(isHead) : [] };
}

const nameFromRow = (by: RowGroupBy, row: ListItem): string | undefined =>
  by === "stage" ? row.stage?.name : by === "assignee" ? row.assignee?.display_name : undefined;

export function groupRows(rows: readonly ListItem[], groups: RowGroups): RowGroup[] {
  const heads = new Map(groups.heads.map((h) => [h.id, h]));
  const byId = new Map<string | null, ListItem[]>();
  for (const row of rows) {
    const id = row.group_id ?? null;
    const mine = byId.get(id);
    if (mine) mine.push(row);
    else byId.set(id, [row]);
  }
  return [...byId].map(([id, mine]) => {
    const head = heads.get(id);
    const name = id === null ? null : (head?.name ?? nameFromRow(groups.by, mine[0]!));
    return { key: id ?? "none", label: name || NONE_LABEL[groups.by], count: head?.count ?? null, rows: mine };
  });
}
