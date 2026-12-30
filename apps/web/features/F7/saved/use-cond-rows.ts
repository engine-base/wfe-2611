"use client";
// 条件を組む（詳しく）の行と「まとまり」の状態（K-478・K-2055）。口は呼ばない。行の形と欄への直し方は filter-params.ts。
//   まとまりは、今の URL に在る物（initialGroups）から始める（「この条件で見る」は欄を全部替えるので、出しておかないと黙って消える）
import { useEffect, useRef, useState } from "react";
import { GROUP_MAX, GROUP_ROW_MAX, type CondGroup, type GroupJoin } from "@/features/F4/ticket-list/cond-groups";
import { condOpsOf, rowsOfGroups, type CondFieldKey, type CondGroupRows, type CondRow } from "./filter-params";

/** 行の印（id）の無い条件の行：AI の案（K-2070） */
export type CondRowSeed = Omit<CondRow, "id">;

/** 行の並び 1 つ（まとまりの外の並びか、まとまり 1 つの中）と、その直し方 */
export interface RowStore {
  rows: readonly CondRow[];
  add: () => void;
  patch: (id: number, next: Partial<CondRow>) => void;
  setField: (id: number, v: string) => void;
  remove: (id: number) => void;
}
export interface GroupStore extends RowStore {
  id: number;
  join: GroupJoin;
  setJoin: (join: GroupJoin) => void;
  /** まとまりごと外す */
  drop: () => void;
  /** 行が上限に届いた */
  full: boolean;
}
interface GroupState extends CondGroupRows {
  id: number;
}

const blank = (id: number): CondRow => ({ id, field: "", op: "", value: "", from: "", to: "" });

export function useCondRows(
  onNeedStages: (() => void) | undefined,
  fieldValues: readonly string[],
  initialGroups: readonly CondGroup[],
  proposal?: readonly CondRowSeed[],
) {
  const seq = useRef(0);
  const nextId = () => ++seq.current;
  const [rows, setRows] = useState<readonly CondRow[]>([]);
  const [groups, setGroups] = useState<readonly GroupState[]>(() =>
    rowsOfGroups(initialGroups, nextId).map((g) => ({ ...g, id: nextId() })),
  );

  // AI の案が替わったら、今の行とまとまりを案に入れ替える（渡さない一覧では何も起きない・K-2070）
  const needStages = useRef(onNeedStages);
  needStages.current = onNeedStages;
  useEffect(() => {
    if (!proposal) return;
    setRows(proposal.map((r) => ({ ...r, id: ++seq.current })));
    setGroups([]);
    if (proposal.some((r) => r.field === "stage")) needStages.current?.();
  }, [proposal]);

  const storeOf = (
    list: readonly CondRow[],
    change: (next: (cur: readonly CondRow[]) => readonly CondRow[]) => void,
  ): RowStore => {
    const patch = (id: number, next: Partial<CondRow>) =>
      change((cur) => cur.map((r) => (r.id === id ? { ...r, ...next } : r)));
    return {
      rows: list,
      patch,
      add: () => {
        const row = blank(nextId());
        change((cur) => [...cur, row]);
      },
      setField: (id, v) => {
        const field = (fieldValues.includes(v) ? v : "") as CondFieldKey | "";
        if (field === "stage") onNeedStages?.();
        patch(id, { field, op: condOpsOf(field)[0] ?? "", value: "", from: "", to: "" });
      },
      remove: (id) => change((cur) => cur.filter((r) => r.id !== id)),
    };
  };

  const groupStore = (g: GroupState): GroupStore => ({
    // 最後の行を外したら、まとまりごと外す（空のまとまりを残さない）
    ...storeOf(g.rows, (next) =>
      setGroups((cur) =>
        cur.map((x) => (x.id === g.id ? { ...x, rows: next(x.rows) } : x)).filter((x) => x.rows.length > 0),
      ),
    ),
    id: g.id,
    join: g.join,
    setJoin: (join) => setGroups((cur) => cur.map((x) => (x.id === g.id ? { ...x, join } : x))),
    drop: () => setGroups((cur) => cur.filter((x) => x.id !== g.id)),
    full: g.rows.length >= GROUP_ROW_MAX,
  });

  return {
    top: storeOf(rows, setRows),
    groups: groups.map(groupStore),
    addGroup: () => {
      const group: GroupState = { id: nextId(), join: "any", rows: [blank(nextId())] };
      setGroups((cur) => (cur.length < GROUP_MAX ? [...cur, group] : cur));
    },
    groupsFull: groups.length >= GROUP_MAX,
  };
}
