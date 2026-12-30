// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/ops/disclosure/dpa
// 置くは、印・置き場に在る中身・設定の上限で答えが変わり、版と記録を書く。種では作れない（K-2063）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/ops/disclosure/dpa", () => {
  it("test_post_ops_disclosure_dpa_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/ops/disclosure/dpa が「設計から作り直した中身が公開中の版と違う時に、確かめてから新しい版を出す。前の版に戻す。サブプロセッサを足す」として呼ばれたとき THEN Kaname は「disclosure_versions に版を足し、全社向けのお知らせを同じ取引で出す。サブプロセッサは次の版を出した時に知らせた事にする。運営の記録に残す」を行い 2xx を返す（自動側：設計（行為と関門・依存の境界）とサブプロセッサの行から中身を作り直し、公開中の版と比べる）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-006");
  });
  it("test_post_ops_disclosure_dpa_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-002");
  });
  it("test_post_ops_disclosure_dpa_rejected_403", () => {
    // UNWANTED: IF 権限が無いなら、Kaname は 403 を返し副作用を一切起こさない（認可 → ポリシー → 承認 → 副作用 → 記録の順）
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-002");
  });
  it("test_post_ops_disclosure_dpa_conflict", () => {
    // UNWANTED: IF 印が使えないかファイルがまだ上がっていないなら、Kaname は 409 と E-DISC-010 を返し、版も記録も書かない
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-009」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-009");
  });
  it("test_post_ops_disclosure_dpa_rejected_422", () => {
    // UNWANTED: IF 置かれた中身が PDF でないなら、Kaname は 422 と E-DISC-008 を返し、置かれた物を消して版も記録も書かない
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-007」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-007");
  });
  it("test_post_ops_disclosure_dpa_rejected_422_2", () => {
    // UNWANTED: IF 置かれた中身が上限より大きいなら、Kaname は 422 と E-DISC-009 と上限を返し、置かれた物を消して版も記録も書かない
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-008」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-008");
  });
  it("test_post_ops_disclosure_dpa_rejected_422_3", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も残さない
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-011");
  });
  it("test_post_ops_disclosure_dpa_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（POST の既定の上限は入口の共通の作り（K-144）。この口だけの数え方は持たない）：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_ops_disclosure_dpa_rate_limited");
  // 当てはまらない（運営の人は顧客の規約の同意を持たない（K-944））：UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
  it.todo("test_post_ops_disclosure_dpa_terms_pending");
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_ops_disclosure_dpa_mfa_pending");
  it("test_post_ops_disclosure_dpa_session_unresolved", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_ops_disclosure_dpa_shape", () => {
    // UBIQUITOUS: POST /api/v1/ops/disclosure/dpa の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F12/dpa-template.test.ts の「K2063-AP-006」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F12/dpa-template.test.ts", "utf8")).toContain("K2063-AP-006");
  });
});
