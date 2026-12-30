// K-2064 アプリと通知：許可なしの端末の種類（「設定の開き方を見る」の手順を選ぶ値）が、帯と行に渡るかの単体の試験（行 ID は 11_tickets/K-2064.md）
import { describe, expect, it } from "vitest";
import { toAppSetup, type AppDevice, type AppPlatform } from "../features/V2/app-setup/shape";

const app = (platform: AppPlatform, permission: AppDevice["permission"]): AppDevice => ({
  id: `${platform}-1`,
  install_id: `i-${platform}`,
  platform,
  device_label: platform,
  app_version: "1.2",
  permission,
  permission_at: "2026-12-16T03:00:00Z",
  asked_at: null,
  last_seen_at: "2026-12-25T23:10:00Z",
});
const view = (apps: AppDevice[]) =>
  toAppSetup([], apps, { thisInstall: null, thisPc: null, inApp: false, offline: false });

describe("toAppSetup の how", () => {
  it("K2064-UN-103 許可なし：4 つの種類とも、行と上の帯の how が端末の種類", () => {
    for (const p of ["ios", "android", "mac", "win"] as const) {
      const v = view([app(p, "denied")]);
      expect(v.permissions[0]?.how, p).toBe(p);
      expect(v.permission?.how, p).toBe(p);
    }
  });

  it("K2064-UN-104 許可あり・許可待ち：how は付かない（手順の小窓の入口が出ない）", () => {
    for (const s of ["granted", "pending"] as const) {
      const v = view([app("ios", s)]);
      expect(v.permissions[0]).not.toHaveProperty("how");
      expect(v.permission ?? {}).not.toHaveProperty("how");
    }
  });
});
