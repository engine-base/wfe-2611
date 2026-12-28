// 設定の下の頁の「題だけの外枠」（読み中・見られない・読めなかった時）。箱は出さず、題と中身だけを置く。
//   台帳の形 /settings/ledgers（K-2018）と AI の動かし方 /settings/llm（K-2024）が同じ形で使う
import type { ReactNode } from "react";
import { Button } from "./button";
import { Row } from "./page";
import { ErrorState } from "./states";

export interface MeSubFrameProps {
  titleId: string;
  label: string;
  children: ReactNode;
}

/** 題だけの外枠 */
export function MeSubFrame({ titleId, label, children }: MeSubFrameProps) {
  return (
    <section className="k-root k-page k-me-page" aria-labelledby={titleId}>
      <header className="k-page-head">
        <h1 id={titleId}>{label}</h1>
      </header>
      {children}
    </section>
  );
}

/** 読めなかった時：断りの番号と「もう一度読み込む」 */
export function MeSubFailed({
  code,
  onReload,
  ...frame
}: Omit<MeSubFrameProps, "children"> & { code: string; onReload: () => void }) {
  return (
    <MeSubFrame {...frame}>
      <ErrorState code={code} />
      <Row>
        <Button variant="outlined" onClick={onReload}>
          もう一度読み込む
        </Button>
      </Row>
    </MeSubFrame>
  );
}
