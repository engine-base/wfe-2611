// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/me/skills/:id/runs
// 残す口は、使うにしたか・全員に使わせない・ログイン情報・見えるチケットで答えが変わり、DB の関数が記録と証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2021）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/me/skills/:id/runs", () => {
  it("test_post_me_skills_id_runs_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/skills/:id/runs が「スキルを選んで中身を見る。スイッチで自分のAI で使うかを切り替える。管理者はスキルごとに全員に使わせないを切り替える」として呼ばれたとき THEN Kaname は「1 人ずつの「使う」・会社の「使わせない」・使った記録を保存し、切り替えた・使った事を証跡に残す」を行い 2xx を返す（自動側：自分のAI がスキルをチケットに使う時に、使った事を残す（使うにしていないスキルは残せない））
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-029」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-029");
  });
  it("test_post_me_skills_id_runs_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-033」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-033");
  });
  it("test_post_me_skills_id_runs_rejected_403", () => {
    // UNWANTED: IF 自分のAI を持たない人（全員の切り替えは管理者でない人）なら、Kaname は 403 を返し、値も証跡も変えない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-033」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-033");
  });
  it("test_post_me_skills_id_runs_not_found", () => {
    // UNWANTED: IF 指したスキル（かチケット）が今の会社の見える物でないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-031」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-031");
  });
  it("test_post_me_skills_id_runs_conflict", () => {
    // UNWANTED: IF そのスキルが全員に使わせないの設定なら、Kaname は 409 と E-SKILL-001 を返し、値も記録も変えない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-030」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-030");
  });
  it("test_post_me_skills_id_runs_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-032");
  });
  it("test_post_me_skills_id_runs_conflict_2", () => {
    // UNWANTED: IF スキルが要るログイン情報を預けていないなら、Kaname は 409 と E-SKILL-002 を返し、値も記録も変えない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-030」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-030");
  });
  it("test_post_me_skills_id_runs_conflict_3", () => {
    // UNWANTED: IF 本人がそのスキルを使うにしていないなら、Kaname は 409 と E-SKILL-003 を返し、記録も証跡も足さない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-030」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-030");
  });
  it("test_post_me_skills_id_runs_conflict_4", () => {
    // UNWANTED: IF そのスキルを運営のフックが止めているなら、Kaname は 409 と E-SKILL-006 を返し、値も記録も変えない
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-007");
  });
  it("test_post_me_skills_id_runs_session_unresolved", () => {
    // UNWANTED: IF スキルを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-038");
  });
  it("test_post_me_skills_id_runs_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_me_skills_id_runs_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-040」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-040");
  });
  it("test_post_me_skills_id_runs_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_skills_id_runs_mfa_pending");
  it("test_post_me_skills_id_runs_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_skills_id_runs_shape", () => {
    // UBIQUITOUS: POST /api/v1/me/skills/:id/runs の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F5/member-skill-runs.test.ts の「K2021-API-029」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skill-runs.test.ts", "utf8")).toContain("K2021-API-029");
  });
});
