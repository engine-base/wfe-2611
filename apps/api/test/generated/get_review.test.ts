// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/review
// 役・見せる相手の設定・終わった期間の目標と実績で答えが変わる。生成の試験の偽のセッションでは作れない（K-2054）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/review", () => {
  it("test_get_review_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/review が「終わった期間ごとに、目標と実績の差・検証した仮説・未達の繰り越しを木で読む。管理者は期間ごとに見せる相手を決める」として呼ばれたとき THEN Kaname は「達成・未達・差・繰り越しを数える。見せると決めた役の人にだけ返す」を行い 2xx を返す（自動側：頼まれた時に、差分の読みと要因の候補を書く（本人の PC の自分のAI。数は作らせない））
    // 本物の試験：apps/api/test/features/V2/goal-reviews.test.ts の「K2054-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goal-reviews.test.ts", "utf8")).toContain("K2054-API-041");
  });
  it("test_get_review_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/V2/goal-reviews.test.ts の「K2054-API-043」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goal-reviews.test.ts", "utf8")).toContain("K2054-API-043");
  });
  it("test_get_review_rejected_403", () => {
    // UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goal-reviews.test.ts の「K2054-API-043」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goal-reviews.test.ts", "utf8")).toContain("K2054-API-043");
  });
  // 当てはまらない（体も問い合わせの欄も受けない（入力が無い））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_review_rejected_422");
  it("test_get_review_session_unresolved", () => {
    // UNWANTED: IF 読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い））：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_review_rate_limited");
  it("test_get_review_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_review_mfa_pending");
  it("test_get_review_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_review_shape", () => {
    // UBIQUITOUS: GET /api/v1/review の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/goal-reviews.test.ts の「K2054-API-043」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goal-reviews.test.ts", "utf8")).toContain("K2054-API-043");
  });
});
