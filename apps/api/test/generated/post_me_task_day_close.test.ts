// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/me/task-day/close
// 締めは、計画の状態・残りのチケットで答えが変わり、DB の関数が締めの時刻・振り分け・証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2017）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/me/task-day/close", () => {
  it("test_post_me_task_day_close_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/task-day/close が「残ったチケットの行き先を選んで締める。引き継いでもらう物は行の「引き継いでもらう」から渡す」として呼ばれたとき THEN Kaname は「締めた時刻と振り分け（明日へ・今日から外す。外してもチケットは消えない）を計画に残す。明日へ送った物は次の日の候補の先頭に出る。締めた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、自分のAI が振り分けの案を出す（人が押すまで何も変えない））
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-009");
  });
  it("test_post_me_task_day_close_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-012");
  });
  it("test_post_me_task_day_close_rejected_403", () => {
    // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-012");
  });
  it("test_post_me_task_day_close_conflict", () => {
    // UNWANTED: IF 選べないチケットが在るなら、Kaname は 409 と E-TASK-002 を返し、計画も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-010");
  });
  it("test_post_me_task_day_close_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-011");
  });
  it("test_post_me_task_day_close_conflict_2", () => {
    // UNWANTED: IF その日をもう締めてあるなら、Kaname は 409 と E-TASK-003 を返し、計画も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-010");
  });
  it("test_post_me_task_day_close_conflict_3", () => {
    // UNWANTED: IF その日をまだ締められないなら、Kaname は 409 と E-TASK-004 を返し、計画も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-010");
  });
  it("test_post_me_task_day_close_session_unresolved", () => {
    // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-013");
  });
  it("test_post_me_task_day_close_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い）。この葉は確定の口と案を頼む口で見る（K2017-API-014・K2017-API-039））：UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_me_task_day_close_rate_limited");
  it("test_post_me_task_day_close_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_task_day_close_mfa_pending");
  it("test_post_me_task_day_close_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_task_day_close_shape", () => {
    // UBIQUITOUS: POST /api/v1/me/task-day/close の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F7/task-day.test.ts の「K2017-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-day.test.ts", "utf8")).toContain("K2017-API-009");
  });
});
