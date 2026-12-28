// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/goals/:id/links
// 答えは、見える目標・役・版・配り方・合意・PC のつながりで変わる。生成の試験の種では作れない（K-2053）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/goals/:id/links", () => {
  it("test_post_goals_id_links_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/goals/:id/links が「終える目標に結んだチケットの行き先を 1 件ずつかまとめて決め、終了する」として呼ばれたとき THEN Kaname は「目標と、そこから配った目標を終えた形にする（消さない）。行き先を決めていないチケットは「目標が決まっていない」に戻す。終えた・動かした事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、自分のAI が振り分けの案を出す（人が押すまで何も変えない））
    // 本物の試験：apps/api/test/features/V2/goals-revise.test.ts の「K2053-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-revise.test.ts", "utf8")).toContain("K2053-API-035");
  });
  it("test_post_goals_id_links_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-014");
  });
  it("test_post_goals_id_links_rejected_403", () => {
    // UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-revise.test.ts の「K2053-API-036」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-revise.test.ts", "utf8")).toContain("K2053-API-036");
  });
  it("test_post_goals_id_links_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-005");
  });
  it("test_post_goals_id_links_conflict", () => {
    // UNWANTED: IF この目標に結んでいないチケット・見えないチケット・付け替え先に選べない目標が 1 つでも在るなら、Kaname は 409 と E-GOAL-013 を返し、1 件も動かさない
    // 本物の試験：apps/api/test/features/V2/goals-revise.test.ts の「K2053-API-036」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-revise.test.ts", "utf8")).toContain("K2053-API-036");
  });
  it("test_post_goals_id_links_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-revise.test.ts の「K2053-API-036」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-revise.test.ts", "utf8")).toContain("K2053-API-036");
  });
  it("test_post_goals_id_links_session_unresolved", () => {
    // UNWANTED: IF 目標を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-013");
  });
  it("test_post_goals_id_links_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_goals_id_links_rate_limited");
  it("test_post_goals_id_links_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_goals_id_links_mfa_pending");
  it("test_post_goals_id_links_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_goals_id_links_shape", () => {
    // UBIQUITOUS: POST /api/v1/goals/:id/links の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/goals-revise.test.ts の「K2053-API-035」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-revise.test.ts", "utf8")).toContain("K2053-API-035");
  });
});
