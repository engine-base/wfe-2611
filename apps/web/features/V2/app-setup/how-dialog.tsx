"use client";
// 許可なしの端末の「設定の開き方を見る」の小窓（K-2064）。端末の設定はブラウザから開けないので、端末の種類ごとの手順を出す（口は呼ばない）
import { Button, Dialog } from "@/components/k";
import type { AppPlatform } from "./shape";

const STEPS: Record<AppPlatform, readonly string[]> = {
  ios: ["iPhone の「設定」を開く", "「通知」を押し、並びから「Kaname」を選ぶ", "「通知を許可」をオンにする"],
  android: ["スマホの「設定」を開く", "「通知」の中のアプリの並びから「Kaname」を選ぶ", "通知をオンにする"],
  mac: ["「システム設定」を開く", "「通知」を押し、並びから「Kaname」を選ぶ", "「通知を許可」をオンにする"],
  win: ["「設定」を開き、「システム」の「通知」を押す", "アプリの並びから「Kaname」を探す", "通知をオンにする"],
};

export function HowDialog({ platform, onClose }: { platform: AppPlatform | null; onClose: () => void }) {
  return (
    <Dialog
      open={platform !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="通知の設定の開き方"
      description="許可したあとに Kaname を開き直すと、ここの札が「許可あり」に変わります。機種によって字が少し違うことがあります。"
      actions={
        <Button variant="outlined" onClick={onClose}>
          閉じる
        </Button>
      }
    >
      <ol className="k-desc">{platform ? STEPS[platform].map((s, i) => <li key={s}>{`${i + 1}. ${s}`}</li>) : null}</ol>
    </Dialog>
  );
}
