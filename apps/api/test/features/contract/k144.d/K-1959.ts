// K-1959「PC と使った量の設定を変える口（updateMyUsage）」が、共有の試験 ../k144-contract.test.ts に足す分（置き方は README.md・K-378）。
//   口に :id も uuid の問い合わせも無いので、体だけを渡す。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { K144Leaf } from "./_base.js";

export const leaf: K144Leaf = {
  setup: async (f) => {
    (await import("../../F3/leaf-hooks.js")).leafHooks(f, ["my-usage"]);
  },
  BODIES: {
    updateMyUsage: { notify_at_percent: 80 },
  },
};
