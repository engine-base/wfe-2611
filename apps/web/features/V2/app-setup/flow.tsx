"use client";
// アプリと通知 の下絵の入れ物（K-2009）：押した結果の知らせを出す。views・notices は描くだけ。
//   アプリと通知：許可待ちの「もう一度たずねる」を押すと、端末にたずねた知らせが出る（許可そのものは端末の側で押す）。
//   端末の行の「Bridge の窓で開く」「App Store で開く」「Google Play で開く」と、許可なしの「設定の開き方を見る」は、行き先がまだ無いので準備中の形（views）。
//   お知らせ：届け方の印（ベル・メール・プッシュ）を変えると、その場で保存した知らせが出る（本体の 自分の設定 › お知らせ と同じ：押したらすぐ効く）。
//   状態の入口（?state=…）は、最初の値 init を変えた物
import { notify } from "@/components/k";
import { CHANNELS, NoticesView, type NoticesViewProps } from "./notices";
import { AppSetupView, type AppSetupViewProps } from "./views";

export function AppSetupFlow({ init }: { init: AppSetupViewProps }) {
  return (
    <AppSetupView
      {...init}
      onAsk={() =>
        notify(`${init.phoneName} に、通知の許可をもう一度たずねました`, {
          description: "端末で「許可」を押すと届きます",
        })
      }
    />
  );
}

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
