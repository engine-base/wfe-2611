"use client";
// 自分の設定 › アプリと通知 /settings/app（K-2023）：下絵 v2-app-setup の見た目に、今ある口 listMyDevices の値を渡す入れ物。
//   出すのは PC の行（Bridge を入れた PC）・スマホの行（アプリがまだ無いので準備中の形）・お知らせ への入口。
//   通知の端末の口はまだ無い：箱「許可の状態」と帯は出さず、OS に通知の許可もたずねない
import { Loading, MeSub } from "@/components/k";
import { ME_CRUMB } from "@/components/k/crumb-parents";
import { ReadFailed } from "@/features/F10/account/notify-screen";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { ACT_OPEN, toAppSetup } from "@/features/V2/app-setup/shape";
import { AppSetupFrame, AppSetupView } from "@/features/V2/app-setup/views";
import { inBridgeApp, useWhere, wake } from "@/lib/bridge-presence";
import { useAppPcs, useOffline } from "./use-app-setup";

const LABEL = "アプリと通知";
/** 自分の設定の中のメニューに足す行（下絵と同じ場所：アカウントの末） */
const ME_ROW = [{ head: "アカウント", label: LABEL, icon: "bell", href: "/settings/app", current: true }];

function Body() {
  const q = useAppPcs();
  const { bridge } = useWhere();
  const offline = useOffline();
  if (q.isError)
    return (
      <AppSetupFrame>
        <ReadFailed err={q.error.err} retry={() => void q.refetch()} />
      </AppSetupFrame>
    );
  if (!q.data)
    return (
      <AppSetupFrame>
        <Loading shape="table" />
      </AppSetupFrame>
    );
  const v = toAppSetup(q.data, { thisPc: bridge?.device_id ?? null, inApp: inBridgeApp(), offline });
  const devices = v.devices.map((d) => (d.acts?.includes(ACT_OPEN) ? { ...d, onAct: () => wake() } : d));
  return <AppSetupView {...v} devices={devices} />;
}

export function AppSetupScreen() {
  return (
    <ShellFrame screen="account" crumbs={[ME_CRUMB, { label: LABEL }]}>
      <div className="k-me-wrap">
        <MeSub extra={ME_ROW} />
        <Body />
      </div>
    </ShellFrame>
  );
}
