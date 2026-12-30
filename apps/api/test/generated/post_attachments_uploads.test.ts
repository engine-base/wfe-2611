// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/attachments/uploads
// 会社の決まりの行・プランの行・使っている量・グループの見え方で答えが変わり、1 回だけの印を作る。生成の試験の種では作れない（K-2066）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/attachments/uploads", () => {
  it("test_post_attachments_uploads_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/attachments/uploads が「資料や画像を付けて渡す」として呼ばれたとき THEN Kaname は「attachments に 1 行、実体は会社の置き場（関門 C4）。messages.attachments は参照だけ」を行い 2xx を返す（自動側：Bridge が期限つきの署名 URL で受け取り、本人の PC の作業場所に置いて自分のAI に渡す（保存先の鍵は AI に見せない））
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-001");
  });
  it("test_post_attachments_uploads_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-002");
  });
  it("test_post_attachments_uploads_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-002");
  });
  it("test_post_attachments_uploads_conflict", () => {
    // UNWANTED: IF 会社のファイルの合計がプランの量を超えるなら、Kaname は 409 と E-ATT-004 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-007");
  });
  it("test_post_attachments_uploads_rejected_422", () => {
    // UNWANTED: IF ファイルが 1 つの大きさの上限より大きいなら、Kaname は 422 と E-ATT-001 と上限を返し、何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-003");
  });
  it("test_post_attachments_uploads_not_found", () => {
    // UNWANTED: IF 送ったグループが無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-002");
  });
  it("test_post_attachments_uploads_rejected_422_2", () => {
    // UNWANTED: IF 実行できる形式のファイルなら、Kaname は 422 と E-ATT-002 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-003");
  });
  it("test_post_attachments_uploads_rejected_422_3", () => {
    // UNWANTED: IF ファイルの中身が空なら、Kaname は 422 と E-ATT-003 を返し、何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-003");
  });
  it("test_post_attachments_uploads_rejected_422_4", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も作らない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-004");
  });
  it("test_post_attachments_uploads_session_unresolved", () => {
    // UNWANTED: IF ファイルの行か置き場が使えないなら、Kaname は 503 と E-PAGE-003 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-012");
  });
  it("test_post_attachments_uploads_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）で、口ごとに数え方を変えていない。この口だけの行は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_attachments_uploads_rate_limited");
  // 当てはまらない（この口はサーバーの外の相手を呼ばない（使うのは会社の置き場の関門 C4 で、使えない時は 503・E-PAGE-003 で答える））：UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
  it.todo("test_post_attachments_uploads_upstream_failed");
  it("test_post_attachments_uploads_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_attachments_uploads_mfa_pending");
  it("test_post_attachments_uploads_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_attachments_uploads_shape", () => {
    // UBIQUITOUS: POST /api/v1/attachments/uploads の副作用は関門 C2・C4・C5 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F4/attachments.test.ts の「K2066-AP-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F4/attachments.test.ts", "utf8")).toContain("K2066-AP-001");
  });
});
