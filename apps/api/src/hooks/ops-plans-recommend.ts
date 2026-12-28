// プランのおすすめを付け替える（K-2029）の契約の口 recommendOpsPlan。振る舞いの本体は apps/api/src/features/F12/ops/plans/recommend.ts。
//   ここは「作った口」の一覧（生成の試験と目録がこのフォルダを見る）。材料は appPool だけ
import type { Hook } from "../contract/deps.js";
import { createRecommendOpsPlan } from "../features/F12/ops/plans/recommend.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function opsPlansRecommendHooks(d: HookDeps): Record<string, Hook> {
  return {
    recommendOpsPlan: { before: createRecommendOpsPlan(d.appPool) },
  };
}

export const register = defineHooks({
  name: "opsPlansRecommendHooks",
  make: (d) => opsPlansRecommendHooks(d),
  fuzz: "same",
});
