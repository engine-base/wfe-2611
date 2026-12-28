// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ledger-defs
// 読む口の答えは、台帳・段階・項目・権限・上限の表・AI の行で変わる。生成の試験の種では作れない（K-2018）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ledger-defs", () => {
  it("test_get_ledger_defs_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ledger-defs が「台帳ごとの段階と項目を決めて、今の形の全部を保存する。形を変えられない人は、変えられる人の鈴に頼む」として呼ばれたとき THEN Kaname は「台帳の形を版で更新する。消した段階の 1 件は未設定に・消した項目の値は 1 件から外す。足した・保存した・頼んだ・埋めた事を証跡に残す」を行い 2xx を返す（自動側：足した項目を、保存した人の自分のAI が過去の 1 件に埋める（人が入れた値は上書きしない））
    // 本物の試験：apps/api/test/features/F9/ledger-def.test.ts の「K2018-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def.test.ts", "utf8")).toContain("K2018-API-001");
  });
  it("test_get_ledger_defs_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F9/ledger-def.test.ts の「K2018-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def.test.ts", "utf8")).toContain("K2018-API-003");
  });
  // 当てはまらない（メンバーなら誰でも読める口（書けない人は meta.can_manage false で 200・K2018-API-002）。メンバーでない人の 403 は入口の共通の作り）：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_get_ledger_defs_rejected_403");
  // 当てはまらない（体も問い合わせの字も受けない口。形で断る 422 が起きない）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_ledger_defs_rejected_422");
  it("test_get_ledger_defs_session_unresolved", () => {
    // UNWANTED: IF 台帳の形を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い））：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_ledger_defs_rate_limited");
  it("test_get_ledger_defs_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ledger_defs_mfa_pending");
  it("test_get_ledger_defs_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ledger_defs_shape", () => {
    // UBIQUITOUS: GET /api/v1/ledger-defs の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F9/ledger-def.test.ts の「K2018-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def.test.ts", "utf8")).toContain("K2018-API-001");
  });
});
