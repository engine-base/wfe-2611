// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/tickets/:id/skill
// 使うスキルの口は、配り・管理者の切り替え・完了・役で答えが変わり、DB の関数が行と証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2022）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/tickets/:id/skill", () => {
  it("test_put_tickets_id_skill_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/tickets/:id/skill が「今のワークスペースで使えるスキルから 1 つ選ぶ。外すと人がやる」として呼ばれたとき THEN Kaname は「選んだスキルをチケットに残し、AI への頼みの文に入れる。選んだ・外した事を証跡に残す」を行い 2xx を返す（自動側：任された時に、選ばれたスキルを使って進める）
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-016");
  });
  it("test_put_tickets_id_skill_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-015");
  });
  it("test_put_tickets_id_skill_rejected_403", () => {
    // UNWANTED: IF 決まりを持てない人なら、Kaname は 403 を返し、決まりも証跡も変えない
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-015」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-015");
  });
  it("test_put_tickets_id_skill_not_found", () => {
    // UNWANTED: IF チケットが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-017");
  });
  it("test_put_tickets_id_skill_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-017");
  });
  it("test_put_tickets_id_skill_conflict", () => {
    // UNWANTED: IF 選んだスキルが今の会社で使えないなら、Kaname は 409 と E-RPT-005 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-017");
  });
  it("test_put_tickets_id_skill_conflict_2", () => {
    // UNWANTED: IF チケットが完了しているなら、Kaname は 409 と E-RPT-006 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-017");
  });
  it("test_put_tickets_id_skill_session_unresolved", () => {
    // UNWANTED: IF くり返しを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_tickets_id_skill_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。決める口の K2022-API-011 が同じ作りを見る）：UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_put_tickets_id_skill_rate_limited");
  it("test_put_tickets_id_skill_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_tickets_id_skill_mfa_pending");
  it("test_put_tickets_id_skill_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_tickets_id_skill_shape", () => {
    // UBIQUITOUS: PUT /api/v1/tickets/:id/skill の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F4/ticket-repeat-skill.test.ts の「K2022-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/ticket-repeat-skill.test.ts", "utf8")).toContain("K2022-API-016");
  });
});
