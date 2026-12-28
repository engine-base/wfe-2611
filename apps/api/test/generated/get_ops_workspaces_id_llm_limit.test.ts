// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ops/workspaces/:id/llm_limit
// 会社のプランの上限・個別の行・変更の履歴で答えが変わる。種では作れない（K-2025）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ops/workspaces/:id/llm_limit", () => {
  it("test_get_ops_workspaces_id_llm_limit_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ops/workspaces/:id/llm_limit が「許可の表で「許可する」「止める」を押す。費用の表の「上限を変える」から、理由を書き本人確認を取り直して 1 社の月の上限を変える・プランの値に戻す」として呼ばれたとき THEN Kaname は「llm_routes の許可の列を書く。会社ごとの上限は ops_llm_limits に持つ。今月の使用量を提供者ごと・会社ごとに数えて出す。変えた事は運営の記録と会社の記録に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-007");
  });
  it("test_get_ops_workspaces_id_llm_limit_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-005");
  });
  it("test_get_ops_workspaces_id_llm_limit_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-005");
  });
  it("test_get_ops_workspaces_id_llm_limit_not_found", () => {
    // UNWANTED: IF 指した会社が無いか見えないなら、Kaname は 404 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-008");
  });
  it("test_get_ops_workspaces_id_llm_limit_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-008");
  });
  it("test_get_ops_workspaces_id_llm_limit_rate_limited", () => {
    // UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-006");
  });
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_ops_workspaces_id_llm_limit_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ops_workspaces_id_llm_limit_mfa_pending");
  it("test_get_ops_workspaces_id_llm_limit_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ops_workspaces_id_llm_limit_shape", () => {
    // UBIQUITOUS: GET /api/v1/ops/workspaces/:id/llm_limit の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-llm.test.ts の「K2025-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-llm.test.ts", "utf8")).toContain("K2025-API-007");
  });
});
