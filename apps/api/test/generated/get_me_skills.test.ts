// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。GET /api/v1/me/skills
// 読む口の答えは、配り・版・預けたログイン情報・役で変わる。生成の試験の種では作れない（K-2021）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("GET /api/v1/me/skills", () => {
  it("test_get_me_skills_ok", () => {
    // EVENT-DRIVEN: WHEN GET /api/v1/me/skills が「スキルを選んで中身を見る。スイッチで自分のAI で使うかを切り替える。管理者はスキルごとに全員に使わせないを切り替える」として呼ばれたとき THEN Kaname は「1 人ずつの「使う」・会社の「使わせない」・使った記録を保存し、切り替えた・使った事を証跡に残す」を行い 2xx を返す（自動側：自分のAI がスキルをチケットに使う時に、使った事を残す（使うにしていないスキルは残せない））
    // 本物の試験：apps/api/test/features/F5/member-skills.test.ts の「K2021-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills.test.ts", "utf8")).toContain("K2021-API-001");
  });
  it("test_get_me_skills_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/F5/member-skills.test.ts の「K2021-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills.test.ts", "utf8")).toContain("K2021-API-011");
  });
  it("test_get_me_skills_rejected_403", () => {
    // UNWANTED: IF 自分のAI を持たない人（全員の切り替えは管理者でない人）なら、Kaname は 403 を返し、値も証跡も変えない
    // 本物の試験：apps/api/test/features/F5/member-skills.test.ts の「K2021-API-011」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills.test.ts", "utf8")).toContain("K2021-API-011");
  });
  // 当てはまらない（体を受けない読む口。問い合わせの形の確かめは入口の共通の作り（K-144））：UNWANTED: IF 入力が受け付けられないなら、Kaname は 422 と項目ごとの理由を返す（表記ゆらぎはサーバーで正規化してから判定）
  it.todo("test_get_me_skills_rejected_422");
  it("test_get_me_skills_session_unresolved", () => {
    // UNWANTED: IF スキルを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2018・K-2024 と同じ扱い））：UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_get_me_skills_rate_limited");
  it("test_get_me_skills_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F5/member-skills.test.ts の「K2021-API-026」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills.test.ts", "utf8")).toContain("K2021-API-026");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_get_me_skills_mfa_pending");
  it("test_get_me_skills_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_get_me_skills_shape", () => {
    // UBIQUITOUS: GET /api/v1/me/skills の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/F5/member-skills.test.ts の「K2021-API-001」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F5/member-skills.test.ts", "utf8")).toContain("K2021-API-001");
  });
});
