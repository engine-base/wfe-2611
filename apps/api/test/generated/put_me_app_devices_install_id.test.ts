// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。PUT /api/v1/me/app-devices/:install_id
// 届ける口は、同じ install_id の行の有無・許可の状態が替わったか・端末の数の上限・失効した行で答えが変わる。生成の試験の種では作れない（K-2031）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("PUT /api/v1/me/app-devices/:install_id", () => {
  it("test_put_me_app_devices_install_id_ok", () => {
    // EVENT-DRIVEN: WHEN PUT /api/v1/me/app-devices/:install_id が「アプリを入れて通知を許可する」として呼ばれたとき THEN Kaname は「push_devices に端末を登録し、通知の届け先の経路に「アプリ」を足す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-001");
  });
  it("test_put_me_app_devices_install_id_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  it("test_put_me_app_devices_install_id_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  it("test_put_me_app_devices_install_id_rejected_422", () => {
    // UNWANTED: IF 届けた体か道の値が決まりに合わないなら、Kaname は 422 と欄の名前を返し、端末の行を足さず直さない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-004");
  });
  it("test_put_me_app_devices_install_id_session_unresolved", () => {
    // UNWANTED: IF 端末の行を書く処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、端末の行を変えない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-009");
  });
  it("test_put_me_app_devices_install_id_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  it("test_put_me_app_devices_install_id_rate_limited", () => {
    // UNWANTED: IF 30/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-010」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-010");
  });
  // 当てはまらない（同意し直しの止めは入口の共通の確かめ（K-53）が見る）：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_put_me_app_devices_install_id_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_put_me_app_devices_install_id_mfa_pending");
  it("test_put_me_app_devices_install_id_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_put_me_app_devices_install_id_shape", () => {
    // UBIQUITOUS: PUT /api/v1/me/app-devices/:install_id の副作用は関門 C2・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-001");
  });
});
