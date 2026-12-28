// 葉 K-2034「ナレッジのアップロード」の口が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   PC が結果を返す口の道の :id（uuid の形でなければ 422）と、口を叩くときの体の見本。置き場は使わない（知らない仕事は 404 で止まる）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    const { createSubmitKnowledgeUploadResult } =
      await import("../../../../src/features/F9/knowledge-upload/result.js");
    const objects = {
      delete: () => Promise.reject(new Error("この試験は置き場を使わない")),
    };
    Object.assign(f.hooks, {
      submitKnowledgeUploadResult: { before: createSubmitKnowledgeUploadResult({ appPool: f.pool, objects }) },
    });
  },
  UUID_PARAM_CASES: [
    ["K144-API-20341", "submitKnowledgeUploadResult", "path", "id"], // K-2034
  ],
  BODIES: {
    submitKnowledgeUploadResult: { failed: "試験" }, // K-2034
  },
};
