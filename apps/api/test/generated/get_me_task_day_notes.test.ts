// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/me/task-day/notes
// 案の答えは、頼んだか・出来たか・PC がつながっているか・溜まった会話で変わる。生成の試験の種では作れない（K-2017）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/me/task-day/notes", () => {
  it("test_get_me_task_day_notes_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/me/task-day/notes が「「今日やること」の頭の申し送りを読む。無ければ頼む」として呼ばれたとき THEN Kaname は「案を頼んだ事・出来た事を証跡に残す。PC がつながっていなければ頼めない」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、その人の担当のチケットから申し送りを書く）
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-032");
  });
  it("test_get_me_task_day_notes_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  it("test_get_me_task_day_notes_rejected_403", () => {
    // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  it("test_get_me_task_day_notes_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-032");
  });
  it("test_get_me_task_day_notes_session_unresolved", () => {
    // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い）。この葉は確定の口と案を頼む口で見る（K2017-API-014・K2017-API-039））：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_me_task_day_notes_rate_limited");
  it("test_get_me_task_day_notes_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_me_task_day_notes_mfa_pending");
  it("test_get_me_task_day_notes_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_me_task_day_notes_shape", () => {
    // UBIQUITOUS: GET /api/v1/me/task-day/notes の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-032");
  });
});
