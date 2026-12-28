// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ops/recovery_settings
// 頼みの様子（番号・会社への確かめ・済んだか）・担当・要る確かめの設定で答えが変わり、メールを送って運営と会社の記録を書く。種では作れない（K-2045）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ops/recovery_settings", () => {
  it("test_get_ops_recovery_settings_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ops/recovery_settings が「受信箱で答える」として呼ばれたとき THEN Kaname は「相手に知らせる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-040」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-040");
  });
  it("test_get_ops_recovery_settings_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-035");
  });
  it("test_get_ops_recovery_settings_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-035");
  });
  // 当てはまらない（問い合わせも体も受けない口。知らない問い合わせの 422 は入口の共通（K-144））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_ops_recovery_settings_rejected_422");
  it("test_get_ops_recovery_settings_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-041");
  });
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_ops_recovery_settings_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ops_recovery_settings_mfa_pending");
  it("test_get_ops_recovery_settings_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ops_recovery_settings_shape", () => {
    // UBIQUITOUS: GET /api/v1/ops/recovery_settings の副作用は関門 C2・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-040」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-040");
  });
});
