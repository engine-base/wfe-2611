// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/bridge/jobs/:id/task-note
// 案を返す口は、その PC が取った動いている仕事か・案の種類・押し直されたかで答えが変わる。生成の試験の偽のセッションでは PC の印と仕事を作れない（K-2017）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/bridge/jobs/:id/task-note", () => {
  it("test_post_bridge_jobs_id_task_note_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/task-note が「「今日やること」の頭の申し送りを読む。無ければ頼む」として呼ばれたとき THEN Kaname は「案を頼んだ事・出来た事を証跡に残す。PC がつながっていなければ頼めない」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、その人の担当のチケットから申し送りを書く）
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-040」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-040");
  });
  it("test_post_bridge_jobs_id_task_note_ok_2", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/task-note が「溜まった会話をまとめさせ、覚えたこと・まとめたこと・上げる候補・捨てたことの行を直す・消す・戻す・送る」として呼ばれたとき THEN Kaname は「まとめの行を保存する（時間で勝手に動かさない）。頼んだ・行を変えた事を証跡に残す」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、記憶に残さない会話を除いた自分の会話を読んで行に分ける）
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-041");
  });
  it("test_post_bridge_jobs_id_task_note_rejected_401", () => {
    // UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-042");
  });
  it("test_post_bridge_jobs_id_task_note_rejected_403", () => {
    // UNWANTED: IF PC の印でない人が結果を返そうとしたなら、Kaname は 403 を返し、何も書かない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-042");
  });
  it("test_post_bridge_jobs_id_task_note_not_found", () => {
    // UNWANTED: IF この PC が受け取った動いている案の仕事でないなら、Kaname は 404 と E-TASK-020 を返し、何も書かない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-042");
  });
  it("test_post_bridge_jobs_id_task_note_rejected_422", () => {
    // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-041");
  });
  it("test_post_bridge_jobs_id_task_note_rejected_422_2", () => {
    // UNWANTED: IF 返した案が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も案も変えない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-041」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-041");
  });
  it("test_post_bridge_jobs_id_task_note_session_unresolved", () => {
    // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-043」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-043");
  });
  it("test_post_bridge_jobs_id_task_note_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い）。この葉は確定の口と案を頼む口で見る（K2017-API-014・K2017-API-039））：UNWANTED: IF 60/min/device を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_bridge_jobs_id_task_note_rate_limited");
  it("test_post_bridge_jobs_id_task_note_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_bridge_jobs_id_task_note_shape", () => {
    // UBIQUITOUS: POST /api/v1/bridge/jobs/:id/task-note の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F7/task-note-report.test.ts の「K2017-API-040」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-note-report.test.ts", "utf8")).toContain("K2017-API-040");
  });
});
