// 葉 K-2032「運営の配るもの」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道の値 :id が uuid の形でなければ 422 になる行（直す・版を出す・止める）と、口を叩くときの体の見本
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ops-catalog"]); // K-2032
  },
  UUID_PARAM_CASES: [
    ["K144-API-20321", "updateOpsCatalogItem", "path", "id"], // K-2032
    ["K144-API-20322", "releaseOpsCatalogItem", "path", "id"], // K-2032
    ["K144-API-20323", "switchOpsCatalogItem", "path", "id"], // K-2032
  ],
  BODIES: {
    createOpsCatalogItem: { kind: "hook", name: "契約の見本", content: {}, plan_ids: [] }, // K-2032
    updateOpsCatalogItem: { rev: 0, name: "契約の見本" }, // K-2032
    releaseOpsCatalogItem: { rev: 0 }, // K-2032
    switchOpsCatalogItem: { rev: 0, on: false }, // K-2032
    saveOpsCatalogTags: { tags: [] }, // K-2032
  },
};
