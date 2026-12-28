// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/records/:id/stage
// 動かす口は、版・段階・配るものの行で答えが変わり、1 件・配るチケット・証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2019）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/records/:id/stage", () => {
  it("test_post_records_id_stage_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/records/:id/stage が「次の段階・日付・金額を決めて動かす。配るものから外す物を選ぶ。段階ごとの配るものを決める」として呼ばれたとき THEN Kaname は「段階と段階に入った時刻を替え、外さなかった配るものをチケットにして 1 件の子チケットに付ける。動かした・配った事を証跡に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-016");
  });
  it("test_post_records_id_stage_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-017");
  });
  // 当てはまらない（見えない件・担当でない件は 404 で断る（在る事を明かさない）。403 は返さない）：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_post_records_id_stage_rejected_403");
  it("test_post_records_id_stage_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-017");
  });
  it("test_post_records_id_stage_conflict", () => {
    // UNWANTED: IF 渡した版が今の版と違うなら、Kaname は 409 と E-REC-020 を返し、1 件も証跡も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-017");
  });
  it("test_post_records_id_stage_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-017");
  });
  it("test_post_records_id_stage_conflict_2", () => {
    // UNWANTED: IF 動かす先が今の段階なら、Kaname は 409 と E-REC-021 を返し、1 件も証跡も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-017");
  });
  it("test_post_records_id_stage_session_unresolved", () => {
    // UNWANTED: IF 台帳の 1 件を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-029」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-029");
  });
  it("test_post_records_id_stage_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い）。この葉は足す口と下書きを頼む口で見る（K2019-API-025・K2019-API-062））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_records_id_stage_rate_limited");
  it("test_post_records_id_stage_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_records_id_stage_mfa_pending");
  it("test_post_records_id_stage_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_records_id_stage_shape", () => {
    // UBIQUITOUS: POST /api/v1/records/:id/stage の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/ledger-records-move.test.ts の「K2019-API-016」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-move.test.ts", "utf8")).toContain("K2019-API-016");
  });
});
