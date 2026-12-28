// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ops/invoices/card-charges
// 待っている請求書とカードの登録、決済の会社の答えで数が変わる。生成の試験の種では作れない（K-2043）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ops/invoices/card-charges", () => {
  it("test_post_ops_invoices_card_charges_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ops/invoices/card-charges が「月ごとに全社の請求書をまとめて出し、入金を 1 件ずつ記録する。期限を過ぎたものは前の月の分も上に出す」として呼ばれたとき THEN Kaname は「記録すると顧客の請求書の画面も払われたになる」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-001");
  });
  it("test_post_ops_invoices_card_charges_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-003");
  });
  it("test_post_ops_invoices_card_charges_rejected_403", () => {
    // UNWANTED: IF 本人確認の取り直しが無いなら、Kaname は 403 と STEP_UP_REQUIRED を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-003");
  });
  it("test_post_ops_invoices_card_charges_conflict", () => {
    // UNWANTED: IF カード払いの設定が無い環境なら、Kaname は 409 と E-PAY-007 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-API-001");
  });
  // 当てはまらない（欄を持たない空の形の口。知らない欄の 422 は入口の共通の確かめ（契約の strict・K-144）で、口ごとに見ない）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_post_ops_invoices_card_charges_rejected_422");
  it("test_post_ops_invoices_card_charges_not_found", () => {
    // UNWANTED: IF 引き落としの設定の行が無いなら、Kaname は 404 を返し、引き落としを始めない
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-005");
  });
  it("test_post_ops_invoices_card_charges_session_unresolved", () => {
    // UNWANTED: IF 支払い方法を読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返す
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-007");
  });
  it("test_post_ops_invoices_card_charges_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 20/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_ops_invoices_card_charges_rate_limited");
  it("test_post_ops_invoices_card_charges_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ops_invoices_card_charges_mfa_pending");
  it("test_post_ops_invoices_card_charges_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ops_invoices_card_charges_shape", () => {
    // UBIQUITOUS: POST /api/v1/ops/invoices/card-charges の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/billing-card.test.ts の「K2043-OPS-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/billing-card.test.ts", "utf8")).toContain("K2043-OPS-001");
  });
});
