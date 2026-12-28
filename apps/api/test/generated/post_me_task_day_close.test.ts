// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json）。手で直さない。POST /api/v1/me/task-day/close
// まだ作っていない口。501 で止まることは apps/api/src/contract/authz.test.ts が確かめる。作ったら本物の試験になる（D-128.148）
import { describe, it } from "vitest";

describe("POST /api/v1/me/task-day/close", () => {
  // EVENT-DRIVEN: WHEN POST /api/v1/me/task-day/close が「残ったチケットの行き先を選んで締める。引き継いでもらう物は引き継ぎの小窓から出す」として呼ばれたとき THEN Kaname は「締めた時刻と振り分け（明日へ・消す）を計画に残す。明日へ送った物は次の日の候補の先頭に出る。締めた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、自分のAI が振り分けの案を出す（人が押すまで何も変えない））
  it.todo("test_post_me_task_day_close_ok");
  // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
  it.todo("test_post_me_task_day_close_rejected_401");
  // UNWANTED: IF 閲覧のみの人か会社の人でないなら、Kaname は 403 を返し、何も変えない
  it.todo("test_post_me_task_day_close_rejected_403");
  // UNWANTED: IF 選べないチケットが在るなら、Kaname は 409 と E-TASK-002 を返し、計画も証跡も変えない
  it.todo("test_post_me_task_day_close_conflict");
  // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
  it.todo("test_post_me_task_day_close_rejected_422");
  // UNWANTED: IF その日をもう締めてあるなら、Kaname は 409 と E-TASK-003 を返し、計画も証跡も変えない
  it.todo("test_post_me_task_day_close_conflict_2");
  // UNWANTED: IF その日をまだ締められないなら、Kaname は 409 と E-TASK-004 を返し、計画も証跡も変えない
  it.todo("test_post_me_task_day_close_conflict_3");
  // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
  it.todo("test_post_me_task_day_close_session_unresolved");
  // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
  it.todo("test_post_me_task_day_close_too_large");
  // UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_me_task_day_close_rate_limited");
  // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_me_task_day_close_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_task_day_close_mfa_pending");
  // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
  it.todo("test_post_me_task_day_close_session_unresolved_2");
  // UBIQUITOUS: POST /api/v1/me/task-day/close の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
  it.todo("test_post_me_task_day_close_shape");
});
