"use client";
// 自分の設定 › お知らせ /notifications（K-2014）：下絵 v2-notices の形を、今ある口（getMe・getNotificationSettings・
//   updateNotificationSettings・copyNotificationSettings）につなぐ入れ物。読み・送り方は本体のフックを使う（このファイルは口を直に呼ばない）。
//   届け方は口の答えで決まる：今の口（ベル・メール）なら 2 つ、口がプッシュを返すようになったら 3 つ。
//   入っているワークスペースが 1 つならタブ・写すボタンを出さない。2 つ以上なら本体と同じタブと写す小窓
import { useState } from "react";
import { Callout, Loading, LoadingBody } from "@/components/k";
import { MeShell } from "@/features/F10/account/me-shell";
import { NotifyBody, QuietCard } from "@/features/F10/account/notify";
import { CopyLayer, ReadFailed, useNotifyTabs } from "@/features/F10/account/notify-screen";
import { toPanel } from "@/features/F10/account/notify-shape";
import { useNotifySettings } from "@/features/F10/account/use-notify";
import { useWsNotify } from "@/features/F10/account/use-ws-notify";
import { isBuilt } from "@/lib/built-routes";
import {
  asideOf,
  channelsOf,
  hasPush,
  noticePatch,
  quietWhat,
  toNoticeRows,
  type NoticeChannel,
} from "./notices-shape";
import { EventCard, type NotifyRow } from "./views";

const APP_ROUTE = "/settings/app";

/** 1 つのワークスペースの面（開いているタブだけ描く） */
function WsNoticesPanel({ workspaceId, timezone }: { workspaceId: string; timezone: string }) {
  const q = useNotifySettings(workspaceId);
  const w = useWsNotify(workspaceId);
  /** 押した後の値（答えを待つ間だけ） */
  const [picked, setPicked] = useState<Record<string, { bell: boolean; mail: boolean; push: boolean }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (q.isError) return <ReadFailed err={q.error.err} retry={() => void q.refetch()} />;
  const a = q.data;
  if (!a) return <Loading shape="table" />;

  const push = hasPush(a.events);
  const rows = toNoticeRows(a.events).map((r) => ({ ...r, ...(picked[r.key] ?? {}) }));
  const notify: NotifyRow[] = rows.map((r) => ({
    id: r.key,
    event: r.name,
    ...(r.detail ? { detail: r.detail } : {}),
    bell: r.bell,
    mail: r.mail,
    push: r.push,
    fixed: r.fixed,
    ...(w.failedKey === r.key ? { failed: true } : {}),
  }));
  const onNotify = async (key: string, channel: NoticeChannel, value: boolean) => {
    const row = rows.find((r) => r.key === key);
    if (!row || row.fixed || w.busyOf(key)) return;
    const next = noticePatch(row, channel, value, push);
    setPicked((e) => ({ ...e, [key]: { bell: next.bell, mail: next.mail, push: next.push ?? row.push } }));
    setBusyId(key);
    const f = await w.send(key, { events: [next] });
    setPicked((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)));
    setBusyId(null);
    w.settle(f, key);
  };

  return (
    <div className="k-f10a-panel">
      {w.notice ? <Callout tone="danger">{w.notice}</Callout> : null}
      <EventCard
        live
        notify={notify}
        channels={channelsOf(push)}
        aside={asideOf(push)}
        appHref={isBuilt(APP_ROUTE) ? APP_ROUTE : null}
        busyId={busyId}
        onNotify={(id, c, on) => void onNotify(id, c, on)}
      />
      <QuietCard
        what={quietWhat(push)}
        quiet={w.quietOf(a.quiet_hours)}
        onQuiet={(next) => void w.onQuiet(next)}
        quietFailed={w.quietFailed}
        paused={toPanel(a, timezone, Date.now()).paused}
        onPause={(p) => void w.onPause(p)}
        onResume={() => void w.onPause(null)}
        urgent={w.urgentOf(a.urgent_override)}
        onUrgent={(u, on) => void w.onUrgent(u, on, a.urgent_override)}
      />
    </div>
  );
}

export function NoticesScreen() {
  const { q, me, selected, setPicked, copy, fromName } = useNotifyTabs();

  let body;
  if (q.isError)
    body = (
      <section className="k-page k-me-page" aria-label="お知らせ">
        <ReadFailed err={q.error.err} retry={() => void q.refetch()} />
      </section>
    );
  else if (!me || !selected) body = <NotifyBody content={<LoadingBody shape="table" />} />;
  else {
    const panelOf = (id: string) => <WsNoticesPanel key={id} workspaceId={id} timezone={me.member.timezone} />;
    body =
      me.workspaces.length === 1 ? (
        <NotifyBody single tabs={[{ value: selected, label: fromName, panel: panelOf(selected) }]} />
      ) : (
        <>
          <NotifyBody
            tabs={me.workspaces.map((ws) => ({
              value: ws.tenant_id,
              label: ws.name,
              panel: ws.tenant_id === selected ? panelOf(ws.tenant_id) : null,
            }))}
            value={selected}
            onTab={setPicked}
            onCopy={copy.openDialog}
            copyDisabled={null}
          />
          <CopyLayer copy={copy} from={fromName} />
        </>
      );
  }
  return <MeShell current="notices">{body}</MeShell>;
}
