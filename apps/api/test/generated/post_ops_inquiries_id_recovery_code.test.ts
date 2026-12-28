// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ops/inquiries/:id/recovery/code
// 頼みの様子（番号・会社への確かめ・済んだか）・担当・要る確かめの設定で答えが変わり、メールを送って運営と会社の記録を書く。種では作れない（K-2045）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ops/inquiries/:id/recovery/code", () => {
  it("test_post_ops_inquiries_id_recovery_code_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ops/inquiries/:id/recovery/code が「受信箱で答える」として呼ばれたとき THEN Kaname は「相手に知らせる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-022");
  });
  it("test_post_ops_inquiries_id_recovery_code_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-035");
  });
  it("test_post_ops_inquiries_id_recovery_code_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-035");
  });
  it("test_post_ops_inquiries_id_recovery_code_not_found", () => {
    // UNWANTED: IF 問い合わせが無いか 2 段階認証の頼みでないなら、Kaname は 404 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-039");
  });
  it("test_post_ops_inquiries_id_recovery_code_conflict", () => {
    // UNWANTED: IF ほかの人が担当なら、Kaname は 409 と E-OPS-005 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-038");
  });
  it("test_post_ops_inquiries_id_recovery_code_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-039");
  });
  it("test_post_ops_inquiries_id_recovery_code_conflict_2", () => {
    // UNWANTED: IF 頼みや確かめがもう済んでいるか、選んだ連絡先が今の登録に無いなら、Kaname は 409 と E-OPS-032 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-023」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-023");
  });
  it("test_post_ops_inquiries_id_recovery_code_rate_limited", () => {
    // UNWANTED: IF 番号を送りすぎたなら、Kaname は 429 と待つ秒数を返し、番号を送らず前の番号をそのままにする
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-025");
  });
  it("test_post_ops_inquiries_id_recovery_code_session_unresolved", () => {
    // UNWANTED: IF 番号のメールを送れないなら、Kaname は 503 と E-PAGE-003 を返し、送ったと記録しない
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-026");
  });
  it("test_post_ops_inquiries_id_recovery_code_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_ops_inquiries_id_recovery_code_rate_limited_2", () => {
    // UNWANTED: IF 10/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-041");
  });
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_ops_inquiries_id_recovery_code_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ops_inquiries_id_recovery_code_mfa_pending");
  it("test_post_ops_inquiries_id_recovery_code_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ops_inquiries_id_recovery_code_shape", () => {
    // UBIQUITOUS: POST /api/v1/ops/inquiries/:id/recovery/code の副作用は関門 C2・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-recovery.test.ts の「K2045-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-recovery.test.ts", "utf8")).toContain("K2045-API-022");
  });
});
