// 会社モデル › 台帳の形（K-2018）。中身は ./screen.tsx。
//   最初に開く台帳は URL（?ledger）。入れ物が読む（useSearchParams）ので、読み終えるまでの間を Suspense で受ける
import { GatedSuspense } from "@/components/k/hydration-gate";
import { PageLoading } from "@/components/k";
import { LedgerDefScreen } from "./screen";

export default function SettingsLedgers() {
  return (
    <GatedSuspense fallback={<PageLoading title="台帳の形" shape="list" />}>
      <LedgerDefScreen />
    </GatedSuspense>
  );
}
