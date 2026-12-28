// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/llm-routes
// 保存は、台帳の行・運営の許可・今の値と同じかで答えが変わり、DB の関数が行と証跡を 1 つの取引で書く。生成の試験の種では作れない（K-2024）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/llm-routes", () => {
  it("test_put_llm_routes_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/llm-routes が「動かす道と、PC が閉じているときの道を選んで保存する。会社の API キーを預ける・失効させる。上限に届いた・キーが無効の知らせを片づける」として呼ばれたとき THEN Kaname は「キーは金庫に置き、表には参照だけを持つ。預ける時に 1 回だけ提供者に確かめる。選んだ道・預けた・失効させた・片づけた事を証跡に残す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-008");
  });
  it("test_put_llm_routes_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-007");
  });
  it("test_put_llm_routes_rejected_403", () => {
    // UNWANTED: IF 管理者でない人が呼んだなら、Kaname は 403 を返し、道もキーも証跡も変えない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-007");
  });
  it("test_put_llm_routes_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないか、台帳に無い道を選んだなら、Kaname は 422 を返し、行も証跡も変えない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-006");
  });
  it("test_put_llm_routes_conflict", () => {
    // UNWANTED: IF 運営の許可が無い道を選んだなら、Kaname は 409 と E-LLM-005 を返し、行も証跡も変えない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-005");
  });
  it("test_put_llm_routes_session_unresolved", () => {
    // UNWANTED: IF 道やキーを読み書きする DB が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-012」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-012");
  });
  it("test_put_llm_routes_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。この葉は読む口で見る（K2024-API-013））：UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_put_llm_routes_rate_limited");
  // 当てはまらない（外を呼ばない（提供者を呼ぶのは預ける口だけ・その断りは K2024-KEY-004））：UNWANTED: IF 外部が失敗したか完了信号が無いなら、Kaname は成功扱いにせず 502 と次の一手（人へのハンドオフ）を返す
  it.todo("test_put_llm_routes_upstream_failed");
  it("test_put_llm_routes_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_llm_routes_mfa_pending");
  it("test_put_llm_routes_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_llm_routes_shape", () => {
    // UBIQUITOUS: PUT /api/v1/llm-routes の副作用は関門 C1・C2・C8 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F10/llm-routes.test.ts の「K2024-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F10/llm-routes.test.ts", "utf8")).toContain("K2024-API-008");
  });
});
