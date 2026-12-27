// 葉 K-2017「今日」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口を叩くときの体の見本だけ（道にも問い合わせにも uuid の値は無いので、入口の uuid の行は足さない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { randomUUID } from "node:crypto";
import type { K144Leaf } from "./_base.js";

/** 日本時間の今日（口の今日と同じ式） */
const TODAY = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export const leaf: K144Leaf = {
  setup: async (f) => {
    // 今日の口の振る舞い（葉の hooks のファイルの register・K-326）を、最初の要求の前に 1 回だけ読む // K-2017
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["today"]); // K-2017
  },
  BODIES: {
    commitMyToday: { date: TODAY, ticket_ids: [randomUUID()] }, // K-2017
    closeMyToday: { date: TODAY }, // K-2017
  },
};
