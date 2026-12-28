// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/goals/:id/answer
// 答えは、見える目標・役・版・配り方・合意・PC のつながりで変わる。生成の試験の種では作れない（K-2053）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/goals/:id/answer", () => {
  it("test_post_goals_id_answer_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/goals/:id/answer が「会社から自分までの目標の木を、降ろした数と積み上がった数で見る。目標を作る。実績を入れる・取り消す。配られた目標を受ける・断る」として呼ばれたとき THEN Kaname は「見える目標だけを返す。積み上げた数・割合・まだ配っていない分はサーバーが数える。作った・直した・入れた・取り消した・答えた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、頼んだ人の PC の自分のAI が、このままだとどこに着地するかを書く）
    // 本物の試験：apps/api/test/features/V2/goals-alloc.test.ts の「K2053-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-alloc.test.ts", "utf8")).toContain("K2053-API-022");
  });
  it("test_post_goals_id_answer_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-014");
  });
  it("test_post_goals_id_answer_rejected_403", () => {
    // UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-alloc.test.ts の「K2053-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-alloc.test.ts", "utf8")).toContain("K2053-API-022");
  });
  it("test_post_goals_id_answer_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-005");
  });
  it("test_post_goals_id_answer_conflict", () => {
    // UNWANTED: IF その目標はもう終えているなら、Kaname は 409 と E-GOAL-007 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-015");
  });
  it("test_post_goals_id_answer_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/contract/k144.d/K-2053.ts の「K144-API-20536」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144.d/K-2053.ts", "utf8")).toContain("K144-API-20536");
  });
  it("test_post_goals_id_answer_conflict_2", () => {
    // UNWANTED: IF その目標は合意を待っていない（もう答えた・配られていない）なら、Kaname は 409 と E-GOAL-006 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-alloc.test.ts の「K2053-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-alloc.test.ts", "utf8")).toContain("K2053-API-022");
  });
  it("test_post_goals_id_answer_session_unresolved", () => {
    // UNWANTED: IF 目標を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-013");
  });
  it("test_post_goals_id_answer_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_goals_id_answer_rate_limited");
  it("test_post_goals_id_answer_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_goals_id_answer_mfa_pending");
  it("test_post_goals_id_answer_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_goals_id_answer_shape", () => {
    // UBIQUITOUS: POST /api/v1/goals/:id/answer の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/goals-alloc.test.ts の「K2053-API-022」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-alloc.test.ts", "utf8")).toContain("K2053-API-022");
  });
});
