// 自分の設定 › AI との連携（K-1953・画面 account・行為 A74）。どの役でも開ける・PC をつないでいなくても開く。
//   許した後の戻り先（OPENAI_SIWC_REDIRECT_URI）もこの道。中身は apps/web/features/F10/ai-link/ai-link-screen.tsx
import { GatedSuspense } from "@/components/k/hydration-gate";
import { AiLinkLoading, AiLinkScreen } from "@/features/F10/ai-link/ai-link-screen";

export default function AccountAiLink() {
  return (
    <GatedSuspense fallback={<AiLinkLoading />}>
      <AiLinkScreen />
    </GatedSuspense>
  );
}
