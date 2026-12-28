// 生成物（scripts/ci/contract.mjs gen ← openapi.yaml）。手で直さない。個別の振る舞いは apps/api/src/hooks/<operationId>.ts に書く（op が呼ぶ）
import type { Hono } from "hono";
import type { Vars } from "../middleware/tenant.js";
import { op, type ContractDeps } from "../contract/op.js";

export function register(app: Hono<Vars>, deps: ContractDeps): void {
  app.get("/api/v1/hypotheses", op(deps, "listHypotheses"));
  app.post("/api/v1/hypotheses", op(deps, "createHypothesis"));
  app.patch("/api/v1/hypotheses/:id", op(deps, "updateHypothesis"));
  app.post("/api/v1/hypotheses/:id/measures", op(deps, "createHypothesisMeasure"));
  app.post("/api/v1/hypotheses/:id/results", op(deps, "recordHypothesisResult"));
  app.post("/api/v1/hypotheses/:id/status", op(deps, "setHypothesisStatus"));
}
