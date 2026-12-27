// 題の帯（本番の部品 PageHeader）の actions に渡す押す物を包む箱（K-2000）。本番の部品は変えない（渡す物の側で直す）。
//   広い幅：箱は無いのと同じ（display: contents・押す物は今までどおり帯の右に並ぶ）。
//   狭い幅（767 以下）：押す物は説明の字の下の行に落ちる。帯の行の間（4）だけだと字に詰まって付くので、上に間を空ける（head-acts.css）。
//   題の帯に押す物を置く下絵は、同じ物を使う（画面ごとに写しを作らない）
import type { ReactNode } from "react";
import "./head-acts.css";

export function HeadActs({ children }: { children: ReactNode }) {
  return <span className="k-v2ha">{children}</span>;
}
