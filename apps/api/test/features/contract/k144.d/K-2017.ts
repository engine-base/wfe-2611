// 葉 K-2017「タスク（今日の分）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口を叩くときの体の見本と、入口の uuid の行（道の値 :id を持つ口 3 つ。行 ID は段 8 の枠 K144-API-0890〜0892）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import type { K144Leaf } from "./_base.js";

/** 日本時間の今日（口の今日と同じ式） */
const TODAY = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export const leaf: K144Leaf = {
  setup: async (f) => {
    // タスクの今日の分の口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2017
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["task-day"]); // K-2017
  },
  UUID_PARAM_CASES: [
    ["K144-API-0890", "setTicketTaskMark", "path", "id"], // K-2017
    ["K144-API-0891", "updateTalkDigestItem", "path", "id"], // K-2017
    ["K144-API-0892", "reportTaskNote", "path", "id"], // K-2017
  ],
  BODIES: {
    commitMyTaskDay: { date: TODAY, ticket_ids: [randomUUID()] }, // K-2017
    closeMyTaskDay: { date: TODAY }, // K-2017
    requestMyTaskNote: { date: TODAY, kind: "letter" }, // K-2017
    setTicketTaskMark: { next_move: "試験" }, // K-2017
    updateTalkDigestItem: { state: "kept" }, // K-2017
    reportTaskNote: { failed: "試験" }, // K-2017
  },
};
