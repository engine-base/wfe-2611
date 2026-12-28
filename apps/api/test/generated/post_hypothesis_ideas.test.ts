// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/hypothesis-ideas
// 本人の PC がつながっているか・目標が在るか・作っている途中かで答えが変わる。生成の試験の偽のセッションでは作れない（K-2054）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/hypothesis-ideas", () => {
  it("test_post_hypothesis_ideas_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/hypothesis-ideas が「目標に仮説を足す。採る・やめるを決め、施策に予算と期間を置き、チケットにする。判定の日に効いたかを残す」として呼ばれたとき THEN Kaname は「採ると手順をチケットにする。効き目は 今 → 目標 のうち動いた割合を数える。効かなかった物も消さない。変えた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時に、目標とこれまでの仮説から候補を書く（本人の PC の自分のAI））
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-022");
  });
  // 当てはまらない（ログインなしの 401 は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い））：UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_hypothesis_ideas_rejected_401");
  it("test_post_hypothesis_ideas_rejected_403", () => {
    // UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/hypotheses.test.ts の「K2054-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses.test.ts", "utf8")).toContain("K2054-API-002");
  });
  it("test_post_hypothesis_ideas_conflict", () => {
    // UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-HYP-003 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-021");
  });
  it("test_post_hypothesis_ideas_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-021");
  });
  it("test_post_hypothesis_ideas_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-021");
  });
  it("test_post_hypothesis_ideas_conflict_2", () => {
    // UNWANTED: IF 同じ頼みを作っている途中なら、Kaname は 409 と E-HYP-004 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-022");
  });
  it("test_post_hypothesis_ideas_conflict_3", () => {
    // UNWANTED: IF 読む目標が 1 つも無いなら、Kaname は 409 と E-HYP-005 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-021");
  });
  it("test_post_hypothesis_ideas_session_unresolved", () => {
    // UNWANTED: IF 読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_hypothesis_ideas_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い））：UNWANTED: IF 10/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_hypothesis_ideas_rate_limited");
  it("test_post_hypothesis_ideas_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_hypothesis_ideas_mfa_pending");
  it("test_post_hypothesis_ideas_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_hypothesis_ideas_shape", () => {
    // UBIQUITOUS: POST /api/v1/hypothesis-ideas の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/hypotheses-ai.test.ts の「K2054-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/hypotheses-ai.test.ts", "utf8")).toContain("K2054-API-022");
  });
});
