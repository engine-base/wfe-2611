// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。DELETE /api/v1/workspace/closure
// 取り消しは、取り消せる期間の境・手続き中かどうか・消す仕事が取りかかったか・押せる人で答えが変わる（K-2027）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("DELETE /api/v1/workspace/closure", () => {
  it("test_delete_workspace_closure_ok", () => {
    // EVENT-DRIVEN: WHEN DELETE /api/v1/workspace/closure が「消える物・残る物を確かめ、ワークスペースの名前を打ち、本人確認を取り直して申し込む。期間の中は取り消す」として呼ばれたとき THEN Kaname は「全員のセッションと Claude からの接続を切る。期間が過ぎたら消す仕事がデータを消し、消した証明を残す。証跡に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-012");
  });
  it("test_delete_workspace_closure_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-013");
  });
  it("test_delete_workspace_closure_rejected_403", () => {
    // UNWANTED: IF 消す権限の無い人が呼んだなら、Kaname は 403 を返し、手続きもセッションも接続も記録も変えない
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-013");
  });
  it("test_delete_workspace_closure_rejected_403_2", () => {
    // UNWANTED: IF 本人確認の取り直しが無いなら、Kaname は 403 と STEP_UP_REQUIRED を返し、手続きを変えない
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-013");
  });
  it("test_delete_workspace_closure_conflict", () => {
    // UNWANTED: IF 退会の手続き中でないか、取り消せる期間を過ぎたなら、Kaname は 409 を返し、手続きも記録も変えない
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-014");
  });
  it("test_delete_workspace_closure_session_unresolved", () => {
    // UNWANTED: IF 手続きを読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-018」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-018");
  });
  // 当てはまらない（上限は入口の共通（op.ts の limits）で、口ごとの上限の数を契約に持たない。上限の 429 は入口の共通の試験と K2027-API-016（申し込む口）が見る）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_delete_workspace_closure_rate_limited");
  it("test_delete_workspace_closure_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_delete_workspace_closure_mfa_pending");
  it("test_delete_workspace_closure_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_delete_workspace_closure_shape", () => {
    // UBIQUITOUS: DELETE /api/v1/workspace/closure の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/account-close.test.ts の「K2027-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/account-close.test.ts", "utf8")).toContain("K2027-API-012");
  });
});
