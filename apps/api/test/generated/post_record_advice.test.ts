// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/record-advice
// 案を頼む口は、止まっている件・PC のつながり・未決の案で答えが変わり、仕事の行と PC の仕事を 1 つの取引で書く。生成の試験の種では作れない（K-2019）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/record-advice", () => {
  it("test_post_record_advice_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/record-advice が「止まっている件を札で絞り、自分のAI の案を「配る」か「私がやる」で片付ける」として呼ばれたとき THEN Kaname は「案を片付けるとチケットを 1 つ作り、1 件の子チケットに付ける。頼んだ・片付けた事を証跡に残す」を行い 2xx を返す（自動側：止まっている件から 1 件を選び、次に配る仕事の案を 1 つ作る）
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-041");
  });
  // 当てはまらない（ログインなしの 401 は入口の共通の作り（K-144）。この葉は 1 件を読む口と動かす口で見る（K2019-API-007・K2019-API-017））：UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_record_advice_rejected_401");
  it("test_post_record_advice_rejected_403", () => {
    // UNWANTED: IF 台帳は見えるがその操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-042");
  });
  it("test_post_record_advice_conflict", () => {
    // UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-REC-030 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-042");
  });
  // 当てはまらない（体の欄は ledger_id だけ。形で断る 422（uuid でない・知らない欄）は入口の共通の作り（K-144）。同じ前処理の下書きを頼む口で見る（K2019-API-032））：UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
  it.todo("test_post_record_advice_rejected_422");
  it("test_post_record_advice_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-042");
  });
  it("test_post_record_advice_conflict_2", () => {
    // UNWANTED: IF 同じ台帳の仕事が作っている途中なら、Kaname は 409 と E-REC-031 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-042");
  });
  it("test_post_record_advice_conflict_3", () => {
    // UNWANTED: IF 止まっている件が無いなら、Kaname は 409 と E-REC-033 を返し、仕事を積まない
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-042");
  });
  it("test_post_record_advice_session_unresolved", () => {
    // UNWANTED: IF 台帳の 1 件を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_record_advice_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2024・K-2027 と同じ扱い）。この葉は足す口と下書きを頼む口で見る（K2019-API-025・K2019-API-062））：UNWANTED: IF 10/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_record_advice_rate_limited");
  it("test_post_record_advice_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_record_advice_mfa_pending");
  it("test_post_record_advice_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_record_advice_shape", () => {
    // UBIQUITOUS: POST /api/v1/record-advice の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/ledger-records-ai.test.ts の「K2019-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/ledger-records-ai.test.ts", "utf8")).toContain("K2019-API-041");
  });
});
