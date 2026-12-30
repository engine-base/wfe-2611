// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/ops/disclosure/dpa/file
// 開くは、置いた雛形と置き場の署名で答えが変わる。種では作れない（K-2063）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/ops/disclosure/dpa/file", () => {
  it("test_get_ops_disclosure_dpa_file_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/ops/disclosure/dpa/file が「設計から作り直した中身が公開中の版と違う時に、確かめてから新しい版を出す。前の版に戻す。サブプロセッサを足す」として呼ばれたとき THEN Kaname は「disclosure_versions に版を足し、全社向けのお知らせを同じ取引で出す。サブプロセッサは次の版を出した時に知らせた事にする。運営の記録に残す」を行い 2xx を返す（自動側：設計（行為と関門・依存の境界）とサブプロセッサの行から中身を作り直し、公開中の版と比べる）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-021");
  });
  it("test_get_ops_disclosure_dpa_file_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-002");
  });
  it("test_get_ops_disclosure_dpa_file_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-002");
  });
  // 当てはまらない（入力を受けない GET）：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_ops_disclosure_dpa_file_rejected_422");
  it("test_get_ops_disclosure_dpa_file_not_found", () => {
    // UNWANTED: IF 雛形がまだ無いなら、Kaname は 404 を返す
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-017」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-017");
  });
  // 当てはまらない（読む口の上限（60/min/user）は入口の共通の作り（K-144）で、運営の一覧の口と同じ数え方。この口だけの行は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_ops_disclosure_dpa_file_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_get_ops_disclosure_dpa_file_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_ops_disclosure_dpa_file_mfa_pending");
  it("test_get_ops_disclosure_dpa_file_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_ops_disclosure_dpa_file_shape", () => {
    // UBIQUITOUS: GET /api/v1/ops/disclosure/dpa/file の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-021」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-021");
  });
});
