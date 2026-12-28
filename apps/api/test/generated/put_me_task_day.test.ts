// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/me/task-day
// 確定は、選んだチケットが使えるか・日・締めた後かで答えが変わり、DB の関数が計画・選んだ行・証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2017）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/me/task-day", () => {
  it("test_put_me_task_day_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/me/task-day が「自分が担当のチケットの候補から今日の分を選び、使える時間を見て「今日を確定する」を押す。日中に直せる」として呼ばれたとき THEN Kaname は「その日の計画と選んだチケットの並びを保存する（チケットの行は変えない）。確定した事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、頼んだ人の PC の自分のAI が今日の候補を並べる（決めるのは人））
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-003");
  });
  it("test_put_me_task_day_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-012");
  });
  it("test_put_me_task_day_rejected_403", () => {
    // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-012");
  });
  it("test_put_me_task_day_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-005");
  });
  it("test_put_me_task_day_conflict", () => {
    // UNWANTED: IF 確定する日が今日より前なら、Kaname は 409 と E-TASK-001 を返し、計画を作らない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-007");
  });
  it("test_put_me_task_day_conflict_2", () => {
    // UNWANTED: IF 選べないチケットが在るなら、Kaname は 409 と E-TASK-002 を返し、計画も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-006");
  });
  it("test_put_me_task_day_conflict_3", () => {
    // UNWANTED: IF その日をもう締めてあるなら、Kaname は 409 と E-TASK-003 を返し、計画も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-010");
  });
  it("test_put_me_task_day_session_unresolved", () => {
    // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-013");
  });
  it("test_put_me_task_day_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_put_me_task_day_rate_limited", () => {
    // UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-014");
  });
  it("test_put_me_task_day_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_me_task_day_mfa_pending");
  it("test_put_me_task_day_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_me_task_day_shape", () => {
    // UBIQUITOUS: PUT /api/v1/me/task-day の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-003");
  });
});
