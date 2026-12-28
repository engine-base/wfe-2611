// ワークスペースの管理 › AI の動かし方（K-2024）。中身は ./screen.tsx。道の from=quota（K-2042）を読むので Suspense の境目の中に置く
import { GatedSuspense } from "@/components/k/hydration-gate";
import { LlmRoutesLoading, LlmRoutesScreen } from "./screen";

export default function SettingsLlm() {
  return (
    <GatedSuspense fallback={<LlmRoutesLoading />}>
      <LlmRoutesScreen />
    </GatedSuspense>
  );
}
