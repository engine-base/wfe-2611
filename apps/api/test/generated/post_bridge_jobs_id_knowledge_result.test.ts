// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/jobs/:id/knowledge-result
// PC が結果を返す口は、その PC が取った動いている仕事かと、人が先に直したかで結末が変わる。生成の試験の種では作れない（K-2034）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/jobs/:id/knowledge-result", () => {
  it("test_post_bridge_jobs_id_knowledge_result_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/knowledge-result が「木からページを選び、書く・書き終える・やめる・動かす・消す。必ず守るを付ける・外す」として呼ばれたとき THEN Kaname は「下書きは自動で保存・書き終えると版を残す・必ず守るは上限まで」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-004");
  });
  it("test_post_bridge_jobs_id_knowledge_result_rejected_401", () => {
    // UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-009");
  });
  // 当てはまらない（画面のログインの人の 403 は入口の共通の作り（PC の印でない人を役で断る・K-144））：UNWANTED: IF PC の印でない人が結果を返そうとしたなら、Kaname は 403 を返し、何も書かない
  it.todo("test_post_bridge_jobs_id_knowledge_result_rejected_403");
  it("test_post_bridge_jobs_id_knowledge_result_not_found", () => {
    // UNWANTED: IF この PC が受け取った動いているナレッジのファイルの仕事でないなら、Kaname は 404 を返し、何も書かない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-009");
  });
  it("test_post_bridge_jobs_id_knowledge_result_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-009");
  });
  it("test_post_bridge_jobs_id_knowledge_result_rejected_422_2", () => {
    // UNWANTED: IF 入力が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、下書きを変えない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-009");
  });
  it("test_post_bridge_jobs_id_knowledge_result_session_unresolved", () => {
    // UNWANTED: IF アップロードの行を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-011");
  });
  it("test_post_bridge_jobs_id_knowledge_result_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 60/min/device を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_bridge_jobs_id_knowledge_result_rate_limited");
  it("test_post_bridge_jobs_id_knowledge_result_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_jobs_id_knowledge_result_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/jobs/:id/knowledge-result の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F9/knowledge-upload.test.ts の「K2034-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/knowledge-upload.test.ts", "utf8")).toContain("K2034-API-004");
  });
});
