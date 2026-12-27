"use client";
// 自分の設定 › 知らせ（K-843・画面 account・行為 A74）。外枠 MeShell の中に部品 NotifyBody（K-801）。
//   ワークスペースごとのタブ（getMe の workspaces の順・初めは今の会社）。タブを開いたときだけ、そのワークスペースを 1 回読む。
//   押したら保存（押した項目だけ・答えで差し替え・失敗は前に戻す）。ほかのワークスペースに写す小窓。保存だけ（D-154.24）。
//   401 は call が入り直しへ送る。読めないタブは ErrorState と「もう一度読む」（ほかのタブは使える）
import { useState, type ReactNode } from "react";
import {
  Button,
  ErrorState,
  Loading,
  LoadingBody,
  PAGE_ERROR,
  errorCodeOf,
  errorText,
  useNotify,
} from "@/components/k";
import type { CallErr } from "@/lib/api/call";
import type { MeAnswer } from "./me-shape";
import { MeShell } from "./me-shell";
import { CopyDialog, NotifyBody, Panel, type CopyTarget } from "./notify";
import { COPY_NONE, ROW_FAIL, copiedText, eventPatch, toPanel, type Channel } from "./notify-shape";
import { useNotifySettings, useNotifyWrite } from "./use-notify";
import { useMe, useMeCache } from "./use-me";
import { useWsNotify } from "./use-ws-notify";

/** 調子が悪い（503・網の切れ）の字 */
const downText = (): string => errorText(PAGE_ERROR.down).entry.message;
const notFoundText = (): string => errorText(PAGE_ERROR.notFound).entry.message;

export function ReadFailed({ err, retry }: { err: CallErr | null; retry: () => void }) {
  const code = !err || err.status === 503 ? PAGE_ERROR.down : errorCodeOf(err);
  return (
    <>
      <ErrorState code={code} />
      <div className="k-state-actions">
        <Button variant="primary" onClick={retry}>
          もう一度読む
        </Button>
      </div>
    </>
  );
}

/** 1 つのワークスペースのパネル（開いているタブだけ描く）。送り方は use-ws-notify.ts（v2 の面と同じフック・K-2014） */
function WsPanel({ workspaceId, timezone }: { workspaceId: string; timezone: string }) {
  const q = useNotifySettings(workspaceId);
  const w = useWsNotify(workspaceId);
  const [events, setEvents] = useState<Record<string, { bell: boolean; mail: boolean }>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (q.isError) return <ReadFailed err={q.error.err} retry={() => void q.refetch()} />;
  const a = q.data;
  if (!a) return <Loading shape="table" />;
  const v = toPanel(a, timezone, Date.now());

  const rows = v.rows.map((r) => ({
    ...r,
    ...(events[r.key] ?? {}),
    ...(w.failedKey === r.key ? { failed: true, detail: ROW_FAIL } : {}),
  }));
  const onToggle = async (key: string, channel: Channel, value: boolean) => {
    const row = rows.find((r) => r.key === key);
    if (!row || row.fixed || w.busyOf(key)) return;
    const next = eventPatch(row, channel, value);
    setEvents((e) => ({ ...e, [key]: { bell: next.bell, mail: next.mail } }));
    setBusyKey(key);
    const f = await w.send(key, { events: [next] });
    setEvents((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)));
    setBusyKey(null);
    w.settle(f, key);
  };

  return (
    <Panel
      notice={w.notice}
      events={rows}
      busyKey={busyKey}
      onToggle={(k, c, val) => void onToggle(k, c, val)}
      quiet={w.quietOf(a.quiet_hours)}
      onQuiet={(next) => void w.onQuiet(next)}
      quietFailed={w.quietFailed}
      paused={v.paused}
      onPause={(p) => void w.onPause(p)}
      onResume={() => void w.onPause(null)}
      urgent={w.urgentOf(v.urgent)}
      onUrgent={(u, on) => void w.onUrgent(u, on, v.urgent)}
    />
  );
}

/** 写す小窓の状態と送り */
export function useCopy(me: MeAnswer | undefined, from: string | undefined, reloadMe: () => Promise<void>) {
  const { copyNotify } = useNotifyWrite();
  const notify = useNotify();
  const [targets, setTargets] = useState<CopyTarget[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openDialog = () => {
    if (!me || !from) return;
    setError(null);
    setTargets(
      me.workspaces.filter((w) => w.tenant_id !== from).map((w) => ({ id: w.tenant_id, name: w.name, checked: false })),
    );
  };
  const close = () => {
    setTargets(null);
    setError(null);
  };
  const copy = async () => {
    const to = (targets ?? []).filter((t) => t.checked).map((t) => t.id);
    if (!from || to.length === 0 || busy) return;
    setBusy(true);
    const r = await copyNotify(from, to);
    setBusy(false);
    if (r.ok) {
      close();
      notify(copiedText(to.length));
      return;
    }
    if (r.err?.kind === "unauthenticated") return;
    if (r.err?.kind === "not_found") {
      setError(notFoundText());
      void reloadMe();
      return;
    }
    setError(r.err && r.err.status !== 503 && r.err.message ? r.err.message : downText());
  };
  const toggle = (id: string, on: boolean) =>
    setTargets((ts) => (ts ? ts.map((t) => (t.id === id ? { ...t, checked: on } : t)) : ts));
  return { targets, busy, error, openDialog, close, copy, toggle };
}

/** 頁の頭の読み（自分・開いているタブ・写す小窓）。本体の頁と v2 の頁（features/V2/notices/screen.tsx）が同じ物を使う（K-2014） */
export function useNotifyTabs(): {
  q: ReturnType<typeof useMe>;
  me: MeAnswer | undefined;
  selected: string | undefined;
  setPicked: (id: string) => void;
  copy: ReturnType<typeof useCopy>;
  fromName: string;
} {
  const q = useMe();
  const me = q.data;
  const { reloadMe } = useMeCache();
  const [picked, setPicked] = useState<string | undefined>();
  const current = me ? (me.workspaces.find((w) => w.current) ?? me.workspaces[0])?.tenant_id : undefined;
  const selected = me?.workspaces.some((w) => w.tenant_id === picked) ? picked : current;
  const copy = useCopy(me, selected, reloadMe);
  const fromName = me?.workspaces.find((w) => w.tenant_id === selected)?.name ?? "";
  return { q, me, selected, setPicked, copy, fromName };
}

/** 写す小窓（開いている時だけ） */
export function CopyLayer({ copy, from }: { copy: ReturnType<typeof useCopy>; from: string }) {
  if (!copy.targets) return null;
  return (
    <CopyDialog
      open
      from={from}
      targets={copy.targets}
      onToggle={copy.toggle}
      onCopy={() => void copy.copy()}
      onClose={copy.close}
      busy={copy.busy}
      error={copy.error}
    />
  );
}

/** 自分を読めない・読んでいる間の本文（読めていれば null）。本体の頁と v2 の頁が同じ物を出す */
export function notifyWait(q: ReturnType<typeof useMe>, selected: string | undefined): ReactNode {
  if (q.isError)
    return (
      <section className="k-page k-me-page" aria-label="お知らせ">
        <ReadFailed err={q.error.err} retry={() => void q.refetch()} />
      </section>
    );
  if (!q.data || !selected) return <NotifyBody content={<LoadingBody shape="table" />} />;
  return null;
}

export function NotifyScreen() {
  const { q, me, selected, setPicked, copy, fromName } = useNotifyTabs();

  const wait = notifyWait(q, selected);
  let body;
  if (wait || !me || !selected) body = wait;
  else
    body = (
      <>
        <NotifyBody
          tabs={me.workspaces.map((w) => ({
            value: w.tenant_id,
            label: w.name,
            panel:
              w.tenant_id === selected ? (
                <WsPanel key={w.tenant_id} workspaceId={w.tenant_id} timezone={me.member.timezone} />
              ) : null,
          }))}
          value={selected}
          onTab={setPicked}
          onCopy={copy.openDialog}
          copyDisabled={me.workspaces.length < 2 ? { title: COPY_NONE } : null}
        />
        <CopyLayer copy={copy} from={fromName} />
      </>
    );
  return <MeShell current="notices">{body}</MeShell>;
}
