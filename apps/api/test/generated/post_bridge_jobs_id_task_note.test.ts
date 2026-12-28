// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json）。手で直さない。POST /api/v1/bridge/jobs/:id/task-note
// まだ作っていない口。501 で止まることは apps/api/src/contract/authz.test.ts が確かめる。作ったら本物の試験になる（D-128.148）
import { describe, it } from "vitest";

describe("POST /api/v1/bridge/jobs/:id/task-note", () => {
  // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/task-note が「一覧の頭の申し送りを読む。無ければ頼む」として呼ばれたとき THEN Kaname は「案を頼んだ事・出来た事を証跡に残す。PC がつながっていなければ頼めない」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、その人の担当のチケットから申し送りを書く）
  it.todo("test_post_bridge_jobs_id_task_note_ok");
  // EVENT-DRIVEN: WHEN POST /api/v1/bridge/jobs/:id/task-note が「溜まった会話をまとめさせ、覚えたこと・まとめたこと・上げる候補・捨てたことの行を直す・消す・戻す・送る」として呼ばれたとき THEN Kaname は「まとめの行を保存する（時間で勝手に動かさない）。頼んだ・行を変えた事を証跡に残す」を行い 2xx を返す（自動側：頼んだ人の PC の自分のAI が、記憶に残さない会話を除いた自分の会話を読んで行に分ける）
  it.todo("test_post_bridge_jobs_id_task_note_ok_2");
  // UNWANTED: IF PC の印が無いか失効しているなら、Kaname は 401 を返し、何も書かない
  it.todo("test_post_bridge_jobs_id_task_note_rejected_401");
  // UNWANTED: IF PC の印でない人が結果を返そうとしたなら、Kaname は 403 を返し、何も書かない
  it.todo("test_post_bridge_jobs_id_task_note_rejected_403");
  // UNWANTED: IF この PC が受け取った動いている案の仕事でないなら、Kaname は 404 と E-TASK-020 を返し、何も書かない
  it.todo("test_post_bridge_jobs_id_task_note_not_found");
  // UNWANTED: IF 同じ冪等キーで二度来たら、Kaname は最初の結果を返し副作用を繰り返さない
  it.todo("test_post_bridge_jobs_id_task_note_rejected_422");
  // UNWANTED: IF 返した案が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、仕事も案も変えない
  it.todo("test_post_bridge_jobs_id_task_note_rejected_422_2");
  // UNWANTED: IF 今日の分を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
  it.todo("test_post_bridge_jobs_id_task_note_session_unresolved");
  // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
  it.todo("test_post_bridge_jobs_id_task_note_too_large");
  // UNWANTED: IF 60/min/device を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_bridge_jobs_id_task_note_rate_limited");
  // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
  it.todo("test_post_bridge_jobs_id_task_note_session_unresolved_2");
  // UBIQUITOUS: POST /api/v1/bridge/jobs/:id/task-note の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
  it.todo("test_post_bridge_jobs_id_task_note_shape");
});
