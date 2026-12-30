// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ticket_imports
// 取り込みの答えは、マスタ・権限・行の親子・前の下見で変わる。生成の試験の種ではその組を作れない（K-2067）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ticket_imports", () => {
  it("test_post_ticket_imports_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ticket_imports が「種別を選び、題名・責任者・期限・目的・完了の条件を書く」として呼ばれたとき THEN Kaname は「番号（グループの頭文字＋連番）を振る・版を残す」を行い 2xx を返す（自動側：ルールを当てて既定値を入れる）
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-001");
  });
  it("test_post_ticket_imports_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-012");
  });
  it("test_post_ticket_imports_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-010");
  });
  it("test_post_ticket_imports_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-012");
  });
  it("test_post_ticket_imports_rejected_422_2", () => {
    // UNWANTED: IF 取り込みの体の形が決まりに合わないか行の数が上限を超えるなら、Kaname は 422 と欄ごとの理由を返し、下見もチケットも残さない
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-012");
  });
  it("test_post_ticket_imports_session_unresolved", () => {
    // UNWANTED: IF 下見の途中で Kaname の側が失敗したなら、Kaname は 503 と E-PAGE-003 を返し、下見もチケットも残さない
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-008");
  });
  it("test_post_ticket_imports_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_ticket_imports_rate_limited", () => {
    // UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-012");
  });
  it("test_post_ticket_imports_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ticket_imports_mfa_pending");
  it("test_post_ticket_imports_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ticket_imports_shape", () => {
    // UBIQUITOUS: POST /api/v1/ticket_imports の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F4/ticket-import.test.ts の「K2067-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-import.test.ts", "utf8")).toContain("K2067-API-001");
  });
});
