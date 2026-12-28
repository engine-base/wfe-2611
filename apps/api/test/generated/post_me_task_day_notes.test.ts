// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json）。手で直さない。POST /api/v1/me/task-day/notes
// まだ作っていない口。501 で止まることは apps/api/src/contract/authz.test.ts が確かめる。作ったら本物の試験になる（D-128.148）
import { describe, it } from "vitest";

describe("POST /api/v1/me/task-day/notes", () => {
  // EVENT-DRIVEN: WHEN POST /api/v1/me/task-day/notes が「一覧の頭の申し送りを読む。無ければ頼む」として呼ばれたとき THEN Kaname は「案を頼んだ事・出来た事を証跡に残す。PC がつながっていなければ頼めない」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、その人の担当のチケットから申し送りを書く）
  it.todo("test_post_me_task_day_notes_ok");
  // EVENT-DRIVEN: WHEN POST /api/v1/me/task-day/notes が「溜まった会話をまとめさせ、覚えたこと・まとめたこと・上げる候補・捨てたことの行を直す・消す・戻す・送る」として呼ばれたとき THEN Kaname は「まとめの行を保存する（時間で勝手に動かさない）。頼んだ・行を変えた事を証跡に残す」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、記憶に残さない会話を除いた自分の会話を読んで行に分ける）
  it.todo("test_post_me_task_day_notes_ok_2");
  // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_me_task_day_notes_rejected_401");
  // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
  it.todo("test_post_me_task_day_notes_rejected_403");
  // UNWANTED: IF 今日でない日の案を頼んだなら、Kaname は 409 と E-TASK-011 を返し、仕事を積まない
  it.todo("test_post_me_task_day_notes_conflict");
  // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
  it.todo("test_post_me_task_day_notes_rejected_422");
  // UNWANTED: IF 頼んだ人の PC がつながっていないなら、Kaname は 409 と E-TASK-012 を返し、仕事を積まない
  it.todo("test_post_me_task_day_notes_conflict_2");
  // UNWANTED: IF 同じ案を作っている途中なら、Kaname は 409 と E-TASK-013 を返し、仕事を積まない
  it.todo("test_post_me_task_day_notes_conflict_3");
  // UNWANTED: IF 確定していない日の夕方の案を頼んだなら、Kaname は 409 と E-TASK-014 を返し、仕事を積まない
  it.todo("test_post_me_task_day_notes_conflict_4");
  // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
  it.todo("test_post_me_task_day_notes_session_unresolved");
  // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
  it.todo("test_post_me_task_day_notes_too_large");
  // UNWANTED: IF 6/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_me_task_day_notes_rate_limited");
  // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_me_task_day_notes_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_task_day_notes_mfa_pending");
  // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
  it.todo("test_post_me_task_day_notes_session_unresolved_2");
  // UBIQUITOUS: POST /api/v1/me/task-day/notes の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
  it.todo("test_post_me_task_day_notes_shape");
});
