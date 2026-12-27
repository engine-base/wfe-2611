// 運営の操作の「理由」の欄（必須・記録に残る）。空の間は欄の下に「理由を書いてください」を出す（押せない訳の字）。
//   本体の保存の確かめ（配るもの › プラン › Claude から使う・features/F12/ops-plan-mcp/plan-mcp-views.tsx・K-1518）と、
//   v2 の下絵の「上限を変える」の小窓（features/V2/ops-llm/views.tsx・K-2012）が同じ物を使う（同じ部品・同じ字）。
//   値と書いたときの関数を props で受けて描くだけ（状態を持たない）。押せなくするのは呼び手（isReasonEmpty で同じ見方をする）
import type { ReactNode } from "react";
import { TextArea } from "@/components/k";

/** 理由の欄に入れられる字の数 */
export const REASON_MAX = 500;

/** 理由がまだ書かれていないか（空白だけも書いていない物として扱う） */
export const isReasonEmpty = (reason: string): boolean => reason.trim() === "";

export interface ReasonFieldProps {
  value: string;
  /** 書いたとき（渡さなければ何もしない） */
  onValue?: ((value: string) => void) | undefined;
  /** 読むだけにする（送っている間 など） */
  readOnly?: boolean | undefined;
}

export function ReasonField({ value, onValue, readOnly }: ReasonFieldProps): ReactNode {
  return (
    <TextArea
      label="理由"
      name="reason"
      rows={2}
      required
      description="必須 ・ 記録に残る"
      maxLength={REASON_MAX}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onValue?.(e.target.value)}
      {...(isReasonEmpty(value) ? { error: "理由を書いてください" } : {})}
    />
  );
}
