// アプリの端末と通知の許可の状態（K-2031）の契約の口の振る舞い。中身は apps/api/src/features/F3/app-setup/。
//   上限・認証・同意し直しの止め・体と道の値の形は契約の入口（op.ts）が先に確かめる。本人の分だけの口（役を見ない）
import type { Hook } from "../contract/deps.js";
import { appSetupFeature, type AppSetupDeps } from "../features/F3/app-setup/index.js";
import { defineHooks } from "./registry.js";

export function appSetupHooks(d: AppSetupDeps): Record<string, Hook> {
  const f = appSetupFeature(d);
  return {
    listMyAppDevices: { before: f.list },
    putMyAppDevice: { contractAtEntry: true, before: f.put },
    askMyAppDevicePermission: { noBody: true, before: f.ask },
  };
}

export const register = defineHooks({
  name: "appSetupHooks",
  make: (d) => appSetupHooks({ appPool: d.appPool }),
  fuzz: "same",
});
