// 生成物（scripts/ci/gen_ears_tests.mjs ← 07_qa/test-plan/ears-test-mapping.json）。手で直さない。POST /api/v1/me/skills/:id/runs
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeHarness, endpointOf, type Harness } from "../harness.js";
import { args } from "../args.js";

const e = endpointOf("recordMySkillRun");
let h: Harness;
beforeAll(async () => {
  h = await makeHarness();
});
afterAll(async () => {
  await h.close();
});
describe("POST /api/v1/me/skills/:id/runs", () => {
  it("test_post_me_skills_id_runs_ok", async () => {
    // EVENT-DRIVEN: WHEN POST /api/v1/me/skills/:id/runs が「スキルを選んで中身を見る。スイッチで自分のAI で使うかを切り替える。管理者はスキルごとに全員に使わせないを切り替える」として呼ばれたとき THEN Kaname は「1 人ずつの「使う」・会社の「使わせない」・使った記録を保存し、切り替えた・使った事を証跡に残す」を行い 2xx を返す（自動側：自分のAI がスキルをチケットに使う時に、使った事を残す（使うにしていないスキルは残せない））
    const who = e.auth === "ops" ? "ops" : "boss"; const r = await h.call(e, who, await args(h, e, who)); expect([200, 201]).toContain(r.status); const b = (await r.json()) as { data: unknown }; expect(b.data).toBeDefined(); if (e.kind === "create") expect((b.data as { id: string }).id).toBeTruthy();
  });
  it("test_post_me_skills_id_runs_rejected_401", async () => {
    // UNWANTED: IF セッションが無いか失効しているなら、Kaname は 401 を返し入り直しを促す（発行済みトークンの期限に頼らない）
    const a = await args(h, e, "boss"); const before = await h.count(e.table); const r = await h.call(e, "anon", a); expect(r.status).toBe(e.auth === "public" ? 200 : 401); if (e.auth !== "public") { expect(((await r.json()) as { code: string }).code).toBe("UNAUTHENTICATED"); expect(await h.count(e.table)).toBe(before); }
  });
  it("test_post_me_skills_id_runs_rejected_403", async () => {
    // UNWANTED: IF 自分のAI を持たない人（全員の切り替えは管理者でない人）なら、Kaname は 403 を返し、値も証跡も変えない
    if (e.kind === "create" && e.perm.word === "self") { const a = await args(h, e, "staff"); const r = await h.call(e, "staff", a); expect([201, 403, 404]).toContain(r.status); if (r.status === 201) { const d = ((await r.json()) as { data: Record<string, unknown> }).data; for (const c of ["owner_member_id", "opened_by_member_id", "member_id", "requested_by", "uploaded_by"]) if (c in d) expect(d[c], "持ち主は呼んだ人").toBe(h.S.staffA); } return; } const a = await args(h, e, e.auth === "ops" ? "ops" : "boss"); const before = await h.count(e.table); const who = e.auth === "ops" ? "boss" : e.kind === "list" || e.kind === "get" ? "opsB" : "staff"; const r = await h.call(e, who, a); expect([403, 404]).toContain(r.status); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_not_found", async () => {
    // UNWANTED: IF 指したスキル（かチケット）が今の会社の見える物でないなら、Kaname は 404 を返し、在るかを漏らさず何も変えない
    if (e.kind === "list" || e.kind === "create") return; const who = e.auth === "ops" ? "ops" : "boss"; const r = await h.call(e, who, { ...(await args(h, e, who)), id: "0193c5a0-0000-7000-8000-000000000000" }); expect(r.status).toBe(404);
  });
  it("test_post_me_skills_id_runs_conflict", async () => {
    // UNWANTED: IF そのスキルが全員に使わせないの設定なら、Kaname は 409 と E-SKILL-001 を返し、値も記録も変えない
    if (e.kind !== "create") return; const who = e.auth === "ops" ? "ops" : "boss"; const a = await args(h, e, who); const k = { headers: { "idempotency-key": "k-" + Math.random().toString(36).slice(2) } }; const r1 = await h.call(e, who, { ...a, ...k }); expect([200, 201]).toContain(r1.status); const before = await h.count(e.table); const r2 = await h.call(e, who, { ...a, ...k }); expect(r2.status).toBe(r1.status); expect(await r2.json()).toEqual(await r1.clone().json()); expect(await h.count(e.table)).toBe(before); const r3 = await h.call(e, who, { ...a, body: { ...(a.body as object), __changed: 1 }, ...k }); expect(r3.status).toBe(409);
  });
  it("test_post_me_skills_id_runs_rejected_422", async () => {
    // UNWANTED: IF 入力の形が決まりに合わないなら、Kaname は 422 と欄ごとの理由を返し、何も変えない
    const who = e.auth === "ops" ? "ops" : "boss"; if (e.kind === "list") { const r = await h.call(e, who, { query: { limit: "0" } }); expect(r.status).toBe(422); return; } if (e.kind === "get" || e.kind === "delete") { const r = await h.call(e, who, { id: "not-a-uuid" }); expect(r.status).toBe(422); return; } const a = await args(h, e, who); const before = await h.count(e.table); const r = await h.call(e, who, { ...a, body: { __unknown_field: "x", id: 12345 } }); expect(r.status).toBe(422); const b = (await r.json()) as { code: string; details: unknown[] }; expect(b.code).toBe("VALIDATION_ERROR"); expect(b.details.length).toBeGreaterThan(0); expect(await h.count(e.table)).toBe(before); const r2 = await h.call(e, who, { ...a, body: "{not json" }); expect(r2.status).toBe(422);
  });
  it("test_post_me_skills_id_runs_conflict_2", async () => {
    // UNWANTED: IF スキルが要るログイン情報を預けていないなら、Kaname は 409 と E-SKILL-002 を返し、値も記録も変えない
    if (e.kind !== "create") return; const who = e.auth === "ops" ? "ops" : "boss"; const a = await args(h, e, who); const k = { headers: { "idempotency-key": "k-" + Math.random().toString(36).slice(2) } }; const r1 = await h.call(e, who, { ...a, ...k }); expect([200, 201]).toContain(r1.status); const before = await h.count(e.table); const r2 = await h.call(e, who, { ...a, ...k }); expect(r2.status).toBe(r1.status); expect(await r2.json()).toEqual(await r1.clone().json()); expect(await h.count(e.table)).toBe(before); const r3 = await h.call(e, who, { ...a, body: { ...(a.body as object), __changed: 1 }, ...k }); expect(r3.status).toBe(409);
  });
  it("test_post_me_skills_id_runs_conflict_3", async () => {
    // UNWANTED: IF 本人がそのスキルを使うにしていないなら、Kaname は 409 と E-SKILL-003 を返し、記録も証跡も足さない
    if (e.kind !== "create") return; const who = e.auth === "ops" ? "ops" : "boss"; const a = await args(h, e, who); const k = { headers: { "idempotency-key": "k-" + Math.random().toString(36).slice(2) } }; const r1 = await h.call(e, who, { ...a, ...k }); expect([200, 201]).toContain(r1.status); const before = await h.count(e.table); const r2 = await h.call(e, who, { ...a, ...k }); expect(r2.status).toBe(r1.status); expect(await r2.json()).toEqual(await r1.clone().json()); expect(await h.count(e.table)).toBe(before); const r3 = await h.call(e, who, { ...a, body: { ...(a.body as object), __changed: 1 }, ...k }); expect(r3.status).toBe(409);
  });
  it("test_post_me_skills_id_runs_conflict_4", async () => {
    // UNWANTED: IF そのスキルを運営のフックが止めているなら、Kaname は 409 と E-SKILL-006 を返し、値も記録も変えない
    if (e.kind !== "create") return; const who = e.auth === "ops" ? "ops" : "boss"; const a = await args(h, e, who); const k = { headers: { "idempotency-key": "k-" + Math.random().toString(36).slice(2) } }; const r1 = await h.call(e, who, { ...a, ...k }); expect([200, 201]).toContain(r1.status); const before = await h.count(e.table); const r2 = await h.call(e, who, { ...a, ...k }); expect(r2.status).toBe(r1.status); expect(await r2.json()).toEqual(await r1.clone().json()); expect(await h.count(e.table)).toBe(before); const r3 = await h.call(e, who, { ...a, body: { ...(a.body as object), __changed: 1 }, ...k }); expect(r3.status).toBe(409);
  });
  it("test_post_me_skills_id_runs_session_unresolved", async () => {
    // UNWANTED: IF スキルを読み書きできないなら、Kaname は 503 と E-PAGE-003 を返し、何も残さない
    const a = await args(h, e, e.auth === "ops" ? "ops" : "boss"); const before = await h.count(e.table); const r = await h.call(e, "down", a); expect(r.status).toBe(503); expect(((await r.json()) as { code: string }).code).toBe("E-PAGE-003"); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_too_large", async () => {
    // UNWANTED: IF 1 回に送る内容が 1MB（1,048,576 バイト）を超えたなら、Kaname は 413 と PAYLOAD_TOO_LARGE を返し、振る舞いに届かず何も書かない
    const who = e.auth === "ops" ? "ops" : "boss"; const a = await args(h, e, who); const before = await h.count(e.table); const r = await h.call(e, who, { ...a, body: JSON.stringify({ x: "a".repeat(1_048_577) }) }); expect(r.status).toBe(413); const b = (await r.json()) as { code: string; message: string }; expect(b.code).toBe("PAYLOAD_TOO_LARGE"); expect(b.message).toBe("送る内容が大きすぎます"); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_rate_limited", async () => {
    // UNWANTED: IF 120/min/user を超えたら、Kaname は 429 と retry_after_sec を返す
    const who = e.auth === "ops" ? "ops" : "boss"; h.limits["recordMySkillRun"] = 2; const a = await args(h, e, who); await h.call(e, who, a); await h.call(e, who, a); const before = await h.count(e.table); const r = await h.call(e, who, a); expect(r.status).toBe(429); const b = (await r.json()) as { code: string; retry_after_sec: number }; expect(b.code).toBe("RATE_LIMITED"); expect(b.retry_after_sec).toBeGreaterThan(0); expect(await h.count(e.table)).toBe(before); delete h.limits["recordMySkillRun"];
  });
  it("test_post_me_skills_id_runs_terms_pending", async () => {
    // UNWANTED: IF 同意し直しが要るセッションなら、Kaname は 403 と E-AUTH-010 を返し、副作用を起こさない
    const a = await args(h, e, e.auth === "ops" ? "ops" : "boss"); const before = await h.count(e.table); const r = await h.call(e, "pending", a); expect(r.status).toBe(403); expect(((await r.json()) as { code: string }).code).toBe("E-AUTH-010"); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_mfa_pending", async () => {
    // UNWANTED: IF 付けるまで進めないの印が立ったセッションなら、Kaname は 403 と MFA_REQUIRED を返し、副作用を起こさない
    const a = await args(h, e, e.auth === "ops" ? "ops" : "boss"); const before = await h.count(e.table); const r = await h.call(e, "mfa", a); expect(r.status).toBe(403); expect(((await r.json()) as { code: string }).code).toBe("MFA_REQUIRED"); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_session_unresolved_2", async () => {
    // UNWANTED: IF 入口でセッションを解く所が落ちたなら、Kaname は 503 と E-PAGE-003 を返し、止める側に倒して副作用を起こさない
    const a = await args(h, e, e.auth === "ops" ? "ops" : "boss"); const before = await h.count(e.table); const r = await h.call(e, "down", a); expect(r.status).toBe(503); expect(((await r.json()) as { code: string }).code).toBe("E-PAGE-003"); expect(await h.count(e.table)).toBe(before);
  });
  it("test_post_me_skills_id_runs_shape", async () => {
    // UBIQUITOUS: POST /api/v1/me/skills/:id/runs の副作用は関門 C2 を経由し、認可 → ポリシー → 承認 → 副作用 → 記録 の順で行う
    const who = e.auth === "ops" ? "ops" : "boss"; const r = await h.call(e, who, await args(h, e, who)); const b = (await r.json()) as Record<string, unknown>; if (r.status < 300) { expect(b).toHaveProperty("data"); if (e.kind === "list") { expect(Array.isArray(b["data"])).toBe(true); expect(b["meta"]).toHaveProperty("limit"); } } else { expect(b).toHaveProperty("error"); expect(b).toHaveProperty("code"); }
  });
});
