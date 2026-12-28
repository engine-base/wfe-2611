"use client";
// 自分の設定 › アプリと通知 /settings/app（K-2023・K-2031）：下絵 v2-app-setup の見た目に、口 listMyDevices と listMyAppDevices の値を渡す入れ物。
//   出すのは PC の行（Bridge を入れた PC）・スマホのアプリの行・箱「許可の状態」と上の帯・お知らせ への入口。
//   読み・届け・「もう一度たずねる」は use-app-setup.ts
import { Loading } from "@/components/k";
import { MeShell } from "@/features/F10/account/me-shell";
import { ReadFailed } from "@/features/F10/account/notify-screen";
import { ACT_OPEN, toAppSetup } from "@/features/V2/app-setup/shape";
import { AppSetupFrame, AppSetupView } from "@/features/V2/app-setup/views";
import { inBridgeApp, useWhere, wake } from "@/lib/bridge-presence";
import { useAppSetup, useOffline } from "./use-app-setup";

function Body() {
  const d = useAppSetup();
  const { bridge } = useWhere();
  const offline = useOffline();
  const failed = d.pcs.isError ? d.pcs.error : d.apps.isError ? d.apps.error : null;
  if (failed)
    return (
      <AppSetupFrame>
        <ReadFailed err={failed.err} retry={d.reload} />
      </AppSetupFrame>
    );
  if (!d.pcs.data || !d.apps.data)
    return (
      <AppSetupFrame>
        <Loading shape="table" />
      </AppSetupFrame>
    );
  const v = toAppSetup(d.pcs.data, d.apps.data, {
    thisInstall: d.thisInstall,
    thisPc: bridge?.device_id ?? null,
    inApp: inBridgeApp(),
    offline,
  });
  const devices = v.devices.map((x) => (x.acts?.includes(ACT_OPEN) ? { ...x, onAct: () => wake() } : x));
  return <AppSetupView {...v} devices={devices} busy={d.busy} onAsk={d.ask} />;
}

export function AppSetupScreen() {
  return (
    <MeShell current="app">
      <Body />
    </MeShell>
  );
}
