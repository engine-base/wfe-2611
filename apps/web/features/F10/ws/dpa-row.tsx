"use client";
// 設定の「DPA の雛形」の行（K-2063）。読む・開くは use-workspace-dpa.ts、見た目は settings-dpa.tsx。
//   行を 1 つの部品にして、この行の読み直しで設定の頁ぜんぶを描き直さない
import { DpaRowView } from "./settings-dpa";
import { useWorkspaceDpa } from "./use-workspace-dpa";

export function DpaRow() {
  return <DpaRowView {...useWorkspaceDpa()} />;
}
