// アプリと通知 /settings/app の仮の値（K-2009）。顧客は ENGINE BASE・本人は 高本 聖斗。
//   通知の出来事は、本体の 自分の設定 › お知らせ と同じ並び・同じ字（notify-shape の EVENT_ROWS）に、v2 で増える 2 つを足した物
import { EVENT_ROWS } from "@/features/F10/account/notify-shape";
import { mockHref } from "@/features/V2/soon";
import type { NoticesViewProps, NotifyRow } from "./notices";
import type { AppSetupViewProps, DeviceView, PermissionRow } from "./views";

const PC: DeviceView = {
  id: "pc",
  kind: "pc",
  name: "MacBook Pro ・ Bridge 第 5 版",
  note: "Bridge のメニュー「Kaname を開く」で、この画面が窓で開く",
  state: "入っている",
  acts: ["Bridge の窓で開く"],
};
const NOT_INSTALLED: DeviceView = {
  id: "new",
  kind: "phone",
  name: "ほかのスマホ",
  note: "ストアで「Kaname」を検索して入れる",
  state: "まだ入れていない",
  acts: ["App Store で開く", "Google Play で開く"],
};
const phone = (note: string): DeviceView => ({
  id: "iphone",
  kind: "phone",
  name: "iPhone ・ Kaname 1.2",
  note,
  state: "入っている",
});

const PC_PERMISSION: PermissionRow = {
  id: "pc",
  name: "この PC の通知",
  note: "MacBook Pro ・ Bridge が PC の通知に出す",
  state: "許可あり",
};

export const APP_SETUP: AppSetupViewProps = {
  devices: [PC, phone("ログイン中 ・ 最終 12/26 08:10"), NOT_INSTALLED],
  phoneName: "iPhone",
  permissions: [PC_PERMISSION, { id: "iphone", name: "iPhone の通知", note: "12/16 に許可した", state: "許可あり" }],
  // 本体では /notifications（自分の設定 › お知らせ）。下絵の中では、その形を見せる状態へ
  noticesHref: mockHref("app-setup", "notices"),
};

export const APP_SETUP_PENDING: AppSetupViewProps = {
  ...APP_SETUP,
  devices: [PC, phone("ログイン中 ・ 通知の許可を待っています"), NOT_INSTALLED],
  permissions: [
    PC_PERMISSION,
    {
      id: "iphone",
      name: "iPhone の通知",
      note: "iPhone で「通知を許可」を押すまで届かない",
      state: "許可待ち",
      act: "もう一度たずねる",
    },
  ],
  permission: {
    kind: "pending",
    title: "通知の許可を待っています",
    body: "iPhone で「通知を許可」を押すと、通知が届くようになります。押さないと承認待ちの通知は iPhone に届きません（メールには届きます）。",
    act: "もう一度たずねる",
  },
};

export const APP_SETUP_DENIED: AppSetupViewProps = {
  ...APP_SETUP,
  devices: [PC, phone("ログイン中 ・ 通知は届きません"), NOT_INSTALLED],
  permissions: [
    PC_PERMISSION,
    {
      id: "iphone",
      name: "iPhone の通知",
      note: "iPhone の 設定 › 通知 › Kaname で許可すると戻る",
      state: "許可なし",
      act: "設定の開き方を見る",
    },
  ],
  permission: {
    kind: "denied",
    title: "通知が許可されていません",
    body: "iPhone の通知が許可されていません。承認待ちは受け箱とメールにだけ届きます。iPhone の 設定 › 通知 › Kaname で許可すると、ここに戻ります。",
    act: "設定の開き方を見る",
  },
  offline: true,
};

/** 見本の値（本体の お知らせ の見本と同じ）：メールで受けない出来事・プッシュで受けない出来事 */
const MAIL_OFF: readonly string[] = ["clone_finished", "ticket_changed"];
const PUSH_OFF: readonly string[] = ["clone_finished", "ticket_changed"];
const NOTIFY: readonly NotifyRow[] = [
  ...EVENT_ROWS.map((e): NotifyRow => ({
    id: e.key,
    event: e.name,
    ...(e.detail ? { detail: e.detail } : {}),
    bell: true,
    mail: !MAIL_OFF.includes(e.key),
    push: !PUSH_OFF.includes(e.key),
    ...(e.key === "new_device" ? { fixed: true } : {}),
  })),
  { id: "notice", event: "運営からのお知らせ", detail: "障害・メンテナンス", bell: true, mail: true, push: true },
  { id: "inquiry", event: "問い合わせに返答が来た", bell: true, mail: true, push: false },
];

/** 自分の設定 › お知らせ の形（通知の種類ごとの表は、ここに 1 つだけ） */
export const NOTICES: NoticesViewProps = {
  // 入っているワークスペースが 1 つだけ：タブは出ない
  workspaces: ["株式会社ENGINE BASE"],
  notify: NOTIFY,
  appHref: mockHref("app-setup"),
};

/** 2 つ以上のワークスペースに入っている人：ワークスペースの名前のタブが出る。「個人」は個人のワークスペースを持っている人にだけ出る */
export const NOTICES_MULTI: NoticesViewProps = {
  ...NOTICES,
  workspaces: ["株式会社ENGINE BASE", "合同会社スミレ食品", "個人"],
};
