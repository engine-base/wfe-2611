// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。DELETE /api/v1/tickets/:id/attachments/:attachment_id
// 付いた先・書ける人か・完了したかで答えが変わる。生成の試験の種ではファイルの付いたチケットを作れない（K-2066）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("DELETE /api/v1/tickets/:id/attachments/:attachment_id", () => {
  it("test_delete_tickets_id_attachments_attachment_id_ok", () => {
    // EVENT-DRIVEN: WHEN DELETE /api/v1/tickets/:id/attachments/:attachment_id が「区画ごとに書く」として呼ばれたとき THEN Kaname は「区画ごとに版を残す」を行い 2xx を返す（自動側：抜けを指摘する）
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-026");
  });
  it("test_delete_tickets_id_attachments_attachment_id_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-027」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-027");
  });
  it("test_delete_tickets_id_attachments_attachment_id_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-027」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-027");
  });
  it("test_delete_tickets_id_attachments_attachment_id_not_found", () => {
    // UNWANTED: IF チケットか、その本文に付いたファイルが無いなら、Kaname は 404 を返し、何も外さない
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-027」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-027");
  });
  it("test_delete_tickets_id_attachments_attachment_id_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/contract/k144.d/K-2066.ts の「K144-API-20663」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144.d/K-2066.ts", "utf8")).toContain("K144-API-20663");
  });
  it("test_delete_tickets_id_attachments_attachment_id_conflict", () => {
    // UNWANTED: IF 完了したチケットのファイルを外そうとしたなら、Kaname は 409 と E-SEC-005 を返し、何も外さない
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-027」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-027");
  });
  it("test_delete_tickets_id_attachments_attachment_id_session_unresolved", () => {
    // UNWANTED: IF ファイルの行か置き場が使えないなら、Kaname は 503 と E-PAGE-003 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-012");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_delete_tickets_id_attachments_attachment_id_rate_limited");
  it("test_delete_tickets_id_attachments_attachment_id_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_delete_tickets_id_attachments_attachment_id_mfa_pending");
  it("test_delete_tickets_id_attachments_attachment_id_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_delete_tickets_id_attachments_attachment_id_shape", () => {
    // UBIQUITOUS: DELETE /api/v1/tickets/:id/attachments/:attachment_id の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F4/attachments-attach.test.ts の「K2066-AP-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments-attach.test.ts", "utf8")).toContain("K2066-AP-026");
  });
});
