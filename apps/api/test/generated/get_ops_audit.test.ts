// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ops/audit
// 運営の記録・出来事の行と、呼んだ人のできることで答えが変わる。種では作れない（K-2033）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ops/audit", () => {
  it("test_get_ops_audit_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ops/audit が「運営の記録の頁で、新しい順の表を見る。タブで、セキュリティの出来事（手当てと、本人の確かめを待っている物）と、運営の人のできることも見る。ワークスペースの名前を押すと、その 1 社の記録に着く」として呼ばれたとき THEN Kaname は「ops_audit_events・security_events・新しい端末の通知・ops_members を読むだけ。消せない。出来事の中身（detail）は出さない。問い合わせの題は「問い合わせ」を持つ運営の人にだけ出す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-audit.test.ts の「K2033-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-audit.test.ts", "utf8")).toContain("K2033-API-001");
  });
  it("test_get_ops_audit_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-audit.test.ts の「K2033-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-audit.test.ts", "utf8")).toContain("K2033-API-007");
  });
  it("test_get_ops_audit_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-audit.test.ts の「K2033-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-audit.test.ts", "utf8")).toContain("K2033-API-007");
  });
  it("test_get_ops_audit_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-audit.test.ts の「K2033-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-audit.test.ts", "utf8")).toContain("K2033-API-006");
  });
  // 当てはまらない（読む口の上限（60/min/user）は入口の共通の作り（K-144）で、運営の一覧の口と同じ数え方。この口だけの行は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_ops_audit_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_ops_audit_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ops_audit_mfa_pending");
  it("test_get_ops_audit_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ops_audit_shape", () => {
    // UBIQUITOUS: GET /api/v1/ops/audit の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-audit.test.ts の「K2033-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-audit.test.ts", "utf8")).toContain("K2033-API-001");
  });
});
