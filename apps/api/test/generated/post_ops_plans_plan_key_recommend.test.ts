// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ops/plans/:plan_key/recommend
// おすすめの印は、値段を決めるを持つか・今のおすすめ・まだ決めていない新しいプランかで答えが変わり、プランの印と運営の記録を書く。種では作れない（K-2029）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ops/plans/:plan_key/recommend", () => {
  it("test_post_ops_plans_plan_key_recommend_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ops/plans/:plan_key/recommend が「新しい版の案（前後の差・いまの顧客の扱い・理由）を作り、値段を決められる別の人が影響を見て決めるか差し戻す」として呼ばれたとき THEN Kaname は「決めるといまの顧客にお知らせを出し、記録に残す（消せない）」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-025");
  });
  it("test_post_ops_plans_plan_key_recommend_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-026");
  });
  it("test_post_ops_plans_plan_key_recommend_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-026");
  });
  it("test_post_ops_plans_plan_key_recommend_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-026");
  });
  // 当てはまらない（体は読まない。道の plan_key の形（鍵の形でなければ 422）は契約の pattern と口の 2 層目（recommend.ts）が断るが、行の表に形の外の鍵の行が無い（K-2029 の報告に書いた・試験は実装の段で足さない））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_post_ops_plans_plan_key_recommend_rejected_422_2");
  it("test_post_ops_plans_plan_key_recommend_not_found", () => {
    // UNWANTED: IF 無いプランかまだ決めていない新しいプランを指したなら、Kaname は 404 を返し、印も記録も変えない
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-026");
  });
  it("test_post_ops_plans_plan_key_recommend_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（60/min/user は入口の共通の上限の作り（K-144）。この口だけの数え方は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_ops_plans_plan_key_recommend_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_ops_plans_plan_key_recommend_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ops_plans_plan_key_recommend_mfa_pending");
  it("test_post_ops_plans_plan_key_recommend_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-027」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-027");
  });
  it("test_post_ops_plans_plan_key_recommend_shape", () => {
    // UBIQUITOUS: POST /api/v1/ops/plans/:plan_key/recommend の副作用は関門 C2・C4・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-plan-shape.test.ts の「K2029-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-plan-shape.test.ts", "utf8")).toContain("K2029-API-025");
  });
});
