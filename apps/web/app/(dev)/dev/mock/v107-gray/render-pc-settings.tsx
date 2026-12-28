"use client";
// 「PC と使った量」の設定の下絵の描き手（K-1959・Kaname の中のチケット DEV-87）：本番の部品（PcList・Usage）に見本の値を渡すだけ（口は呼ばない）。
//   切り替えと割合は、下絵の中の値だけを変える
import { useState, type ReactNode } from "react";
import "@/features/F3/connect-pc/connect-pc.css";
import type { Device } from "@/features/F3/connect-pc/devices";
import { PcList, Usage } from "@/features/F3/connect-pc/pc-cards";
import { PcMoreMenu } from "@/features/F3/connect-pc/pc-row-parts";

const pc = (id: string, device_label: string, always_use: boolean): Device => ({
  id,
  device_label,
  state: "live",
  last_seen_at: "2026-12-06T05:20:00Z",
  version: "1.0.5",
  usable: "ready",
  verified_at: "2026-12-06T05:02:00Z",
  connected_at: "2026-11-02T01:00:00Z",
  always_use,
});

export function PcSettings(): ReactNode {
  const [at, setAt] = useState<number | null>(80);
  const [primary, setPrimary] = useState<string | null>("pc-1");
  const devices = [
    pc("pc-1", "高本の MacBook", primary === "pc-1"),
    pc("pc-2", "事務所の Mac mini", primary === "pc-2"),
  ];
  return (
    <main className="k-root k-page" aria-labelledby="mock-v107-pc-settings-state">
      <header className="k-page-head">
        <h1 id="mock-v107-pc-settings-state">PC と使った量：いつも使う PC と、知らせる割合</h1>
      </header>
      <PcList
        devices={devices}
        onWake={() => undefined}
        renderMore={(d) => (
          <PcMoreMenu
            name={d.device_label ?? ""}
            alwaysUse={{ on: d.always_use === true, onPick: () => setPrimary(d.always_use ? null : d.id) }}
          />
        )}
      />
      <Usage notify={{ at, busy: false, error: null, onChange: setAt }} />
    </main>
  );
}
