// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/me/app-devices/:id/ask
// たずねる口は、端末の許可の状態・持ち主・消した／失効した行・前にたずねた時刻で答えが変わる。生成の試験の種では作れない（K-2031）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/me/app-devices/:id/ask", () => {
  it("test_post_me_app_devices_id_ask_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/app-devices/:id/ask が「アプリを入れて通知を許可する」として呼ばれたとき THEN Kaname は「push_devices に端末を登録し、通知の届け先の経路に「アプリ」を足す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-005");
  });
  it("test_post_me_app_devices_id_ask_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  it("test_post_me_app_devices_id_ask_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  it("test_post_me_app_devices_id_ask_not_found", () => {
    // UNWANTED: IF 自分の端末でないか無い端末にたずねたなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-006");
  });
  it("test_post_me_app_devices_id_ask_conflict", () => {
    // UNWANTED: IF 許可待ちでない端末にたずねたなら、Kaname は 409 を返し、たずねた時刻を書かない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-006");
  });
  it("test_post_me_app_devices_id_ask_rejected_422", () => {
    // UNWANTED: IF 道の :id が uuid でないなら、Kaname は 422 を返し、何も変えない
    // 本物の試験：apps/api/test/features/contract/k144.d/K-2031.ts の「K144-API-20312」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144.d/K-2031.ts", "utf8")).toContain("K144-API-20312");
  });
  it("test_post_me_app_devices_id_ask_session_unresolved", () => {
    // UNWANTED: IF たずねた時刻を書く処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、たずねた時刻を変えない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-009");
  });
  it("test_post_me_app_devices_id_ask_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_post_me_app_devices_id_ask_rate_limited", () => {
    // UNWANTED: IF 6/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-010");
  });
  // 当てはまらない（同意し直しの止めは入口の共通の確かめ（K-53）が見る）：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_me_app_devices_id_ask_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_me_app_devices_id_ask_mfa_pending");
  it("test_post_me_app_devices_id_ask_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_me_app_devices_id_ask_shape", () => {
    // UBIQUITOUS: POST /api/v1/me/app-devices/:id/ask の副作用は関門 C2・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-005");
  });
});
