// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/ops/catalog/:id/state
// 配るものの行・版・タグ・配りで答えが変わる。生成の試験の種では作れない（K-2032）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/ops/catalog/:id/state", () => {
  it("test_put_ops_catalog_id_state_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/ops/catalog/:id/state が「スキル・フック・テンプレの 3 つのタブで、1 件を開いて中身を直す（次の版の下書きになる）。配るプランを選び、確かめてから版を出す。止める。スキルに付けるタグを管理する」として呼ばれたとき THEN Kaname は「版を出すと、配るプランの会社に配りを足し、外れた会社の配りを消した印にする。フックは、かけた時からスキルを止める・承認を挟む。作った・直した・版を出した・止めた事を運営の記録に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-007");
  });
  it("test_put_ops_catalog_id_state_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-001");
  });
  it("test_put_ops_catalog_id_state_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-010");
  });
  it("test_put_ops_catalog_id_state_not_found", () => {
    // UNWANTED: IF 指した配るものが無いなら、Kaname は 404 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-010");
  });
  it("test_put_ops_catalog_id_state_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-010");
  });
  it("test_put_ops_catalog_id_state_conflict", () => {
    // UNWANTED: IF 送られた rev が今の rev と違うなら、Kaname は 409 と E-CAT-002 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-004");
  });
  it("test_put_ops_catalog_id_state_conflict_2", () => {
    // UNWANTED: IF スキルが使っているテンプレを止めようとしたなら、Kaname は 409 と E-CAT-003 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-006");
  });
  it("test_put_ops_catalog_id_state_conflict_3", () => {
    // UNWANTED: IF 下書きを入り切りしようとしたなら、Kaname は 409 と E-CAT-005 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-007");
  });
  it("test_put_ops_catalog_id_state_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_put_ops_catalog_id_state_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_put_ops_catalog_id_state_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_ops_catalog_id_state_mfa_pending");
  it("test_put_ops_catalog_id_state_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_ops_catalog_id_state_shape", () => {
    // UBIQUITOUS: PUT /api/v1/ops/catalog/:id/state の副作用は関門 C2・C4 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/ops-catalog.test.ts の「K2032-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/ops-catalog.test.ts", "utf8")).toContain("K2032-API-007");
  });
});
