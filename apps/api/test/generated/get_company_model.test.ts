// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/company-model
// 会社モデルは、管理者かどうかと、会社の定義の表（目標・台帳の形・層・人・決まり・記憶）と版の記録の中身で答えが変わる。生成の試験の偽のセッションでは作れない（K-2020）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/company-model", () => {
  it("test_get_company_model_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/company-model が「定義の今（目標・台帳の形・くり返すチケット・スキル・組織・決まり・記憶）と版の履歴・テンプレを見る。いまの定義をテンプレとして保存する」として呼ばれたとき THEN Kaname は「管理者だけに会社の全部を数えて返す。定義の表に書いた時に変更の記録を 1 行残す。保存した事を証跡に残す」を行い 2xx を返す（自動側：版の記録から、直近で変わったところを決まった形の文で示す（AI に文を作らせない））
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-001");
  });
  it("test_get_company_model_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-009");
  });
  it("test_get_company_model_rejected_403", () => {
    // UNWANTED: IF 管理者でない人なら、Kaname は 403 を返し、会社の名前も数も返さない
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-009");
  });
  // 当てはまらない（体を受けない（道にも体にも入力が無い））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_company_model_rejected_422");
  it("test_get_company_model_session_unresolved", () => {
    // UNWANTED: IF 会社モデルを読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った数を返さない
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-011");
  });
  it("test_get_company_model_rate_limited", () => {
    // UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-012");
  });
  it("test_get_company_model_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_company_model_mfa_pending");
  it("test_get_company_model_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_company_model_shape", () => {
    // UBIQUITOUS: GET /api/v1/company-model の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/company-model.test.ts の「K2020-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/company-model.test.ts", "utf8")).toContain("K2020-API-002");
  });
});
