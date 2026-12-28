// 葉 K-2021「スキル」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   道に :id を持つ口は 6 つ（会社の側 4・運営の側 2）・使った記録の一覧は問い合わせの scope_id を持つ。uuid でない値は入口が 422 で断る（K144-API-20211〜20216・20218）。
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2021
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["member-skills"]); // K-2021
  },
  UUID_PARAM_CASES: [
    ["K144-API-20211", "updateMySkill", "path", "id"], // K-2021
    ["K144-API-20212", "updateWorkspaceSkill", "path", "id"], // K-2021
    ["K144-API-20213", "listMySkillRuns", "path", "id"], // K-2021
    ["K144-API-20214", "recordMySkillRun", "path", "id"], // K-2021
    ["K144-API-20215", "releaseOpsSkill", "path", "id"], // K-2021
    ["K144-API-20216", "dealOpsSkill", "path", "id"], // K-2021
    ["K144-API-20218", "listMySkillRuns", "query", "scope_id"], // K-2021
  ],
  BODIES: {
    updateMySkill: { use: true }, // K-2021
    updateWorkspaceSkill: { off: true }, // K-2021
    recordMySkillRun: { ticket_id: "00000000-0000-4000-8000-000000002021", note: "使った" }, // K-2021
    createOpsSkill: { key: "k144_skill", name: "契約の見本", summary: "見本", does: "見本", out: "none", change_reason: "契約の見本" }, // K-2021
    releaseOpsSkill: { summary: "見本", does: "見本", out: "none", change_reason: "契約の見本" }, // K-2021
    dealOpsSkill: { plan_ids: [], change_reason: "契約の見本" }, // K-2021
  },
};
