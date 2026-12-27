"use client";
// 自分の設定 › お知らせ の下絵の入れ物（K-2009）：押した結果の知らせを出す。views は描くだけ。
//   届け方の印（ベル・メール・プッシュ）を変えると、その場で保存した知らせが出る（本体の 自分の設定 › お知らせ と同じ：押したらすぐ効く）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { notify } from "@/components/k";
import { CHANNELS, NoticesView, type NoticesViewProps } from "./views";

export function NoticesFlow({ init }: { init: NoticesViewProps }) {
  return (
    <NoticesView
      {...init}
      onNotify={(id, channel, on) => {
        const row = init.notify.find((r) => r.id === id);
        const label = CHANNELS.find((c) => c.key === channel)?.label ?? "通知";
        notify(`「${row?.event ?? "通知"}」を ${label} で${on ? "受け取る" : "受け取らない"}にしました`);
      }}
    />
  );
}
