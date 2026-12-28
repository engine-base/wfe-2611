// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json・ears-elsewhere.json）。手で直さない。POST /api/v1/goals
// 答えは、見える目標・役・版・配り方・合意・PC のつながりで変わる。生成の試験の種では作れない（K-2053）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("POST /api/v1/goals", () => {
  it("test_post_goals_ok", () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/goals が「会社から自分までの目標の木を、降ろした数と積み上がった数で見る。目標を作る。実績を入れる・取り消す。配られた目標を受ける・断る」として呼ばれたとき THEN Kaname は「見える目標だけを返す。積み上げた数・割合・まだ配っていない分はサーバーが数える。作った・直した・入れた・取り消した・答えた事を証跡に残す」を行い 2xx を返す（自動側：頼まれた時だけ、頼んだ人の PC の自分のAI が、このままだとどこに着地するかを書く）
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-002");
  });
  it("test_post_goals_rejected_401", () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-014」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-014");
  });
  it("test_post_goals_rejected_403", () => {
    // UNWANTED: IF その操作ができない人なら、Kaname は 403 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-003」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-003");
  });
  it("test_post_goals_conflict", () => {
    // UNWANTED: IF 上の目標が無い・直せない・終えた・自分の下の目標なら、Kaname は 409 と E-GOAL-002 を返し、つながない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-004");
  });
  it("test_post_goals_rejected_422", () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-004");
  });
  it("test_post_goals_conflict_2", () => {
    // UNWANTED: IF 持ち主か配る先が、この会社のグループ・メンバーでない・その目標から配れないなら、Kaname は 409 と E-GOAL-003 を返し、何も作らない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-004");
  });
  it("test_post_goals_conflict_3", () => {
    // UNWANTED: IF 足してつなぐ目標どうしの単位が違うなら、Kaname は 409 と E-GOAL-004 を返し、何も変えない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-004」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-004");
  });
  it("test_post_goals_session_unresolved", () => {
    // UNWANTED: IF 目標を読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-013」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-013");
  });
  it("test_post_goals_too_large", () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-042」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-042");
  });
  // 当てはまらない（1 分の上限は入口の共通の作り（K-144）。口ごとに見ない（K-2019 と同じ扱い））：UNWANTED: IF 60/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
  it.todo("test_post_goals_rate_limited");
  it("test_post_goals_terms_pending", () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    // 本物の試験：apps/api/test/features/F1/terms.test.ts の「K53-API-005」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/F1/terms.test.ts", "utf8")).toContain("K53-API-005");
  });
  // 当てはまらない（止めは全部の口で同じ 1 か所の入口（op.ts）。本物のログインで印を立てて止まることは apps/api/test/features/F1/mfa-gate.test.ts の K321-API-001〜011、口ごとの止めは作った口の生成の試験 mfa_pending が見る）：UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
  it.todo("test_post_goals_mfa_pending");
  it("test_post_goals_session_unresolved_2", () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    // 本物の試験：apps/api/test/features/contract/k144-contract.test.ts の「K144-API-032」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/contract/k144-contract.test.ts", "utf8")).toContain("K144-API-032");
  });
  it("test_post_goals_shape", () => {
    // UBIQUITOUS: POST /api/v1/goals の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    // 本物の試験：apps/api/test/features/V2/goals-write.test.ts の「K2053-API-002」（同じ CI の G3 で流れる）
    expect(readFileSync("apps/api/test/features/V2/goals-write.test.ts", "utf8")).toContain("K2053-API-002");
  });
});
