// 退会する（ワークスペースを消す）/settings/close の下絵（K-2005）。題とパンくずは左のメニュー「ワークスペースの管理 › 退会する」に合わせる。
//   状態は退会の手続きの流れの各段（決める人 2026-12-27：手続きの流れだけ）：最初・名前を入れる前・名前が合った・退会した ＋ 見る権限が無い役
import { WS_CRUMB } from "@/components/k/crumb-parents";
import type { V2Screen } from "@/features/V2/types";
import { CLOSE, CLOSE_DENIED, CLOSE_DONE, CLOSE_FORM, CLOSE_READY } from "./sample";
import { AccountCloseFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "account-close",
  frame: "work",
  crumbs: [WS_CRUMB, { label: "退会する" }],
  states: [
    {
      key: "default",
      label: "1 確かめる：退会するとデータは削除されます",
      render: () => <AccountCloseFlow key="CLOSE" init={CLOSE} />,
    },
    {
      key: "close",
      label: "2 名前を入れる前（退会するボタンは押せない）",
      render: () => <AccountCloseFlow key="CLOSE_FORM" init={CLOSE_FORM} />,
    },
    {
      key: "close-ready",
      label: "2 名前が合った",
      render: () => <AccountCloseFlow key="CLOSE_READY" init={CLOSE_READY} />,
    },
    { key: "done", label: "3 退会した", render: () => <AccountCloseFlow key="CLOSE_DONE" init={CLOSE_DONE} /> },
    {
      key: "noaccess",
      label: "見る権限が無い役（メンバー・閲覧のみ）",
      render: () => <AccountCloseFlow key="CLOSE_DENIED" init={CLOSE_DENIED} />,
    },
  ],
};
