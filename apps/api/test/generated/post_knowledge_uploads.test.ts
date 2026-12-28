// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/knowledge_uploads
// 棚・フォルダ・決まりの行・上げている途中の数で答えが変わり、1 回だけの印を作る。生成の試験の種では作れない（K-2034）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/knowledge_uploads", () => {
  it("test_post_knowledge_uploads_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/knowledge_uploads が「木からページを選び、書く・書き終える・やめる・動かす・消す。必ず守るを付ける・外す」として呼ばれたとき THEN Kaname は「下書きは自動で保存・書き終えると版を残す・必ず守るは上限まで」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-002");
  });
  it("test_post_knowledge_uploads_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_rejected_403", () => {
    // UNWANTED: IF 書けない棚へのアップロードなら、Kaname は 403 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_conflict", () => {
    // UNWANTED: IF 同時にアップロードできる数を超えるなら、Kaname は 409 と E-KNW-133 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_rejected_422", () => {
    // UNWANTED: IF ファイルが上限より大きいなら、Kaname は 422 と E-KNW-130 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_not_found", () => {
    // UNWANTED: IF 置く棚かフォルダが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_rejected_422_2", () => {
    // UNWANTED: IF 実行できる形式のファイルなら、Kaname は 422 と E-KNW-131 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_rejected_422_3", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も作らない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-007");
  });
  it("test_post_knowledge_uploads_session_unresolved", () => {
    // UNWANTED: IF アップロードの行を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-011");
  });
  it("test_post_knowledge_uploads_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_knowledge_uploads_rate_limited");
  it("test_post_knowledge_uploads_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_knowledge_uploads_mfa_pending");
  it("test_post_knowledge_uploads_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_knowledge_uploads_shape", () => {
    // UBIQUITOUS: POST /api/v1/knowledge_uploads の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-002");
  });
});
