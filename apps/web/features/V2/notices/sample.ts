// 自分の設定 › お知らせ /notifications の仮の値（K-2009）。顧客は ENGINE BASE・本人は 高本 聖斗。
//   通知の出来事は、本体の 自分の設定 › お知らせ と同じ並び・同じ字（notify-shape の EVENT_ROWS）に、v2 で増える 2 つを足した物
import { EVENT_ROWS } from "@/features/F10/account/notify-shape";
import { mockHref } from "@/features/V2/soon";
import type { NoticesViewProps, NotifyRow } from "./views";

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
