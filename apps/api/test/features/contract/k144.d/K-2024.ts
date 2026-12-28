// 葉 K-2024「AI の動かし方」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   6 つの口とも uuid の道の値（:id）を持たない（キーの 3 つの口の道の値 :provider は台帳の行の key＝字）ので、uuid の形の行は足さない。
//   口を叩くときの体の見本だけを置く。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2024
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["llm-routes"]); // K-2024
  },
  UUID_PARAM_CASES: [],
  BODIES: {
    updateLlmRoutes: { default_route: "bridge", offline_route: "wait" }, // K-2024
    putLlmKey: { api_key: "k2024-contract-sample-key" }, // K-2024
  },
};
