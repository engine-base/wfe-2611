// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/llm-routes
// 読む口の答えは、保存した行・台帳の行・運営の許可・今月の使用量・プランの上限・キーの行で変わる。生成の試験の種では作れない（K-2024）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/llm-routes", () => {
  it("test_get_llm_routes_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/llm-routes が「動かす道と、PC が閉じているときの道を選んで保存する。会社の API キーを預ける・失効させる。上限に届いた・キーが無効の知らせを片づける」として呼ばれたとき THEN Kaname は「キーは金庫に置き、表には参照だけを持つ。預ける時に 1 回だけ提供者に確かめる。選んだ道・預けた・失効させた・片づけた事を証跡に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-001");
  });
  it("test_get_llm_routes_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-007");
  });
  it("test_get_llm_routes_rejected_403", () => {
    // UNWANTED: IF 管理者でない人が呼んだなら、Kaname は 403 を返し、道もキーも証跡も変えない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-007");
  });
  // 当てはまらない（体も問い合わせの字も受けない口。形で断る 422 が起きない）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_llm_routes_rejected_422");
  it("test_get_llm_routes_session_unresolved", () => {
    // UNWANTED: IF 道やキーを読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-012");
  });
  it("test_get_llm_routes_rate_limited", () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-013");
  });
  // 当てはまらない（外を呼ばない（提供者を呼ぶのは預ける口だけ・その断りは K2024-KEY-004））：UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
  it.todo("test_get_llm_routes_upstream_failed");
  it("test_get_llm_routes_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_llm_routes_mfa_pending");
  it("test_get_llm_routes_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_llm_routes_shape", () => {
    // UBIQUITOUS: GET /api/v1/llm-routes の副作用は関門 C1・C2・C8 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-001");
  });
});
