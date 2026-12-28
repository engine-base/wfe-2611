// 台帳の形 /settings/ledgers（K-2018）。題とタブは ../../layout.tsx・中身は app/(work)/settings/ledgers/screen.tsx。
//   見る台帳は URL（?ledger）。入れ物が読む（useSearchParams）ので、読み終えるまでの間を Suspense で受ける
import { LedgerDefScreen } from "@/app/(work)/settings/ledgers/screen";
import { LoadingBody } from "@/components/k";
import { GatedSuspense } from "@/components/k/hydration-gate";

export default function SettingsLedgers() {
  return (
    <GatedSuspense fallback={<LoadingBody shape="list" />}>
      <LedgerDefScreen />
    </GatedSuspense>
  );
}
