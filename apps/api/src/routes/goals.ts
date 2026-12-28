// 生成物（scripts/ci/contract.mjs gen ← openapi.yaml）。手で直さない。個別の振る舞いは apps/api/src/hooks/<operationId>.ts に書く（op が呼ぶ）
import type { Hono } from "hono";
import type { Vars } from "../middleware/tenant.js";
import { op, type ContractDeps } from "../contract/op.js";

export function register(app: Hono<Vars>, deps: ContractDeps): void {
  app.get("/api/v1/goals", op(deps, "listGoals"));
  app.post("/api/v1/goals", op(deps, "createGoal"));
  app.patch("/api/v1/goals/:id", op(deps, "updateGoal"));
  app.get("/api/v1/goals/:id/allocation", op(deps, "getGoalAllocation"));
  app.put("/api/v1/goals/:id/allocation", op(deps, "allocateGoal"));
  app.post("/api/v1/goals/:id/answer", op(deps, "answerGoalAllocation"));
  app.post("/api/v1/goals/:id/cascade", op(deps, "applyGoalCascade"));
  app.post("/api/v1/goals/:id/end", op(deps, "endGoal"));
  app.post("/api/v1/goals/:id/entries", op(deps, "recordGoalActual"));
  app.post("/api/v1/goals/:id/links", op(deps, "moveGoalLinks"));
  app.get("/api/v1/goals/:id/revision", op(deps, "getGoalRevision"));
  app.post("/api/v1/goals/:id/revisions", op(deps, "reviseGoal"));
  app.get("/api/v1/goals/:id/trend", op(deps, "getGoalTrend"));
}
