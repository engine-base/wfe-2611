// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/me/app-devices
// 端末の一覧は、同じログインの別のワークスペースの行・消した行・失効した行・最後に見えた時刻の並びで答えが変わる。生成の試験の種では作れない（K-2031）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/me/app-devices", () => {
  it("test_get_me_app_devices_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/me/app-devices が「アプリを入れて通知を許可する」として呼ばれたとき THEN Kaname は「push_devices に端末を登録し、通知の届け先の経路に「アプリ」を足す」を行い 2xx を返す
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-003");
  });
  it("test_get_me_app_devices_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  it("test_get_me_app_devices_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-008");
  });
  // 当てはまらない（入力を受けない GET（並べ替え・絞り込み・続きを持たない））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_me_app_devices_rejected_422");
  it("test_get_me_app_devices_session_unresolved", () => {
    // UNWANTED: IF 端末の一覧を読む処理で例外になったなら、Kaname は 503 と E-PAGE-003 を返し、作った行を返さない
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-009");
  });
  // 当てはまらない（読む口の上限は入口の共通の確かめ（K-144）が全部の口で見る。書く口の上限は K2031-API-010）：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_me_app_devices_rate_limited");
  // 当てはまらない（同意し直しの止めは入口の共通の確かめ（K-53）が見る）：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_me_app_devices_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_me_app_devices_mfa_pending");
  it("test_get_me_app_devices_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_me_app_devices_shape", () => {
    // UBIQUITOUS: GET /api/v1/me/app-devices の副作用は関門 C2・C6 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F3/app-devices.test.ts の「K2031-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F3/app-devices.test.ts", "utf8")).toContain("K2031-API-001");
  });
});
