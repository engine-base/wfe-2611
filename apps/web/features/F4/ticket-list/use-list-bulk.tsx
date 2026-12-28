"use client";
// 一覧・グループの一覧で行を選び、担当者・期限・親チケットをまとめて変える（K-2055・D-211）。list-page.tsx は、返す物を表と帯の所に置くだけ。
//   四角：書けるグループの在る人だけ（グループの一覧では、そのグループに書ける人だけ）。役の答えを待つ間は空の升。最後の守りは口が 1 件ずつ見る
//   選んだ物は、今の絞り（place）の間だけ覚える。絞りを替えたら空から。手元の行に無くなった物は数えない
//   送った後：全部その値になったらお知らせだけ。ほかは分けて出し、変えられなかった物を選んだまま残す。どちらも一覧を読み直す
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useNotify } from "@/components/k";
import { catalogMessage } from "@/features/F5/approve-complete/message";
import { label as dayLabel } from "@/features/F7/due/due-dates";
import { useListNames } from "@/features/F7/saved/use-list-names";
import { call } from "@/lib/api/call";
import { CALENDAR_KEY, GANTT_KEY, TODAY_KEY } from "@/lib/api/master-keys";
import { SCOPES_KEY, readScopes } from "../create-ticket/ticket-shell";
import { useParentPick } from "../parent/use-parent-pick";
import { ParentDialog } from "../parent/views";
import { BulkFieldDialog, BulkResultDialog, targetsText } from "./bulk-dialog";
import {
  allDone,
  byState,
  refusedCode,
  sendBulk,
  type BulkAnswer,
  type BulkBody,
  type BulkChange,
  type BulkReply,
  type BulkResult,
  type BulkTarget,
} from "./bulk-send";
import { ListPickBar, type PickAct } from "./list-pick-bar";
import type { ListPick } from "./list-table";
import type { ListItem } from "./use-ticket-list";

const ONCE = { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;
const NONE: ReadonlySet<string> = new Set();
const NO_ROWS: readonly BulkTarget[] = [];

export interface ListBulkInput {
  /** 選べる見え方（一覧・グループの一覧）か */
  enabled: boolean;
  /** グループの一覧のグループ（絞っていなければ null） */
  scopeId: string | null;
  /** 今の絞りの印（替わったら選び直し） */
  place: string;
  /** 手元の行のうち選べる物（絞り込みの外の親を除く） */
  rows: readonly ListItem[];
  /** 今見えている行の id（列の頭の四角が選ぶ物） */
  shownIds: readonly string[];
  refresh: () => void;
}
export interface ListBulk {
  /** 表 ListTable に渡す選ぶ印（四角を出さない人は selectable が偽） */
  table: { selectable: boolean; pickWait: boolean; pick?: ListPick };
  /** 表の下の帯と小窓 */
  bar: ReactNode;
}

async function sendOne(body: BulkBody): Promise<BulkReply> {
  try {
    const r = await call("bulkUpdateTickets", { body, screenId: "tickets" });
    return r.ok ? { ok: true, data: r.data } : r;
  } catch {
    return null;
  }
}

/** 全部その値になったときのお知らせ */
function doneText(r: BulkResult, change: BulkChange, people: readonly { id: string; name: string }[]): string {
  const n = byState(r, "changed").length;
  const same = byState(r, "same").length;
  if (n === 0) return "選んだチケットは、もうその値でした";
  return `${changedText(n, change, people)}${same > 0 ? `（ほかの ${same} 件は、もうその値でした）` : ""}`;
}
function changedText(n: number, change: BulkChange, people: readonly { id: string; name: string }[]): string {
  if ("due_on" in change)
    return change.due_on === null
      ? `${n} 件の期限をなくしました`
      : `${n} 件の期限を ${dayLabel(change.due_on)} に変えました`;
  if ("parent_ticket_id" in change)
    return change.parent_ticket_id === null ? `${n} 件の親チケットを外しました` : `${n} 件の親チケットを変えました`;
  const name = people.find((p) => p.id === change.assignee_member_id)?.name ?? "";
  return `${n} 件の担当者を${name}さんに変えました`;
}

export function useListBulk({ enabled, scopeId, place, rows, shownIds, refresh }: ListBulkInput): ListBulk {
  const notify = useNotify();
  const qc = useQueryClient();
  // 外枠と同じ問い合わせ（口を増やさない）
  const scopes = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes("tickets"), enabled, ...ONCE });
  const writable = scopes.data?.writable;
  const can = writable !== undefined && (scopeId === null ? writable.length > 0 : writable.includes(scopeId));
  const { people } = useListNames(enabled);

  const [picked, setPicked] = useState<{ place: string; ids: ReadonlySet<string> }>({ place, ids: NONE });
  const [act, setAct] = useState<"assignee" | "due" | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);
  const parent = useParentPick({ mode: "detail", selfDue: null });
  const sending = useRef(false);

  const kept = picked.place === place ? picked.ids : NONE;
  const targets = useMemo<readonly BulkTarget[]>(
    () => (kept.size === 0 ? NO_ROWS : rows.filter((r) => kept.has(r.id))),
    [kept, rows],
  );
  const ids = useMemo<ReadonlySet<string>>(() => new Set(targets.map((t) => t.id)), [targets]);
  const setIds = useCallback(
    (next: (cur: ReadonlySet<string>) => ReadonlySet<string>) =>
      setPicked((cur) => ({ place, ids: next(cur.place === place ? cur.ids : NONE) })),
    [place],
  );
  const onPick = useCallback<ListPick["onPick"]>(
    (id, on) => setIds((cur) => new Set(on ? [...cur, id] : [...cur].filter((x) => x !== id))),
    [setIds],
  );
  const onAll = (on: boolean) => setIds((cur) => (on ? new Set([...cur, ...shownIds]) : NONE));

  const close = () => {
    setAct(null);
    setRefused(null);
  };
  const finish = (r: BulkResult, change: BulkChange) => {
    close();
    parent.close();
    setIds(() => new Set(r.skipped.map((s) => s.id)));
    if (allDone(r)) notify(doneText(r, change, people));
    else setResult(r);
    refresh();
    // ほかの見え方の手元の答えは古くなったので、次に開いたときに読み直す
    for (const queryKey of [CALENDAR_KEY, GANTT_KEY, TODAY_KEY]) void qc.invalidateQueries({ queryKey });
  };
  const submit = async (change: BulkChange): Promise<BulkAnswer | null> => {
    if (sending.current || targets.length === 0) return null;
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const answer = await sendBulk(targets, change, sendOne, catalogMessage);
    sending.current = false;
    setBusy(false);
    if (answer.ok) finish(answer.result, change);
    return answer;
  };
  const submitField = async (change: BulkChange) => {
    const a = await submit(change);
    if (a && !a.ok) setRefused(refusedCode(a.refused));
  };
  const submitParent = async (id: string | null) => {
    if (sending.current) return;
    parent.setBusy(true);
    parent.setFailure(undefined);
    const a = await submit({ parent_ticket_id: id });
    parent.setBusy(false);
    if (a && !a.ok) parent.setFailure(catalogMessage(refusedCode(a.refused)));
  };
  const onAct = (next: PickAct) => {
    setRefused(null);
    if (next === "parent") parent.open();
    else setAct(next);
  };

  const wait = enabled && writable === undefined && !scopes.isError;
  if (!enabled || (!can && !wait)) return { table: { selectable: false, pickWait: false }, bar: null };
  return {
    table: { selectable: true, pickWait: wait, ...(can ? { pick: { ids, onPick, onAll } } : {}) },
    bar: (
      <>
        <ListPickBar count={targets.length} onAct={onAct} onClear={() => setIds(() => NONE)} />
        {act !== null && targets.length > 0 ? (
          <BulkFieldDialog
            key={act}
            kind={act}
            targets={targets}
            people={people}
            busy={busy}
            refused={refused}
            onSubmit={(change) => void submitField(change)}
            onClose={close}
          />
        ) : null}
        <ParentDialog
          {...parent.dialog}
          title="親チケットをまとめて変える"
          description={`選んだ ${targets.length} 件の親になるチケットを選びます`}
          target={targetsText(targets)}
          onRemove={() => void submitParent(null)}
          onConfirm={() => {
            if (parent.chosen) void submitParent(parent.chosen.id);
          }}
        />
        {result ? <BulkResultDialog result={result} onClose={() => setResult(null)} /> : null}
      </>
    ),
  };
}
