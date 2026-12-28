// 葉 K-2053「目標・配分・改訂」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道に :id を持つ口 13 の、uuid の形でなければ 422 になる行と、口を叩くときの体の見本。行 ID は 2053n と、空いていた 20500〜20502（5 桁まで＝検査の読み方）。
//   体は必須の欄を入れた正しい形（正しい uuid では 422 にしない）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["goals"]); // K-2053
  },
  UUID_PARAM_CASES: [
    ["K144-API-20530", "updateGoal", "path", "id"], // K-2053
    ["K144-API-20531", "getGoalTrend", "path", "id"], // K-2053
    ["K144-API-20532", "recordGoalActual", "path", "id"], // K-2053
    ["K144-API-20533", "removeGoalActual", "path", "id"], // K-2053
    ["K144-API-20534", "getGoalAllocation", "path", "id"], // K-2053
    ["K144-API-20535", "allocateGoal", "path", "id"], // K-2053
    ["K144-API-20536", "answerGoalAllocation", "path", "id"], // K-2053
    ["K144-API-20537", "getGoalRevision", "path", "id"], // K-2053
    ["K144-API-20538", "reviseGoal", "path", "id"], // K-2053
    ["K144-API-20539", "applyGoalCascade", "path", "id"], // K-2053
    ["K144-API-20500", "endGoal", "path", "id"], // K-2053
    ["K144-API-20501", "moveGoalLinks", "path", "id"], // K-2053
    ["K144-API-20502", "submitGoalAiResult", "path", "id"], // K-2053
  ],
  BODIES: {
    createGoal: { title: "目標" }, // K-2053
    updateGoal: { version: 1, title: "目標" }, // K-2053
    recordGoalActual: { occurred_on: "2026-07-01", value: 1 }, // K-2053
    createGoalUnit: { label: "件" }, // K-2053
    allocateGoal: { alloc_version: 0, rows: [{ key: "member:0193c5a0-0000-7000-8000-000000002053", value: 1 }] }, // K-2053
    answerGoalAllocation: { answer: "agree" }, // K-2053
    setGoalLayerRule: { key: "member", version: 0, show_to: "owner" }, // K-2053
    reviseGoal: { version: 1, target_value: 1 }, // K-2053
    applyGoalCascade: { version: 1 }, // K-2053
    endGoal: { version: 1 }, // K-2053
    moveGoalLinks: { items: [{ ticket_id: "0193c5a0-0000-7000-8000-000000002053", to: "self" }] }, // K-2053
    requestGoalNote: { kind: "goal_landing" }, // K-2053
    submitGoalAiResult: { failed: "試験" }, // K-2053
  },
};
