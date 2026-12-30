"use client";
// グループの一覧の既定の見え方（K-2069・D-220.3）。外枠の答えのグループの行（list_view・can_set_list_view）を読み、口 setScopeListView で決める・やめる。
//   効き方：自分で変えた物（このブラウザの覚え・URL の並べ方）が在ればそれが勝ち、無い物だけに既定が効く（呼ぶ側が fallback に渡す）。
//   決めた後は、外枠の問い合わせの手元の答えだけを直す（外枠の口を読み直さない）。押している間は押せない・失敗したら前のまま訳を出す
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { PAGE_ERROR, errorCodeOf, errorText } from "@/components/k/error-of";
import type { Density } from "@/features/F7/saved/use-list-density";
import { call } from "@/lib/api/call";
import { SCOPES_KEY, type ScopeRow, type ShellData } from "../create-ticket/ticket-shell";
import { ALL_SORTS } from "./list-sorts";
import { columnsFrom, type ColumnKey } from "./list-columns";
import type { ListGroup } from "./use-list-group";

/** 見え方の 4 つ（まとめる・1 行の高さ・並べ方・出す列） */
export interface ListLook {
  group: ListGroup;
  density: Density;
  sort: string;
  columns: ColumnKey[];
}

/** 画面の「まとめる」 ↔ 口の group_by */
const GROUP_WORD = { family: "family", state: "stage", owner: "assignee", none: "none" } as const;
const GROUP_OF: Readonly<Record<string, ListGroup>> = {
  family: "family",
  stage: "state",
  assignee: "owner",
  none: "none",
};

/** 口の list_view を読む。知らない言葉が在れば既定は無い物とする（前の版・後の版の値で画面を壊さない） */
export function parseLook(raw: unknown): ListLook | null {
  if (typeof raw !== "object" || raw === null) return null;
  const v = raw as Record<string, unknown>;
  const group = GROUP_OF[String(v["group_by"])];
  const density = v["density"];
  const sort = ALL_SORTS.find((s) => s.value === v["sort"])?.value;
  const columns = v["columns"];
  if (!group || !sort || (density !== "normal" && density !== "tight") || !Array.isArray(columns)) return null;
  return { group, density, sort, columns: columnsFrom(columns.filter((c): c is string => typeof c === "string")) };
}

export const sameLook = (a: ListLook, b: ListLook): boolean =>
  a.group === b.group &&
  a.density === b.density &&
  a.sort === b.sort &&
  a.columns.length === b.columns.length &&
  a.columns.every((c, i) => c === b.columns[i]);

export interface GroupDefault {
  /** 今のグループの既定（決めていない・グループを選んでいなければ null） */
  look: ListLook | null;
  /** 押せない訳（押せるなら null） */
  why: string | null;
  busy: boolean;
  /** 失敗の文（無ければ null） */
  error: string | null;
  /** 見え方を既定にする（null で既定をやめる） */
  save: (look: ListLook | null) => void;
}

/** 外枠の手元の答えの 1 行だけを直す */
const patched = (cur: ShellData | undefined, id: string, listView: unknown): ShellData | undefined =>
  cur && { ...cur, rows: cur.rows.map((r) => (r.id === id ? { ...r, list_view: listView } : r)) };

export function useGroupDefault(row: ScopeRow | null): GroupDefault {
  const qc = useQueryClient();
  const raw = row?.list_view;
  const look = useMemo(() => parseLook(raw), [raw]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const sending = useRef(false);
  const id = row?.id ?? null;
  const save = useCallback(
    (next: ListLook | null) => {
      if (id === null || sending.current) return;
      sending.current = true;
      setBusy(true);
      setError(null);
      const body = next
        ? {
            on: true,
            group_by: GROUP_WORD[next.group],
            density: next.density,
            sort: next.sort,
            columns: [...next.columns],
          }
        : { on: false };
      const fail = (code: string) => setError({ id, text: errorText(code).title });
      void call("setScopeListView", { params: { id }, body, screenId: "tickets" })
        .then((r) => {
          if (!r.ok) return fail(errorCodeOf(r));
          const saved = (r.data as { list_view?: unknown }).list_view ?? null;
          qc.setQueryData<ShellData>(SCOPES_KEY, (cur) => patched(cur, id, saved));
        })
        .catch(() => fail(PAGE_ERROR.down))
        .finally(() => {
          sending.current = false;
          setBusy(false);
        });
    },
    [id, qc],
  );
  const why =
    row === null
      ? "グループを選んだ一覧で使えます"
      : row.can_set_list_view === true
        ? null
        : "グループの既定にできるのはマネージャーです";
  return { look, why, busy, error: error?.id === id ? (error?.text ?? null) : null, save };
}
