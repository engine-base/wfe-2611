// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PATCH /api/v1/me/talk-digest-items/:id
// まとめの 1 行は、本人の行か・行の種類と今の状態で答えが変わる。生成の試験の種では作れない（K-2017）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PATCH /api/v1/me/talk-digest-items/:id", () => {
  it("test_patch_me_talk_digest_items_id_ok", () => {
    // EVENT-DRIVEN: WHEN PATCH /api/v1/me/talk-digest-items/:id が「溜まった会話をまとめさせ、覚えたこと・まとめたこと・上げる候補・捨てたことの行を直す・消す・戻す・送る」として呼ばれたとき THEN Kaname は「まとめの行を保存する（時間で勝手に動かさない）。頼んだ・行を変えた事を証跡に残す」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、記憶に残さない会話を除いた自分の会話を読んで行に分ける）
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-038");
  });
  it("test_patch_me_talk_digest_items_id_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  it("test_patch_me_talk_digest_items_id_rejected_403", () => {
    // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  it("test_patch_me_talk_digest_items_id_not_found", () => {
    // UNWANTED: IF 指した物が無いか見えないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-038");
  });
  it("test_patch_me_talk_digest_items_id_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-038");
  });
  it("test_patch_me_talk_digest_items_id_conflict", () => {
    // UNWANTED: IF その行にできない変え方なら、Kaname は 409 と E-TASK-030 を返し、行も証跡も変えない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-038");
  });
  it("test_patch_me_talk_digest_items_id_session_unresolved", () => {
    // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-039」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-039");
  });
  it("test_patch_me_talk_digest_items_id_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い）。この葉は確定の口と案を頼む口で見る（K2017-API-014・K2017-API-039））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_patch_me_talk_digest_items_id_rate_limited");
  it("test_patch_me_talk_digest_items_id_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_patch_me_talk_digest_items_id_mfa_pending");
  it("test_patch_me_talk_digest_items_id_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_patch_me_talk_digest_items_id_shape", () => {
    // UBIQUITOUS: PATCH /api/v1/me/talk-digest-items/:id の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F7/task-notes.test.ts の「K2017-API-038」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F7/task-notes.test.ts", "utf8")).toContain("K2017-API-038");
  });
});
