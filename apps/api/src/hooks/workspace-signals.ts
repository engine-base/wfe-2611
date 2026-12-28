// 印を出す日数を変える口の登録（K-1957）：updateWorkspaceSignals。振る舞いの本体は apps/api/src/features/F10/workspace/signals.ts。
//   前処理（input）が「1 つ以上・1〜90 の整数」を見て、before が 1 つの取引で値と記録を書く
import type { Hook } from "../contract/deps.js";
import { checkSignalsInput, createUpdateWorkspaceSignals } from "../features/F10/workspace/signals.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function workspaceSignalsHooks(d: HookDeps): Record<string, Hook> {
  return {
    updateWorkspaceSignals: { input: checkSignalsInput, before: createUpdateWorkspaceSignals({ appPool: d.appPool }) },
  };
}

export const register = defineHooks({
  name: "workspaceSignalsHooks",
  make: (d) => workspaceSignalsHooks(d),
  fuzz: "same",
});
