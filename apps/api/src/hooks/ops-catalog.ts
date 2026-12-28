// 運営：配るもの（スキル・フック・テンプレ）の口 6 本（K-2032）の契約の口。振る舞いの本体は apps/api/src/features/F12/ops-catalog/。
//   ops の印・本人確認の取り直し・入力の形・上限は契約の入口が先に見る
import type { Hook } from "../contract/deps.js";
import {
  createCreateOpsCatalogItem,
  createGetOpsCatalog,
  createReleaseOpsCatalogItem,
  createSaveOpsCatalogTags,
  createSwitchOpsCatalogItem,
  createUpdateOpsCatalogItem,
  type OpsCatalogDeps,
} from "../features/F12/ops-catalog/routes.js";
import { defineHooks } from "./registry.js";

export function opsCatalogHooks(d: OpsCatalogDeps): Record<string, Hook> {
  return {
    getOpsCatalog: { before: createGetOpsCatalog(d) },
    // 下書きを作る・直す（会社には効かない）
    createOpsCatalogItem: { before: createCreateOpsCatalogItem(d), contractAtEntry: true },
    updateOpsCatalogItem: { before: createUpdateOpsCatalogItem(d), contractAtEntry: true },
    // 会社に効く（本人確認の取り直しが要る）
    releaseOpsCatalogItem: { before: createReleaseOpsCatalogItem(d), contractAtEntry: true },
    switchOpsCatalogItem: { before: createSwitchOpsCatalogItem(d), contractAtEntry: true },
    saveOpsCatalogTags: { before: createSaveOpsCatalogTags(d), contractAtEntry: true },
  };
}

export const register = defineHooks({
  name: "opsCatalogHooks",
  make: (d) => opsCatalogHooks({ appPool: d.appPool }),
  fuzz: "same",
});
