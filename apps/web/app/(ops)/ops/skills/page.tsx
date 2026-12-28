// 運営：配るもの /ops/skills（K-2032・D-200.15）。スキル・フック・テンプレの 3 つのタブ。入れ物は (ops)/ops/layout.tsx。
//   前からの「ひな形」「操作」の頁（/ops/skills/templates・/ops/skills/operations）は、道のまま残る
import { GatedSuspense } from "@/components/k/hydration-gate";
import { OpsLoading } from "@/features/F12/ops/ops-parts";
import { OpsCatalogScreen } from "./catalog-screen";

export default function OpsSkillsPage() {
  return (
    <GatedSuspense fallback={<OpsLoading title="配るもの" shape="table" />}>
      <OpsCatalogScreen />
    </GatedSuspense>
  );
}
