"use client";
// ワークスペースの管理 › AI の動かし方 /settings/llm（K-2024）：下絵 v2-llm-routes の部品 LlmRoutesView に、口 getLlmRoutes の値と押した時の動きを渡す入れ物。
//   丸の選びはここの state（答えが替わったら答えの値に戻る）。「保存する」はいつも押せ、今の 2 つの丸を送る。
//   キーの小窓の欄の値もここ（預けた・やめた時に空にする。口の側の state には置かない）。
//   帯の「Bridge に戻す」は、保存（動かす道だけ各自の側へ）が通った後に、その帯の知らせを片づける。
//   「AI は止まっています」は、稼働状況の「分身の実行」が止まっている間だけ（稼働状況が読めない時は出さない）。
//   道に from=quota が付いていれば（会話やチケットから枠切れで移されて来た・K-2042）、上限の帯の題を来た訳の 1 文にする
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LoadingBody, NoAccess, notify } from "@/components/k";
import { WS_CRUMB } from "@/components/k/crumb-parents";
import "@/components/k/me-sub.css";
import { MeSubFailed, MeSubFrame } from "@/components/k/me-sub-frame";
import { useServiceStatus } from "@/features/F12/help/use-help";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { AdminFrame } from "@/features/F10/ws/admin-frame";
import { isFromQuota } from "@/features/F5/room/quota-stop";
import {
  KEY_ALERT_TITLE,
  alertsOf,
  backToBridgeBody,
  forecastOf,
  keyTargetOf,
  keysOf,
  openKeyAlerts,
  optionsOf,
  usageRowsOf,
  type LlmRoutesAnswer,
} from "@/features/V2/llm-routes/shape";
import { LlmRoutesView, type LlmRoutesActs } from "@/features/V2/llm-routes/views";
import { useLlmRoutes, type LlmRoutesApi, type LlmSent, type LlmWrites } from "./use-llm-routes";

const LABEL = "AI の動かし方";
const TITLE_ID = "llm-routes-title";
const SAVED = "AI の動かし方を保存しました";
const BACK_TO_BRIDGE = "動かす道を各自の Bridge に戻しました";
const RUNS = "runs";

const fail = (r: LlmSent): void => {
  if (!r.ok) notify(r.text, { type: "error" });
};

/** 管理の枠（会社の帯・中のメニュー）。読み中・読めない時は known＝false：管理者と分かっている人には中のメニューを出したまま（K-2036） */
const Admin = ({ known = true, children }: { known?: boolean; children: ReactNode }) => (
  <AdminFrame active="llm" known={known}>
    {children}
  </AdminFrame>
);

/** 題だけの外枠（読み中・見られない時） */
const Frame = ({ children }: { children: ReactNode }) => (
  <MeSubFrame titleId={TITLE_ID} label={LABEL}>
    {children}
  </MeSubFrame>
);

interface Picked {
  of: LlmRoutesAnswer;
  def: string;
  off: string;
}

interface FlowProps {
  a: LlmRoutesAnswer;
  api: LlmRoutesApi;
  stopped: boolean;
  /** 枠切れで移されて来た（道に from=quota） */
  fromQuota: boolean;
}

function Flow({ a, api, stopped, fromQuota }: FlowProps) {
  const [pick, setPick] = useState<Picked | null>(null);
  const [dialog, setDialog] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  // 答えが替わったら（書いた・読み直した）、丸は答えの値に戻る
  const now = pick && pick.of === a ? pick : { of: a, def: a.default_route, off: a.offline_route };
  const labelOf = (provider: string): string => a.keys.find((k) => k.provider === provider)?.label ?? provider;
  const options = optionsOf(a);

  const closeDialog = (): void => {
    setDialog(null);
    setTyped("");
  };
  const openDialog = (provider: string | null): void => {
    if (!provider) return;
    setTyped("");
    setDialog(provider);
  };

  /** 動かす道を各自の側へ戻し、通ったら後ろ（その帯の片づけ）を順に呼ぶ。1 つでも断られたら後ろを呼ばない */
  const backToBridge = (after: (w: LlmWrites) => Promise<LlmSent | null>): void => {
    const body = backToBridgeBody(a);
    if (!body) return;
    void api.run(async (w) => {
      const saved = await w.save(body);
      if (!saved.ok) return fail(saved);
      const r = await after(w);
      if (r && !r.ok) return fail(r);
      notify(BACK_TO_BRIDGE);
    });
  };

  const acts: LlmRoutesActs = {
    onDefault: (value) => setPick({ ...now, def: value }),
    onOffline: (value) => setPick({ ...now, off: value }),
    onSave: () =>
      void api.run(async (w) => {
        const r = await w.save({ default_route: now.def, offline_route: now.off });
        if (r.ok) notify(SAVED);
        else fail(r);
      }),
    onKeyOpen: () => openDialog(keyTargetOf(a, "open")),
    onKeyAct: (label) => {
      const k = a.keys.find((x) => x.label === label);
      if (!k) return;
      if (k.state !== "valid") return openDialog(k.provider);
      void api.run(async (w) => {
        const r = await w.revokeKey(k.provider);
        if (r.ok) notify(`${k.label} のキーを失効させました`);
        else fail(r);
      });
    },
    onKeyClose: closeDialog,
    onKeyInput: setTyped,
    onKeySave: () => {
      const provider = dialog;
      if (!provider || typed.trim() === "") return;
      void api.run(async (w) => {
        const r = await w.putKey(provider, typed);
        if (!r.ok) return fail(r); // 小窓は開いたまま・欄の値は残る
        closeDialog();
        notify(`${labelOf(provider)} のキーを預けました`);
      });
    },
    onAlert: (title, act) => {
      if (title === KEY_ALERT_TITLE) {
        if (act === 0) return openDialog(keyTargetOf(a, "invalid"));
        const open = openKeyAlerts(a).map((k) => k.provider);
        return backToBridge(async (w) => {
          let last: LlmSent | null = null;
          for (const provider of open) {
            last = await w.ackKeyAlert(provider);
            if (!last.ok) return last;
          }
          return last;
        });
      }
      // 上限の帯の押す物は「Bridge に戻す」だけ（従量で続ける道は無い・K-2042）
      backToBridge((w) => w.ackOverage());
    },
  };

  const forecast = forecastOf(a, new Date().toISOString());
  const alerts = alertsOf(a, fromQuota);
  return (
    <LlmRoutesView
      defaults={options.defaults}
      defaultValue={now.def}
      memberRoute=""
      memberRoutes={options.memberRoutes}
      offline={options.offline}
      offlineValue={now.off}
      keys={keysOf(a)}
      usage={usageRowsOf(a)}
      busy={api.busy}
      keyBusy={api.busy}
      keyValue={typed}
      acts={acts}
      {...(forecast ? { forecast } : {})}
      {...(alerts.length > 0 ? { alerts } : {})}
      {...(stopped ? { stopped: true } : {})}
      {...(dialog ? { keyDialogFor: labelOf(dialog) } : {})}
    />
  );
}

/** 読み込み中の形 */
const WAITING = (
  <Admin known={false}>
    <Frame>
      <LoadingBody shape="list" />
    </Frame>
  </Admin>
);

function Body() {
  const api = useLlmRoutes();
  const status = useServiceStatus();
  const fromQuota = isFromQuota(useSearchParams());
  const stopped = status.data?.components.find((c) => c.key === RUNS)?.state === "down";
  if (api.loading || !api.read) return WAITING;
  if (api.read.kind === "denied")
    return (
      <Frame>
        <NoAccess />
      </Frame>
    );
  if (api.read.kind === "failed")
    return (
      <Admin known={false}>
        <MeSubFailed titleId={TITLE_ID} label={LABEL} code={api.read.code} onReload={() => void api.reload()} />
      </Admin>
    );
  return (
    <Admin>
      <Flow a={api.read.data} api={api} stopped={stopped} fromQuota={fromQuota} />
    </Admin>
  );
}

const Shell = ({ children }: { children: ReactNode }) => (
  <ShellFrame screen="llm-routes" crumbs={[WS_CRUMB, { label: LABEL }]}>
    {children}
  </ShellFrame>
);

/** 頁の部品を読む間の仮の形（page.tsx の fallback）。読み込み中と同じ形 */
export function LlmRoutesLoading() {
  return <Shell>{WAITING}</Shell>;
}

export function LlmRoutesScreen() {
  return (
    <Shell>
      <Body />
    </Shell>
  );
}
