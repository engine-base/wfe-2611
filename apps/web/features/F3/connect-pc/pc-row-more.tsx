"use client";
// 「PC と使った量」の行の「…」の代わりに出す物（more）と、つないでいる PC のカードのすぐ上に出す物（above）の置き場（K-349・K-363・K-1959）。
//   more … 行の「…」のメニュー（いつも使う PC にする・この PC を外す・remove-pc.tsx）。小窓は Portal なので行の直の子は「…」のボタン 1 つだけ。
//   above … 外した後の帯（外しました・失敗の文）。行が消えた後も出すので、行の外（この hook）が値を持つ
import { useRef, useState, type ReactNode } from "react";
import type { Device } from "./devices";
import { nameOf } from "./pc-cards";
import { saveUsageSetting } from "./use-usage";
import { RemoveBannerView, RemovePc, type RemoveBanner } from "./remove-pc";

export function usePcRowMore(ctx: { reload: () => Promise<void>; count: number }): {
  more: ((d: Device) => ReactNode) | undefined;
  above: ReactNode;
} {
  const [banner, setBanner] = useState<RemoveBanner | null>(null);
  const sending = useRef(false);
  /** いつも使う PC にする・外す（K-1959）。書けたら一覧を読み直し、札を口の答えで出す */
  const pick = async (d: Device): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setBanner(null);
    try {
      const on = d.always_use === true;
      const failed = await saveUsageSetting({ primary_device_id: on ? null : d.id });
      setBanner(
        failed !== null
          ? { tone: "danger", text: failed }
          : {
              tone: "info",
              text: on
                ? "いつも使う PC を外しました"
                : `「${nameOf(d)}」をいつも使う PC にしました。次の仕事から使います`,
            },
      );
      await ctx.reload();
    } finally {
      sending.current = false;
    }
  };
  return {
    more: (d) => (
      <RemovePc
        device={d}
        reload={ctx.reload}
        onBanner={setBanner}
        // 1 台だけなら選ぶ物が無い
        alwaysUse={ctx.count > 1 ? { on: d.always_use === true, onPick: () => void pick(d) } : undefined}
      />
    ),
    above: <RemoveBannerView banner={banner} />,
  };
}
