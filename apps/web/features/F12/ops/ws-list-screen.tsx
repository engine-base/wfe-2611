"use client";
// 運営のワークスペースの一覧の画面（/ops・K-965）。URL の絞り込みを読み → 外枠の答え（上の数）と一覧の口を読み → 部品に値と押したときの関数を渡す。
//   絞り込み・並びは URL に持つ（router.push で戻るが効く）。どちらかが読めなければ本文は読めなかった旨（E-PAGE-007）
//   探すは打ちながら（部品 useLiveQuery・K-1398）：URL の q は replaceState で置き換える（戻るを増やさない・頁を読み直さない）。
//   新しい答えを待つ間は前の答えを薄く出したまま（stale）。0 件の文の字と出し分けは最後に読めた答えの絞り（shownLq）から作る
//   照合が使えなかった登録の帯と小窓（K-1019）：帯の数は外枠の pwned.unchecked・小窓を開いたときだけ一覧を読む・「確かめた」で 1 行ずつ
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, ErrorState, LoadingBody, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR, errorText } from "@/components/k/error-of";
import { PwnedError, useAckOpsPwned, useOpsPwned } from "./use-ops-pwned";
import { pwnedCountOf, pwnedRowView } from "./pwned-shape";
import { usePlanChoices } from "./use-plan-choices";
import { useOpsShellData, useOpsWorkspaces } from "./use-ops-workspaces";
import {
  PWNED_DESC,
  PWNED_TITLE,
  PwnedDialog,
  WsListPage,
  type ListChip,
  type PwnedNotice,
  type WsSort,
} from "./views-list";
import {
  cleanQ,
  emptyKind,
  extraPlans,
  PLANS,
  listQuery,
  rowsOf,
  shellOfData,
  statsView,
  toSearch,
  wsRowView,
  type ListPlan,
  type ListQuery,
  type ListSort,
  type ListView,
} from "./ws-list-shape";

const HOME = "/ops";
const SCREEN = "ops-home";
const TO_WS_SORT: Record<ListSort, WsSort> = { attention: "care", members: "people", runs: "runs" };
const TO_API_SORT: Record<WsSort, ListSort> = { care: "attention", people: "members", runs: "runs" };
const VIEW_CHIPS: readonly [ListView, string][] = [
  ["all", "すべて"],
  ["attention", "気にかける"],
  ["stopped", "止めている"],
  ["closing", "やめる手続き中"],
];
const PLAN_CHIPS: readonly ["free" | "team" | "business", string][] = [
  ["free", "無料"],
  ["team", "チーム"],
  ["business", "ビジネス"],
];

/** もう確かめてあった（409）の番号（K-995 が errors の目録に足す） */
const ALREADY_ACKED = "E-OPS-026";

/** 照合が使えなかった登録の小窓の入れ物（読む → 部品の値 → 小窓・確かめた → 行を外して帯の数を置き換える） */
function PwnedBox({ onClose }: { onClose: () => void }) {
  const list = useOpsPwned(true);
  const ack = useAckOpsPwned();
  const [notice, setNotice] = useState<PwnedNotice | null>(null);
  // 押している行の id（ref は同じ番の二度押しを同期に弾く・state は描く用）。押せないのはその行だけ
  const pressing = useRef<ReadonlySet<string>>(new Set());
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(pressing.current);
  const setPressing = (next: ReadonlySet<string>) => {
    pressing.current = next;
    setBusyIds(next);
  };

  if (list.isError)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()} size="connect" title={PWNED_TITLE} description={PWNED_DESC}>
        <ErrorState code={PAGE_ERROR.loadFailed} acts={[() => void list.refetch()]} />
      </Dialog>
    );
  if (!list.data)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()} size="connect" title={PWNED_TITLE} description={PWNED_DESC} />
    );

  /** 押すたびにその呼び出しの結果を 1 回ずつ受け取り、知らせと閉じるを決める（最後の呼び出しだけに頼らない） */
  const onAck = (id: string) => {
    if (pressing.current.has(id)) return;
    setPressing(new Set([...pressing.current, id]));
    setNotice(null);
    ack
      .mutateAsync(id)
      .then((a) => {
        if (a.remaining === 0) onClose();
      })
      .catch((e: unknown) => {
        const conflict = e instanceof PwnedError && e.kind === "conflict";
        setNotice(
          conflict
            ? { text: errorText(ALREADY_ACKED).title, tone: "info" }
            : { text: errorText(PAGE_ERROR.down).title, tone: "danger" },
        );
      })
      .finally(() => setPressing(new Set([...pressing.current].filter((x) => x !== id))));
  };
  return (
    <PwnedDialog
      rows={list.data.map(pwnedRowView)}
      onClose={onClose}
      onAck={(r) => r.id && onAck(r.id)}
      busyIds={busyIds}
      notice={notice}
    />
  );
}

/** 頁の部品を読む間（page.tsx の fallback）。見出しを先に出し、本文は棒 */
export function WsListLoading() {
  return (
    <PageBody labelledBy="op-list-title">
      <PageHeader id="op-list-title" title="ワークスペース" />
      <LoadingBody />
    </PageBody>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <PageBody labelledBy="op-list-title">
      <PageHeader id="op-list-title" title="ワークスペース" />
      <ErrorState code={PAGE_ERROR.loadFailed} acts={[onRetry]} />
    </PageBody>
  );
}

export function WsListScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const shell = useOpsShellData();
  // 足したプラン（K-1937）：外枠の数に出た鍵だけを絞り込みに受け、在るときだけ名前を読む（3 つだけなら口を呼ばない）
  const shellEarly = shell.data?.kind === "ok" ? shellOfData(shell.data.data) : null;
  const added = useMemo(() => (shellEarly ? extraPlans(shellEarly) : []), [shellEarly]);
  const names = usePlanChoices(added.length > 0, SCREEN);
  const lq = useMemo(() => listQuery(sp, [...PLANS, ...added.map((x) => x.key)]), [sp, added]);
  const list = useOpsWorkspaces(lq);
  const [pwnedOpen, setPwnedOpen] = useState(false);
  // 最後に placeholder でない答えを読んだときの絞り（待つ間の 0 件の文は出している答えの字のまま・D-128.216）
  const [shownLq, setShownLq] = useState(lq);
  const settled = list.isSuccess && !list.isPlaceholderData;
  if (settled && shownLq !== lq) setShownLq(lq);
  const stale = list.isPlaceholderData && list.isFetching;
  const viewLq = stale ? shownLq : lq;

  const go = (next: ListQuery) => router.push(`${HOME}${toSearch(next)}` as Route);
  const relogin = list.data?.kind === "login";
  useEffect(() => {
    if (relogin) router.replace(`/ops/login?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [relogin, router, pathname]);

  if (shell.isPending || relogin) return null;
  const shellData = shell.data?.kind === "ok" ? shellOfData(shell.data.data) : null;
  const rows = list.data?.kind === "ok" ? rowsOf(list.data.data) : null;
  // 一覧の答えを待つ間：題・上の数・札・探す欄は出したまま、表の所だけを棒にする（K-2038）
  if (!shellData || (!rows && !list.isPending))
    return <Failed onRetry={() => void Promise.all([shell.refetch(), list.refetch()])} />;

  const s = statsView(shellData);
  const money = shellData.invoices !== null; // 上の数と同じ印（K-963 が caps の money で invoices を null にする・D-156.67）
  const now = new Date();
  const chips: ListChip[] = VIEW_CHIPS.map(([v, label]) => ({
    label,
    count: s.chips[v],
    on: lq.view === v,
    onClick: () => go({ ...lq, view: v }),
  }));
  const planChip = (p: ListPlan, label: string, count: number): ListChip => ({
    label,
    count,
    on: lq.plan === p,
    onClick: () => go({ ...lq, plan: lq.plan === p ? null : p }),
  });
  // 足したプラン（K-1937）の札は、名前が読めた物だけ出す（鍵のままは出さない）
  const plans: ListChip[] = [
    ...PLAN_CHIPS.map(([p, label]) => planChip(p, label, s.chips[p])),
    ...added.flatMap((x) => {
      const name = names?.find((n) => n.value === x.key)?.label;
      return name ? [planChip(x.key, name, x.count)] : [];
    }),
  ];
  return (
    <>
      <WsListPage
        pwned={pwnedCountOf(shell.data?.kind === "ok" ? shell.data.data : null)}
        onPwned={() => setPwnedOpen(true)}
        loading={list.isPending}
        rows={(rows ?? []).map((r) => wsRowView(r, now, money))}
        query={viewLq.q}
        total={s.total}
        stats={s}
        chips={chips}
        plans={plans}
        onQuery={(q) => window.history.replaceState(null, "", `${HOME}${toSearch({ ...lq, q: cleanQ(q) })}`)}
        stale={stale}
        sort={TO_WS_SORT[lq.sort]}
        onSort={(v) => go({ ...lq, sort: TO_API_SORT[v] })}
        rowHref={(r) => `${HOME}/tenants/${encodeURIComponent(r.id)}`}
        onClear={() => go({ ...lq, q: "" })}
        empty={emptyKind(viewLq)}
        onResetFilter={() => go({ ...lq, view: "all", plan: null })}
      />
      {pwnedOpen ? <PwnedBox onClose={() => setPwnedOpen(false)} /> : null}
    </>
  );
}
