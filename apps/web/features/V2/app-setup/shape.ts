// アプリと通知 /settings/app（K-2023・K-2031）：口 listMyDevices と listMyAppDevices の答え → 画面の値。純粋な関数だけ（口は呼ばない）。
//   箱「この端末のアプリ」：Bridge を入れた PC の行・スマホのアプリの行・まだ入れていないスマホの行。
//   箱「許可の状態」：アプリの端末（スマホのアプリ・Bridge の窓で開いた PC）ごとの通知の許可の札。許可待ち・許可なしの端末が在れば上に帯。
//   字は下絵 features/V2/app-setup/sample.ts と同じ言い回し（端末の名前だけ口の値）。時刻は日本時間
import type { AppSetupViewProps, DeviceView, PermissionNotice, PermissionRow, PermissionState } from "./views";

/** 口 listMyDevices の 1 台（契約 BridgeDevice のうち、この画面が読む物） */
export interface BridgeDevice {
  id: string;
  device_label: string | null;
  version: string | null;
}

export type AppPlatform = "ios" | "android" | "mac" | "win";
export type AppPermission = "granted" | "pending" | "denied";
/** 口 listMyAppDevices の 1 台（契約 AppDevice） */
export interface AppDevice {
  id: string;
  install_id: string;
  platform: AppPlatform;
  device_label: string;
  app_version: string | null;
  permission: AppPermission;
  permission_at: string;
  asked_at: string | null;
  last_seen_at: string;
}

export const ACT_OPEN = "Bridge の窓で開く";
export const ACT_ASK = "もう一度たずねる";
const ACT_HOW = "設定の開き方を見る";
const ACT_CONNECT = "PC をつなぐ";
const CONNECT_HREF = "/setup/bridge";
const NOTICES_HREF = "/notifications";
const STORE_ACTS = ["App Store で開く", "Google Play で開く"] as const;
const TIME_ZONE = "Asia/Tokyo";

const NO_PC: DeviceView = {
  id: "pc-none",
  kind: "pc",
  name: "PC",
  note: "Bridge を入れると、この画面が窓で開く",
  state: "まだ入れていない",
  acts: [ACT_CONNECT],
  actHrefs: { [ACT_CONNECT]: CONNECT_HREF },
};
/** まだ入れていないスマホの行（入っているスマホが在れば「ほかのスマホ」） */
const noPhone = (some: boolean): DeviceView => ({
  id: "phone",
  kind: "phone",
  name: some ? "ほかのスマホ" : "スマホ",
  note: "ストアで「Kaname」を検索して入れる",
  state: "まだ入れていない",
  acts: STORE_ACTS,
});

export const EMPTY_PERMISSION = {
  name: "通知を出せる端末は、まだありません",
  detail: "Bridge の窓かスマホのアプリで Kaname を開くと、ここに加わる",
} as const;

const STATE: Record<AppPermission, PermissionState> = { granted: "許可あり", pending: "許可待ち", denied: "許可なし" };
const isPhone = (d: AppDevice): boolean => d.platform === "ios" || d.platform === "android";
const pcName = (d: BridgeDevice): string => `${d.device_label ?? "PC"} ・ Bridge${d.version ? ` ${d.version}` : ""}`;

/** 日本時間の月・日・時・分（2 桁ずつ）。読めない時刻は null */
function partsOf(iso: string): { md: string; hm: string } | null {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const f = new Intl.DateTimeFormat("ja-JP", {
    timeZone: TIME_ZONE,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(t);
  const v = (type: string): string => f.find((x) => x.type === type)?.value ?? "";
  return { md: `${v("month")}/${v("day")}`, hm: `${v("hour")}:${v("minute")}` };
}

/** スマホのアプリの行の説明 */
function phoneNote(d: AppDevice): string {
  if (d.permission === "pending") return "ログイン中 ・ 通知の許可を待っています";
  if (d.permission === "denied") return "ログイン中 ・ 通知は届きません";
  const at = partsOf(d.last_seen_at);
  return at ? `ログイン中 ・ 最終 ${at.md} ${at.hm}` : "ログイン中";
}

/** 許可の行の説明 */
function permissionNote(d: AppDevice): string {
  if (d.permission === "pending") return `${d.device_label} で「通知を許可」を押すまで届かない`;
  if (d.permission === "denied") return `${d.device_label} の 設定 › 通知 › Kaname で許可すると戻る`;
  if (!isPhone(d)) return `${d.device_label} ・ Bridge が PC の通知に出す`;
  const at = partsOf(d.permission_at);
  return at ? `${at.md} に許可した` : "許可した";
}

function permissionRow(d: AppDevice, thisInstall: string | null): PermissionRow {
  const here = !isPhone(d) && thisInstall !== null && d.install_id === thisInstall;
  const act = d.permission === "pending" ? ACT_ASK : d.permission === "denied" ? ACT_HOW : undefined;
  return {
    id: d.id,
    name: here ? "この PC の通知" : `${d.device_label} の通知`,
    note: permissionNote(d),
    state: STATE[d.permission],
    ...(act ? { act } : {}),
    ...(d.permission === "denied" ? { how: d.platform } : {}),
  };
}

/** 上の帯：許可待ち・許可なしの端末のうち、一覧で最初の 1 台 */
function noticeOf(apps: readonly AppDevice[]): PermissionNotice | undefined {
  const d = apps.find((x) => x.permission !== "granted");
  if (!d) return undefined;
  const n = d.device_label;
  if (d.permission === "denied")
    return {
      id: d.id,
      kind: "denied",
      title: "通知が許可されていません",
      body: `${n} の通知が許可されていません。承認待ちは受け箱とメールにだけ届きます。${n} の 設定 › 通知 › Kaname で許可すると、ここに戻ります。`,
      act: ACT_HOW,
      how: d.platform,
    };
  return {
    id: d.id,
    kind: "pending",
    title: "通知の許可を待っています",
    body: `${n} で「通知を許可」を押すと、通知が届くようになります。押さないと承認待ちの通知は ${n} に届きません（メールには届きます）。`,
    act: ACT_ASK,
  };
}

export function toAppSetup(
  pcs: readonly BridgeDevice[],
  apps: readonly AppDevice[],
  o: { thisInstall: string | null; thisPc: string | null; inApp: boolean; offline: boolean },
): AppSetupViewProps {
  const pcRows = pcs.map((d): DeviceView => ({
    id: d.id,
    kind: "pc",
    name: pcName(d),
    note: "Bridge のメニュー「Kaname を開く」で、この画面が窓で開く",
    state: "入っている",
    // ブラウザで開いていて、この PC の Bridge がその行の時だけ
    ...(!o.inApp && o.thisPc !== null && d.id === o.thisPc ? { acts: [ACT_OPEN] } : {}),
  }));
  const phones = apps.filter(isPhone);
  const phoneRows = phones.map((d): DeviceView => ({
    id: d.id,
    kind: "phone",
    name: `${d.device_label} ・ Kaname${d.app_version ? ` ${d.app_version}` : ""}`,
    note: phoneNote(d),
    state: "入っている",
  }));
  const notice = noticeOf(apps);
  return {
    devices: [...(pcRows.length > 0 ? pcRows : [NO_PC]), ...phoneRows, noPhone(phones.length > 0)],
    phoneName: phones[0]?.device_label ?? "",
    permissions: apps.map((d) => permissionRow(d, o.thisInstall)),
    emptyPermission: EMPTY_PERMISSION,
    ...(notice ? { permission: notice } : {}),
    offline: o.offline,
    noticesHref: NOTICES_HREF,
  };
}
