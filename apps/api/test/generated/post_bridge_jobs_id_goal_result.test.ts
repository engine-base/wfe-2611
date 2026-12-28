// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/jobs/:id/goal-result
// 答えは、見える目標・役・版・配り方・合意・PC のつながりで変わる。生成の試験の種では作れない（K-2053）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/jobs/:id/goal-result", () => {
  it("test_post_bridge_jobs_id_goal_result_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/goal-result が「会社から自分までの目標の木を、降ろした数と積み上がった数で見る。目標を作る。実績を入れる・取り消す。配られた目標を受ける・断る」として呼ばれたとき THEN Kaname は「見える目標だけを返す。積み上げた数・割合・まだ配っていない分はサーバーが数える。作った・直した・入れた・取り消した・答えた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、頼んだ人の PC の自分のAI が、このままだとどこに着地するかを書く）
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-044」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-044");
  });
  it("test_post_bridge_jobs_id_goal_result_ok_2", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/goal-result が「新しい数・期間・単位と理由を入れて改訂する。下の目標の新しい数の案を見て配る」として呼ばれたとき THEN Kaname は「前の版を残して新しい版を足す。結んだチケットに「目標が変わった」の印を出す。改訂した・配り直した事を証跡に残す」を行い 2xx を返す（自動側：今の割合のまま合計が合う案を計算する。頼まれた時だけ、自分のAI が割合を変えた案を出す）
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-044」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-044");
  });
  it("test_post_bridge_jobs_id_goal_result_ok_3", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/goal-result が「終える目標に結んだチケットの行き先を 1 件ずつかまとめて決め、終了する」として呼ばれたとき THEN Kaname は「目標と、そこから配った目標を終えた形にする（消さない）。行き先を決めていないチケットは「目標が決まっていない」に戻す。終えた・動かした事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、自分のAI が振り分けの案を出す（人が押すまで何も変えない））
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-044」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-044");
  });
  it("test_post_bridge_jobs_id_goal_result_rejected_401", () => {
    // UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-046」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-046");
  });
  it("test_post_bridge_jobs_id_goal_result_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-046」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-046");
  });
  it("test_post_bridge_jobs_id_goal_result_not_found", () => {
    // UNWANTED: IF この PC が受け取った動いている目標の仕事でないなら、Kaname は 404 を返し、何も書かない
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-046」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-046");
  });
  it("test_post_bridge_jobs_id_goal_result_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-044」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-044");
  });
  it("test_post_bridge_jobs_id_goal_result_rejected_422_2", () => {
    // UNWANTED: IF 返した答えが決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も案も変えない
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-045」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-045");
  });
  it("test_post_bridge_jobs_id_goal_result_session_unresolved", () => {
    // UNWANTED: IF 目標を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-047」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-047");
  });
  it("test_post_bridge_jobs_id_goal_result_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い））：UNWANTED: IF 60/min/device を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_bridge_jobs_id_goal_result_rate_limited");
  it("test_post_bridge_jobs_id_goal_result_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_jobs_id_goal_result_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/jobs/:id/goal-result の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/goals-ai.test.ts の「K2053-API-044」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-ai.test.ts", "utf8")).toContain("K2053-API-044");
  });
});
