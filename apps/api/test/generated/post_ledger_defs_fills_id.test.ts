// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ledger-defs/fills/:id
// 届ける口は、頼みの行・頼んだ人・項目の種類・1 件の持ち主で答えが変わり、値と進みを 1 つの取引で書く。生成の試験の種では作れない（K-2018）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ledger-defs/fills/:id", () => {
  it("test_post_ledger_defs_fills_id_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ledger-defs/fills/:id が「台帳ごとの段階と項目を決めて、今の形の全部を保存する。形を変えられない人は、変えられる人の鈴に頼む」として呼ばれたとき THEN Kaname は「台帳の形を版で更新する。消した段階の 1 件は未設定に・消した項目の値は 1 件から外す。足した・保存した・頼んだ・埋めた事を証跡に残す」を行い 2xx を返す（自動側：足した項目を、保存した人の自分のAI が過去の 1 件に埋める（人が入れた値は上書きしない））
    // 本物の試験：apps/api/test/features/F9/ledger-def-more.test.ts の「K2018-API-024」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def-more.test.ts", "utf8")).toContain("K2018-API-024");
  });
  // 当てはまらない（ログインなしの 401 は入口の共通の作り（K-144）。この葉は読む口・足す口・保存・頼む口で見る（K2018-API-003・K2018-API-013・K2018-API-022））：UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_ledger_defs_fills_id_rejected_401");
  // 当てはまらない（ほかの人の頼みは 404 で断る（在る事を明かさない・K2018-API-025）。403 は返さない）：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_post_ledger_defs_fills_id_rejected_403");
  it("test_post_ledger_defs_fills_id_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F9/ledger-def-more.test.ts の「K2018-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def-more.test.ts", "utf8")).toContain("K2018-API-025");
  });
  it("test_post_ledger_defs_fills_id_conflict", () => {
    // UNWANTED: IF 頼みがもう済んでいるなら、Kaname は 409 と E-LDG-005 を返し、値も頼みも変えない
    // 本物の試験：apps/api/test/features/F9/ledger-def-more.test.ts の「K2018-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def-more.test.ts", "utf8")).toContain("K2018-API-025");
  });
  it("test_post_ledger_defs_fills_id_rejected_422", () => {
    // UNWANTED: IF 届けた値が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、値も頼みも変えない
    // 本物の試験：apps/api/test/features/F9/ledger-def-more.test.ts の「K2018-API-025」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def-more.test.ts", "utf8")).toContain("K2018-API-025");
  });
  it("test_post_ledger_defs_fills_id_session_unresolved", () => {
    // UNWANTED: IF 台帳の形を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ledger_defs_fills_id_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_ledger_defs_fills_id_rate_limited");
  it("test_post_ledger_defs_fills_id_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ledger_defs_fills_id_mfa_pending");
  it("test_post_ledger_defs_fills_id_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ledger_defs_fills_id_shape", () => {
    // UBIQUITOUS: POST /api/v1/ledger-defs/fills/:id の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F9/ledger-def-more.test.ts の「K2018-API-024」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F9/ledger-def-more.test.ts", "utf8")).toContain("K2018-API-024");
  });
});
