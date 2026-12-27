// 葉 K-2023「アプリと通知」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :install_id・:id が uuid の形でなければ 422 になる行と、口を叩くときの体の見本。行 ID は本体と置き場の空き（20231・20232）を取った。
//   行の表では 11_tickets/K-2023.md の K2023-API-012 が受ける。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // アプリの端末の口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2023
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["app-setup"]); // K-2023
  },
  UUID_PARAM_CASES: [
    ["K144-API-20231", "putMyAppDevice", "path", "install_id"], // K-2023
    ["K144-API-20232", "askMyAppDevicePermission", "path", "id"], // K-2023
  ],
  BODIES: {
    putMyAppDevice: { platform: "ios", device_label: "iPhone", permission: "pending" }, // K-2023
  },
};
