// 葉 K-2054「仮説と施策・自分の目標・ふりかえり」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   入口の値が uuid の形でなければ 422 になる行（道に :id を持つ口 6 つ）と、口を叩くときの体の見本（必須の欄を入れた正しい形）
import type { K144Leaf } from "./_base.js";

const ID = "0193c5a0-0000-7000-8000-000000002054";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["hypotheses", "goal-reviews"]); // K-2054（K144-API-20541〜20546）
  },
  UUID_PARAM_CASES: [
    ["K144-API-20541", "updateHypothesis", "path", "id"], // K-2054
    ["K144-API-20542", "setHypothesisStatus", "path", "id"], // K-2054
    ["K144-API-20543", "recordHypothesisResult", "path", "id"], // K-2054
    ["K144-API-20544", "createHypothesisMeasure", "path", "id"], // K-2054
    ["K144-API-20545", "updateHypothesisMeasure", "path", "id"], // K-2054
    ["K144-API-20546", "createMeasureTicket", "path", "id"], // K-2054
  ],
  BODIES: {
    createHypothesis: { goal_id: ID, title: "仮説" }, // K-2054
    updateHypothesis: { version: 1, title: "仮説" }, // K-2054
    setHypothesisStatus: { version: 1, action: "adopt" }, // K-2054
    recordHypothesisResult: { version: 1, verdict: "worked" }, // K-2054
    createHypothesisMeasure: { title: "施策" }, // K-2054
    updateHypothesisMeasure: { version: 1, title: "施策" }, // K-2054
    createMeasureTicket: { title: "チケット" }, // K-2054
    requestReviewReading: { key: "monthly" }, // K-2054
    setReviewShares: { version: 1, items: [{ key: "monthly", manager: true, member: false, viewer: false }] }, // K-2054
  },
};
