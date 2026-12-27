// アプリと通知 /settings/app の下絵（K-2009）。個人の設定なので、いまの場所は 自分の設定 › アプリと通知。状態は元の下絵 06_mockup/v2/v2-app-setup.html と同じ 3 つ＋お知らせ の形 1 つ。
//   通知の種類ごとの表（ベル・メール・プッシュ）は 自分の設定 › お知らせ に 1 つだけ：その形を状態 notices で見せる（端末ごとには選ばない・決める人 2026-12-27）
import { ME_CRUMB } from "@/components/k/crumb-parents";
import type { V2Screen } from "@/features/V2/types";
import { APP_SETUP, APP_SETUP_DENIED, APP_SETUP_PENDING, NOTICES, NOTICES_MULTI } from "./sample";
import { AppSetupFlow, NoticesFlow } from "./flow";

/** お知らせ の形の状態：自分の設定のメニューの今の場所とパンくずは、本番の「お知らせ」 */
const NOTICES_AT = { me: "notices", crumbs: [ME_CRUMB, { label: "お知らせ" }] } as const;

export const SCREEN: V2Screen = {
  id: "app-setup",
  frame: "work",
  crumbs: [ME_CRUMB, { label: "アプリと通知" }],
  states: [
    {
      key: "default",
      label: "この端末のアプリ（PC・iPhone）・許可の状態（許可あり）・通知の受け方は お知らせ へ",
      render: () => <AppSetupFlow key="APP_SETUP" init={APP_SETUP} />,
    },
    {
      key: "pending",
      label: "通知の許可待ち（端末で許可を押すまで）",
      render: () => <AppSetupFlow key="APP_SETUP_PENDING" init={APP_SETUP_PENDING} />,
    },
    {
      key: "denied",
      label: "通知の許可が無い・つながっていない",
      render: () => <AppSetupFlow key="APP_SETUP_DENIED" init={APP_SETUP_DENIED} />,
    },
    {
      key: "notices",
      label: "自分の設定 › お知らせ の形：通知の種類ごとに ベル・メール・プッシュ（表はここに 1 つ）・静かにする時間",
      render: () => <NoticesFlow key="NOTICES" init={NOTICES} />,
      at: NOTICES_AT,
    },
    {
      key: "notices-multi",
      label:
        "自分の設定 › お知らせ の形：2 つ以上のワークスペースに入っている人（ワークスペースごとのタブ・個人は個人のワークスペースがある人だけ）",
      render: () => <NoticesFlow key="NOTICES_MULTI" init={NOTICES_MULTI} />,
      at: NOTICES_AT,
    },
  ],
};
