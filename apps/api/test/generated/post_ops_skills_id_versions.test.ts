// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ops/skills/:id/versions
// 版を出す口は、今の版の中身で答えが変わり、DB の関数が版と運営の記録を 1 つの取引で書く。生成の試験の種では作れない（K-2021）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ops/skills/:id/versions", () => {
  it("test_post_ops_skills_id_versions_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ops/skills/:id/versions が「スキル・フック・テンプレの 3 つのタブで、1 件を開いて中身を直す（次の版の下書きになる）。配るプランを選び、確かめてから版を出す。止める。スキルに付けるタグを管理する」として呼ばれたとき THEN Kaname は「版を出すと、配るプランの会社に配りを足し、外れた会社の配りを消した印にする。フックは、かけた時からスキルを止める・承認を挟む。作った・直した・版を出した・止めた事を運営の記録に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-006");
  });
  it("test_post_ops_skills_id_versions_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-005");
  });
  it("test_post_ops_skills_id_versions_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-005");
  });
  it("test_post_ops_skills_id_versions_not_found", () => {
    // UNWANTED: IF 指した物が運営のスキルでないなら、Kaname は 404 を返し、版も配りも変えない
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-007");
  });
  it("test_post_ops_skills_id_versions_conflict", () => {
    // UNWANTED: IF 名前と中身が今の版と同じなら、Kaname は 409 と E-SKILL-005 を返し、版も運営の記録も足さない
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-006");
  });
  it("test_post_ops_skills_id_versions_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-007");
  });
  it("test_post_ops_skills_id_versions_session_unresolved", () => {
    // UNWANTED: IF スキルを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ops_skills_id_versions_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2018・K-2024 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_ops_skills_id_versions_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_ops_skills_id_versions_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ops_skills_id_versions_mfa_pending");
  it("test_post_ops_skills_id_versions_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ops_skills_id_versions_shape", () => {
    // UBIQUITOUS: POST /api/v1/ops/skills/:id/versions の副作用は関門 C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F5/member-skills-ops.test.ts の「K2021-OPS-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills-ops.test.ts", "utf8")).toContain("K2021-OPS-006");
  });
});
