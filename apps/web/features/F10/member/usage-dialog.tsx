"use client";
// メンバーの 1 人の使った量の小窓（K-2057）。自分の設定の「PC と使った量」と同じ箱（UsageMeters）を、読むだけで出す。
//   会話の中身・何に使ったかは出さない。下見 v107-rest-member・v107-gray-member-usage も同じ部品を使う
import { Dialog } from "@/components/k";
import { UsageMeters } from "@/features/F3/connect-pc/pc-cards";
import type { UsageView } from "@/features/F3/connect-pc/usage-text";
import "@/features/F3/connect-pc/connect-pc.css";

export interface MemberUsageDialogProps {
  /** 呼び方（「鈴木」） */
  short: string;
  /** 最後に届いた時の 1 行 */
  at: string;
  view: UsageView;
  onOpenChange?: (open: boolean) => void;
}

export function MemberUsageDialog({ short, at, view, onOpenChange }: MemberUsageDialogProps) {
  return (
    <Dialog open title={`${short}さんの使った量`} subtitle={at} {...(onOpenChange ? { onOpenChange } : {})}>
      <UsageMeters usage={view} />
    </Dialog>
  );
}
