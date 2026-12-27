// アプリと通知 /settings/app の下絵（K-2009）。個人の設定なので、いまの場所は 自分の設定 › アプリと通知。状態は元の下絵 06_mockup/v2/v2-app-setup.html と同じ 3 つ。
//   通知の種類ごとの表（ベル・メール・プッシュ）は 自分の設定 › お知らせ に 1 つだけ：別の画面の下絵 v2-notices（features/V2/notices）。ここは端末のアプリ・許可の状態・お知らせ への入口 1 行だけ（決める人 2026-12-27）
import { ME_CRUMB } from "@/components/k/crumb-parents";
import type { V2Screen } from "@/features/V2/types";
import { APP_SETUP, APP_SETUP_DENIED, APP_SETUP_PENDING } from "./sample";
import { AppSetupFlow } from "./flow";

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
  ],
};
