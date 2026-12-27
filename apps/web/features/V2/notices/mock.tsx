// 自分の設定 › お知らせ /notifications の下絵（K-2009）。本体に在る画面（自分の設定の「ワークスペースごと › お知らせ」）を土台に、届け方に「プッシュ」を足した形。
//   題・左の 自分の設定 のメニューの今の場所・パンくずは、どれも「お知らせ」（決める人 2026-12-27「アプリと通知っていうところになってるのに、お知らせって出てる」：アプリと通知 の状態として出すのをやめ、画面を分けた）
import { ME_CRUMB } from "@/components/k/crumb-parents";
import type { V2Screen } from "@/features/V2/types";
import { NoticesFlow } from "./flow";
import { NOTICES, NOTICES_MULTI } from "./sample";

export const SCREEN: V2Screen = {
  id: "notices",
  frame: "work",
  crumbs: [ME_CRUMB, { label: "お知らせ" }],
  states: [
    {
      key: "default",
      label:
        "入っているワークスペースが 1 つ（タブは出ない）：通知の種類ごとに ベル・メール・プッシュ（表はここに 1 つ）・静かにする時間",
      render: () => <NoticesFlow key="NOTICES" init={NOTICES} />,
    },
    {
      key: "multi",
      label:
        "2 つ以上のワークスペースに入っている人（ワークスペースごとのタブ・個人は個人のワークスペースがある人だけ）",
      render: () => <NoticesFlow key="NOTICES_MULTI" init={NOTICES_MULTI} />,
    },
  ],
};
