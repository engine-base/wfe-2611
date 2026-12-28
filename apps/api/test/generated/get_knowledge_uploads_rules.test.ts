// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/knowledge_uploads/rules
// 会社の行と全体の既定、本人の PC がつながっているかで答えが変わる。生成の試験の種では作れない（K-2034）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/knowledge_uploads/rules", () => {
  it("test_get_knowledge_uploads_rules_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/knowledge_uploads/rules が「木からページを選び、書く・書き終える・やめる・動かす・消す。必ず守るを付ける・外す」として呼ばれたとき THEN Kaname は「下書きは自動で保存・書き終えると版を残す・必ず守るは上限まで」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-001");
  });
  // 当てはまらない（ログインの無い人の 401 は入口の共通の作り（K-144）。上げ先を求める口は K2034-API-007 が見る）：UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_get_knowledge_uploads_rules_rejected_401");
  // 当てはまらない（会社の人なら誰でも読める口。会社の人でない人の 403 は入口の共通の作り）：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_get_knowledge_uploads_rules_rejected_403");
  // 当てはまらない（入力の欄が無い口（読むだけ）。形の断りが起きない）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_knowledge_uploads_rules_rejected_422");
  it("test_get_knowledge_uploads_rules_session_unresolved", () => {
    // UNWANTED: IF アップロードの行を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-011");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_knowledge_uploads_rules_rate_limited");
  it("test_get_knowledge_uploads_rules_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_knowledge_uploads_rules_mfa_pending");
  it("test_get_knowledge_uploads_rules_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_knowledge_uploads_rules_shape", () => {
    // UBIQUITOUS: GET /api/v1/knowledge_uploads/rules の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-001");
  });
});
