// AI の動かし方（K-2024）の契約の口の振る舞い。中身は apps/api/src/features/F10/llm-routes/。
//   上限・認証・同意し直しの止めは契約の入口（op.ts）が先に確かめる。管理者かどうかは DB の関数が決める。
//   金庫（関門 C8）と外への関門（C1）が差されていない的でも作れる（預ける口だけが 503 を返す）
import type { Hook } from "../contract/deps.js";
import { llmRoutesFeature, type LlmRoutesDeps } from "../features/F10/llm-routes/index.js";
import { gatewayVerify, registerLlmKeyVerify } from "../features/F10/llm-routes/verify.js";
import { defineHooks } from "./registry.js";

export function llmRoutesHooks(d: LlmRoutesDeps): Record<string, Hook> {
  const f = llmRoutesFeature(d);
  return {
    getLlmRoutes: { before: f.read },
    updateLlmRoutes: { before: f.save, contractAtEntry: true },
    ackLlmOverage: { before: f.ackOverage, noBody: true },
    putLlmKey: { before: f.putKey, contractAtEntry: true },
    revokeLlmKey: { before: f.revokeKey, noBody: true },
    ackLlmKeyAlert: { before: f.ackKeyAlert, noBody: true },
  };
}

export const register = defineHooks({
  name: "llmRoutesHooks",
  make: (d) => {
    if (d.actions) registerLlmKeyVerify(d.actions);
    return llmRoutesHooks({
      appPool: d.appPool,
      secrets: d.secrets,
      verifyKey: d.actions ? gatewayVerify(d.actions) : undefined,
      config: d.config ? { env: d.config.env } : undefined,
    });
  },
  fuzz: "same",
});
