// 自分の目標（/my-progress・A25）とふりかえり（/review・A26）の契約の口 4 本（K-2054）。振る舞いの本体は apps/api/src/features/V2/review/ops.ts
import type { Hook } from "../contract/deps.js";
import {
  createGetMyProgress,
  createGetReview,
  createRequestReviewReading,
  createSetReviewShares,
  readingInput,
  sharesInput,
} from "../features/V2/review/ops.js";
import { defineHooks, type HookDeps } from "./registry.js";

export function goalReviewHooks(d: HookDeps): Record<string, Hook> {
  const p = d.appPool;
  return {
    getMyProgress: { contractAtEntry: true, before: createGetMyProgress(p) },
    getReview: { contractAtEntry: true, before: createGetReview(p) },
    requestReviewReading: { contractAtEntry: true, input: readingInput, before: createRequestReviewReading(p) },
    setReviewShares: { contractAtEntry: true, input: sharesInput, before: createSetReviewShares(p) },
  };
}

export const register = defineHooks({
  name: "goalReviewHooks",
  make: (d) => goalReviewHooks(d),
  fuzz: "same",
});
