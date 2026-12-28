// 退会する口の登録（K-2027）：getWorkspaceClosure・requestWorkspaceClosure・cancelWorkspaceClosure。
//   振る舞いの本体は apps/api/src/features/F10/account-close/closure.ts（DB の関数 app.account_close_view・_request・_cancel）。
//   体の形（confirm_name の 1〜100 字・strict）と本人確認の取り直しは契約の入口が見る
import type { Hook } from "../contract/deps.js";
import {
  createCancelWorkspaceClosure,
  createGetWorkspaceClosure,
  createRequestWorkspaceClosure,
} from "../features/F10/account-close/closure.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function workspaceClosureHooks(d: HookDeps): Record<string, Hook> {
  return {
    getWorkspaceClosure: { before: createGetWorkspaceClosure(d) },
    requestWorkspaceClosure: { before: createRequestWorkspaceClosure(d) },
    cancelWorkspaceClosure: { before: createCancelWorkspaceClosure(d) },
  };
}

export const register = defineHooks({
  name: "workspaceClosureHooks",
  make: (d) => workspaceClosureHooks(d),
  fuzz: "same",
});
