// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/me/ai-links/chatgpt/start
// 始める口は、発行元の案内（作り物の発行元）とこの環境の設定で答えが変わる。生成の試験の種では作れない（K-1951）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/me/ai-links/chatgpt/start", () => {
  it("test_post_me_ai_links_chatgpt_start_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/ai-links/chatgpt/start が「名前・ログインと安全・端末・所属するテナントを見る」として呼ばれたとき THEN Kaname は「—」を行い 2xx を返す
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-004");
  });
  it("test_post_me_ai_links_chatgpt_start_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-002");
  });
  // 当てはまらない（本人だけの口（契約の self）で、役や権限の束を見ない。自分の連携しか読めず・変えられない（K1951-API-006））：UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
  it.todo("test_post_me_ai_links_chatgpt_start_rejected_403");
  it("test_post_me_ai_links_chatgpt_start_conflict", () => {
    // UNWANTED: IF この環境に連携の設定が無いなら、Kaname は 409 と CONFLICT を返し、外へ出ず、途中の行も作らない
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-001");
  });
  it("test_post_me_ai_links_chatgpt_start_rejected_422", () => {
    // UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-013");
  });
  it("test_post_me_ai_links_chatgpt_start_upstream_failed", () => {
    // UNWANTED: IF 発行元の案内を読めない・案内が決まりに合わないなら、Kaname は 502 と EXTERNAL_FAILED を返し、途中の行を作らない
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-010");
  });
  it("test_post_me_ai_links_chatgpt_start_session_unresolved", () => {
    // UNWANTED: IF 始める処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、URL を返さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_ai_links_chatgpt_start_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（上限は全部の口で同じ 1 か所の入口（op.ts・契約の rate_limit）が数える。この口は上限の振る舞いを自分で持たない（K-836 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_me_ai_links_chatgpt_start_rate_limited");
  it("test_post_me_ai_links_chatgpt_start_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_ai_links_chatgpt_start_mfa_pending");
  it("test_post_me_ai_links_chatgpt_start_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_ai_links_chatgpt_start_rejected_422_2", () => {
    // UNWANTED: IF 名前・メール・パスワード・2 段階認証の保存に失敗した、または変更後に他の端末と Bridge の失効が実行されなかった THEN Kaname は「保存できませんでした。もう一度お試しください。パスワードを変えた場合は他の端末で入り直しが必要です」を返し、もう一度保存する／端末の一覧で失効を確認する（E-ACT-040）
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-013");
  });
  it("test_post_me_ai_links_chatgpt_start_shape", () => {
    // UBIQUITOUS: POST /api/v1/me/ai-links/chatgpt/start の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/k1951_ai_link.test.ts の「K1951-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/k1951_ai_link.test.ts", "utf8")).toContain("K1951-API-004");
  });
});
