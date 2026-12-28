// カード払いの登録・確定・外す口（K-2043）。振る舞いの本体は apps/api/src/features/F12/billing/card.ts。
//   決済の会社の呼び出し（関門 C7）は要求の時に読む。設定が無い環境は null＝409 E-PAY-007（準備中）
import type { Hook } from "../contract/deps.js";
import { removeCard, saveCard, startCardSetup, type CardDeps } from "../features/F12/billing/card.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function cardDeps(d: Pick<HookDeps, "appPool"> & Partial<Pick<HookDeps, "cards" | "config">>): CardDeps {
  return {
    appPool: d.appPool,
    cards: () => d.cards ?? null,
    publishableKey: () => d.config?.payment?.publishableKey ?? null,
  };
}

export function billingCardHooks(
  d: Pick<HookDeps, "appPool"> & Partial<Pick<HookDeps, "cards" | "config">>,
): Record<string, Hook> {
  const deps = cardDeps(d);
  return {
    // 答えに 1 回きりの字（client_secret）が入るので、冪等の器に残さない
    startCardSetup: { before: startCardSetup(deps), noBody: true, noIdempotency: true },
    saveCard: { before: saveCard(deps), contractAtEntry: true },
    removeCard: { before: removeCard(deps) },
  };
}

export const register = defineHooks({
  name: "billingCardHooks",
  make: (d) => billingCardHooks(d),
  fuzz: "same",
});
