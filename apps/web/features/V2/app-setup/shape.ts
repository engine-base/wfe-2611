// アプリと通知 /settings/app（K-2023）：口 listMyDevices の答え → 画面の値。純粋な関数だけ（口は呼ばない）。
//   通知の端末の口はまだ無いので、箱「許可の状態」と帯は出さない（noPermissions）。スマホのアプリもまだ無いので、スマホの行はいつも「まだ入れていない」
import type { AppSetupViewProps, DeviceView } from "./views";

/** 口 listMyDevices の 1 台（契約 BridgeDevice のうち、この画面が読む物） */
export interface BridgeDevice {
  id: string;
  device_label: string | null;
  version: string | null;
}

export const ACT_OPEN = "Bridge の窓で開く";
const ACT_CONNECT = "PC をつなぐ";
const CONNECT_HREF = "/setup/bridge";
const NOTICES_HREF = "/notifications";

const NO_PC: DeviceView = {
  id: "pc-none",
  kind: "pc",
  name: "PC",
  note: "Bridge を入れると、この画面が窓で開く",
  state: "まだ入れていない",
  acts: [ACT_CONNECT],
  actHrefs: { [ACT_CONNECT]: CONNECT_HREF },
};
const PHONE: DeviceView = {
  id: "phone",
  kind: "phone",
  name: "スマホ",
  note: "ストアで「Kaname」を検索して入れる",
  state: "まだ入れていない",
  acts: ["App Store で開く", "Google Play で開く"],
};

const pcName = (d: BridgeDevice): string => `${d.device_label ?? "PC"} ・ Bridge${d.version ? ` ${d.version}` : ""}`;

export function toAppSetup(
  pcs: readonly BridgeDevice[],
  o: { thisPc: string | null; inApp: boolean; offline: boolean },
): AppSetupViewProps {
  const rows = pcs.map((d): DeviceView => ({
    id: d.id,
    kind: "pc",
    name: pcName(d),
    note: "Bridge のメニュー「Kaname を開く」で、この画面が窓で開く",
    state: "入っている",
    // ブラウザで開いていて、この PC の Bridge がその行の時だけ
    ...(!o.inApp && o.thisPc !== null && d.id === o.thisPc ? { acts: [ACT_OPEN] } : {}),
  }));
  return {
    devices: [...(rows.length > 0 ? rows : [NO_PC]), PHONE],
    phoneName: "",
    permissions: [],
    offline: o.offline,
    noticesHref: NOTICES_HREF,
    noPermissions: true,
  };
}
