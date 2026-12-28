// 運営：配るもの /ops/skills（K-2032・D-200.15）。スキル・フック・テンプレの 3 つのタブ。入れ物は (ops)/ops/layout.tsx。
//   前からの「ひな形」「操作」の頁（/ops/skills/templates・/ops/skills/operations）は、道のまま残る
import { Suspense } from "react";
import { OpsCatalogScreen } from "./catalog-screen";

export default function OpsSkillsPage() {
  return (
    <Suspense fallback={null}>
      <OpsCatalogScreen />
    </Suspense>
  );
}
