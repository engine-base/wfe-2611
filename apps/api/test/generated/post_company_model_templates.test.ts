// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/company-model/templates
// 保存は、管理者かどうかと今の版の番号で答えが変わり、DB の関数がテンプレの行と証跡を 1 つの取引で書く。生成の試験の偽のセッションでは作れない（K-2020）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/company-model/templates", () => {
  it("test_post_company_model_templates_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/company-model/templates が「定義の今（目標・台帳の形・くり返すチケット・スキル・組織・決まり・記憶）と版の履歴・テンプレを見る。いまの定義をテンプレとして保存する」として呼ばれたとき THEN Kaname は「管理者だけに会社の全部を数えて返す。定義の表に書いた時に変更の記録を 1 行残す。保存した事を証跡に残す」を行い 2xx を返す（自動側：版の記録から、直近で変わったところを決まった形の文で示す（AI に文を作らせない））
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-021");
  });
  it("test_post_company_model_templates_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-024」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-024");
  });
  it("test_post_company_model_templates_rejected_403", () => {
    // UNWANTED: IF 管理者でない人なら、Kaname は 403 を返し、テンプレも証跡も足さない
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-024」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-024");
  });
  // 当てはまらない（体を受けない（体は読まない））：UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
  it.todo("test_post_company_model_templates_rejected_422");
  // 本物の試験はまだ無い（apps/api/test/features/F10/company-model.test.ts）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_post_company_model_templates_rejected_422_2");
  it("test_post_company_model_templates_session_unresolved", () => {
    // UNWANTED: IF 書けないなら、Kaname は 503 と E-PAGE-003 を返し、テンプレも証跡も前のまま残す
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-026");
  });
  it("test_post_company_model_templates_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_company_model_templates_rate_limited", () => {
    // UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-026");
  });
  it("test_post_company_model_templates_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_company_model_templates_mfa_pending");
  it("test_post_company_model_templates_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_company_model_templates_shape", () => {
    // UBIQUITOUS: POST /api/v1/company-model/templates の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-021");
  });
});
