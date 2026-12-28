// 台帳 /records（K-2019）。中身は ./records-screen.tsx。
//   見る台帳は URL（?ledger）。入れ物が読む（useSearchParams）ので、読み終えるまでの間を Suspense で受ける
import { GatedSuspense } from "@/components/k/hydration-gate";
import { PageLoading } from "@/components/k";
import { RecordsScreen } from "./records-screen";

export default function Records() {
  return (
    <GatedSuspense fallback={<PageLoading title="台帳" shape="list" />}>
      <RecordsScreen />
    </GatedSuspense>
  );
}
