// 葉 K-2022「チケットのくり返しと使うスキル」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道に :id（チケット）を持つ口は 4 つ。uuid でない値は入口が 422 で断る（K144-API-20221〜20224）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2022
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["ticket-repeat"]); // K-2022
  },
  UUID_PARAM_CASES: [
    ["K144-API-20221", "getTicketRepeat", "path", "id"], // K-2022
    ["K144-API-20222", "setTicketRepeat", "path", "id"], // K-2022
    ["K144-API-20223", "pauseTicketRepeat", "path", "id"], // K-2022
    ["K144-API-20224", "setTicketSkill", "path", "id"], // K-2022
  ],
  BODIES: {
    setTicketRepeat: { on: false, version: 0 }, // K-2022
    pauseTicketRepeat: { paused: true, version: 0 }, // K-2022
    setTicketSkill: { skill_id: null }, // K-2022
  },
};
