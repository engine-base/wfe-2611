"use client";
// ワークスペースの管理 › 設定 の「DPA の雛形」の 1 行（K-2063）。ロゴの行と同じ部品（SettingRow・RowButton）。値を受け取って描くだけ（口は呼ばない）
import { Callout, SkelBar } from "@/components/k";
import { RowButton, SettingRow } from "@/components/k/setting-parts";

export type DpaRowLook =
  | { kind: "loading" }
  /** まだ会社に出ていない */
  | { kind: "none" }
  | { kind: "failed" }
  | { kind: "ready"; detail: string };

export interface DpaRowViewProps {
  look: DpaRowLook;
  onOpen?: () => void;
  onRetry?: () => void;
  /** 開けなかった時の赤い箱 */
  notice?: string | undefined;
}

export function DpaRowView({ look, onOpen, onRetry, notice }: DpaRowViewProps) {
  const detail =
    look.kind === "ready" ? (
      look.detail
    ) : look.kind === "loading" ? (
      <SkelBar w="short" />
    ) : look.kind === "failed" ? (
      "読み込めませんでした"
    ) : (
      "まだありません"
    );
  return (
    <>
      <SettingRow
        name="DPA の雛形"
        detail={detail}
        actions={
          look.kind === "ready" ? (
            <RowButton aria-label="DPA の雛形の PDF を開く" onClick={onOpen}>
              PDF を開く
            </RowButton>
          ) : look.kind === "failed" ? (
            <RowButton aria-label="DPA の雛形を読み直す" onClick={onRetry}>
              読み直す
            </RowButton>
          ) : undefined
        }
      />
      {notice ? (
        <li className="k-f10w-fieldrow">
          <Callout tone="danger">{notice}</Callout>
        </li>
      ) : null}
    </>
  );
}
