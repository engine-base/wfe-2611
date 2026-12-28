// K-2031 アプリの端末と通知の許可の状態：口の答えの形と、決まった値（契約 05_flow/screen_api.d/K-2031.py と同じ）。
//   端末はアカウント（ログインの人）の物（D-128.156）。上限と「もう一度たずねる」の間は、ここの定数を DB の関数に引数で渡す

export const PLATFORMS = ["ios", "android", "mac", "win"] as const;
export const PERMISSIONS = ["granted", "pending", "denied"] as const;
export type Platform = (typeof PLATFORMS)[number];
export type Permission = (typeof PERMISSIONS)[number];

/** 端末の名前の字数の上限（前後の空白を外した後） */
export const LABEL_MAX = 60;
/** アプリの版の字の上限 */
export const VERSION_MAX = 40;
/** 1 つのログインが持てる端末の数。超える分は、最後に見えた時がいちばん古い端末から消す */
export const DEVICE_MAX = 20;
/** 「もう一度たずねる」の間（秒）。この内の 2 回目は書かずに前の時刻を返す */
export const ASK_GAP_SEC = 60;

/** 口の答えの 1 行（鍵はちょうど 9 つ） */
export interface AppDevice {
  id: string;
  install_id: string;
  platform: Platform;
  device_label: string;
  app_version: string | null;
  permission: Permission;
  permission_at: string;
  asked_at: string | null;
  last_seen_at: string;
}

const isoOf = (v: unknown): string | null => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null;

/** DB の関数の 1 行（jsonb）→ 口の形。形が読めない行は null（答えに混ぜない） */
export function toAppDevice(raw: unknown): AppDevice | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const platform = oneOf(PLATFORMS, r["platform"]);
  const permission = oneOf(PERMISSIONS, r["permission"]);
  const permissionAt = isoOf(r["permission_at"]);
  const lastSeenAt = isoOf(r["last_seen_at"]);
  if (typeof r["id"] !== "string" || typeof r["install_id"] !== "string") return null;
  if (!platform || !permission || !permissionAt || !lastSeenAt) return null;
  return {
    id: r["id"],
    install_id: r["install_id"],
    platform,
    device_label: typeof r["device_label"] === "string" ? r["device_label"] : "",
    app_version: typeof r["app_version"] === "string" ? r["app_version"] : null,
    permission,
    permission_at: permissionAt,
    asked_at: isoOf(r["asked_at"]),
    last_seen_at: lastSeenAt,
  };
}

/** たずねた時刻（ISO）。読めなければ null */
export const askedAtOf = (v: unknown): string | null => isoOf(v);
