// K-2027「退会する：読む・申し込む・取り消す」の口の試験（本物の DB・土台 account-close.harness.ts）。
//   行 ID（K2027-API-…）は 11_tickets/K-2027.md の表と 1 対 1。
//   getWorkspaceClosure     GET    /workspace/closure → 200 { data: { workspace, closure, legacy_deletion, erased, kept, holds } }
//   requestWorkspaceClosure POST   /workspace/closure ← { confirm_name } → 200 { data: { closure, cut: { sessions, pc_jobs, ai_connections } } }
//   cancelWorkspaceClosure  DELETE /workspace/closure → 200 { data: { closure } }
//   手続きの行は account_events（kind_id close・subject_type tenant・status_id pending → cancelled / erasing → erased）。消す日＝始めた時刻＋行の grace_days 日（申し込んだ時の設定の値。最初の値は 30）。
//   取り消せる日数を過ぎた後に消す仕事は account-close-erase.test.ts。課金は触らない（今の請求の形のまま）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { DAY, GRACE_DAYS, JOB_STOP_TEXT, MIN, setupClose } from "./account-close.harness.js";

const WS = "株式会社K2027";
const w = setupClose(WS);

const ERASED_KEYS = [
  "sessions",
  "pc",
  "ai_connections",
  "tickets",
  "knowledge",
  "members",
  "groups",
  "clones",
  "credentials",
  "files",
  "settings",
];
const KEPT_KEYS = ["invoices", "audit", "certificate"];
const NONE = { status: "none", requested_at: null, erase_at: null, days_left: null, grace_days: GRACE_DAYS, requested_by: null };

const read = (who = w.admin) => w.hit("GET", who);
const start = (who = w.admin, confirm: unknown = WS, su?: number | null) =>
  w.hit("POST", who, { body: { confirm_name: confirm }, ...(su === undefined ? {} : { su }) });
const cancel = (who = w.admin, su?: number | null) => w.hit("DELETE", who, su === undefined ? {} : { su });
const closureOf = async (r: Response) => (await w.json(r)).data!["closure"] as Record<string, unknown>;
/** その試験（最後の reset から後）で増えた記録の数。記録は足すだけの表で、前の試験の行が残る */
const audits = (action: string) =>
  w.n("select count(*) n from audit_events where tenant_id = $1 and action = $2 and created_at > $3::timestamptz", [
    w.T.tenantId,
    action,
    w.since,
  ]);
const liveSessions = (tenantId = w.T.tenantId) =>
  w.n("select count(*) n from sessions where tenant_id = $1 and revoked_at is null and auth_session_id like 'k2027-%'", [
    tenantId,
  ]);
const liveGrants = (tenantId = w.T.tenantId) =>
  w.n("select count(*) n from kaname_auth.oauth_grants where tenant_id = $1 and revoked_at is null", [tenantId]);
const pending = () =>
  w.n("select count(*) n from account_events where tenant_id = $1 and kind_id = 'close' and status_id = 'pending'", [
    w.T.tenantId,
  ]);

describe("K-2027 退会の口：読む", () => {
  it("K2027-API-001 手続きの無い会社を管理者が読む：200・closure は全部 null で status none・grace_days 30・会社の名前・消える物 11 と残る物 3 が決めた順・holds は空・legacy_deletion 偽", async () => {
    await w.reset();
    const r = await read();
    expect(r.status).toBe(200);
    const d = (await w.json(r)).data!;
    expect(d["workspace"]).toEqual({ id: w.T.tenantId, name: WS });
    expect(d["closure"]).toEqual(NONE);
    expect(d["legacy_deletion"]).toBe(false);
    const erased = d["erased"] as { key: string; label: string; when: string }[];
    expect(erased.map((x) => x.key)).toEqual(ERASED_KEYS);
    expect(erased.slice(0, 3).map((x) => x.when)).toEqual(["now", "now", "now"]);
    expect(erased.slice(3).every((x) => x.when === "after_grace")).toBe(true);
    expect(erased.every((x) => x.label.length > 0)).toBe(true);
    const kept = d["kept"] as { key: string; label: string; reason: string }[];
    expect(kept.map((x) => x.key)).toEqual(KEPT_KEYS);
    expect(kept.every((x) => x.label.length > 0 && x.reason.length > 0)).toBe(true);
    expect(d["holds"]).toEqual([]);
    expect(Object.keys(d).sort()).toEqual(["closure", "erased", "holds", "kept", "legacy_deletion", "workspace"]);
  });

  it("K2027-API-002 読める人：マネージャー・メンバー・閲覧のみは 403 FORBIDDEN（体に会社の名前が無い）・ログインなしは 401・別の会社の管理者は自分の会社の名前だけ。「誰ができるか」を 管理者とマネージャー にした直後はマネージャーも 200", async () => {
    await w.reset();
    for (const p of [w.mgr, w.member, w.viewer]) {
      const r = await read(p);
      expect(r.status).toBe(403);
      expect((await w.json(r)).code).toBe("FORBIDDEN");
      expect(await r.clone().text()).not.toContain(WS);
    }
    expect((await w.hit("GET", null)).status).toBe(401);
    const o = await read(w.outsider);
    expect(o.status).toBe(200);
    expect((await w.json(o)).data!["workspace"]).toEqual({ id: w.O.tenantId, name: "K-2027 の別の会社" });
    await w.f.admin.query("update tenants set who_delete_workspace = 'admin_manager' where id = $1", [w.T.tenantId]);
    expect((await read(w.mgr)).status).toBe(200);
    expect((await read(w.member)).status).toBe(403);
  });

  it("K2027-API-017 残す決まり（retention_holds）：期限が今日以降の行だけが holds に出る（record_type・retain_until・legal_basis）。期限切れ・消した行・別の会社の行は出ない", async () => {
    await w.reset();
    const hold = (tenant: string, type: string, until: string, deleted = false) =>
      w.f.admin.query(
        `insert into retention_holds (tenant_id, record_type, record_ref, retain_until, legal_basis, deleted_at)
         values ($1, $2, 'all', current_date + $3::int, '法人税法', case when $4 then now() else null end)`,
        [tenant, type, until, deleted],
      );
    await hold(w.T.tenantId, "invoices", "2555");
    await hold(w.T.tenantId, "notifications", "0");
    await hold(w.T.tenantId, "tickets", "-1");
    await hold(w.T.tenantId, "members", "10", true);
    await hold(w.O.tenantId, "payments", "100");
    const holds = (await w.json(await read())).data!["holds"] as Record<string, unknown>[];
    expect(holds.map((h) => h["record_type"])).toEqual(["invoices", "notifications"]);
    expect(holds[0]!["legal_basis"]).toBe("法人税法");
    expect(String(holds[0]!["retain_until"])).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.keys(holds[0]!).sort()).toEqual(["legal_basis", "record_type", "retain_until"]);
  });
});

describe("K-2027 退会の口：申し込む", () => {
  it("K2027-API-003 管理者が名前を打って申し込む：200・status pending・消す日は始めた時刻のちょうど 30 日後・days_left 30・始めた人。行 account_events が 1 つ（close・tenant・pending）。その会社の全員の画面と PC のセッションが理由 tenant_closed で切れ、動いている PC の仕事が cancelled（字つき）、Claude のつなぎが理由 workspace_closed で切れる。数は cut に出る。別の会社の物は切れない。記録 workspace.closure_requested が 1 つ・tenants.deletion_requested_at は null のまま", async () => {
    await w.reset();
    await w.webSession(w.admin);
    await w.webSession(w.member);
    const pc = await w.pcSession(w.member);
    const job = await w.pcJob(w.member, "running");
    const done = await w.pcJob(w.member, "done");
    await w.grant(w.admin);
    await w.grant(w.viewer, "Claude Desktop");
    const otherSession = await w.webSession(w.outsider);
    const otherGrant = await w.grant(w.outsider);

    const r = await start();
    expect(r.status).toBe(200);
    const d = (await w.json(r)).data!;
    const c = d["closure"] as Record<string, unknown>;
    expect(c["status"]).toBe("pending");
    expect(new Date(String(c["erase_at"])).getTime() - new Date(String(c["requested_at"])).getTime()).toBe(GRACE_DAYS * DAY);
    expect(c["days_left"]).toBe(GRACE_DAYS);
    expect(c["grace_days"]).toBe(GRACE_DAYS);
    expect(c["requested_by"]).toEqual({ id: w.admin.id, name: "高本 聖斗" });
    expect(d["cut"]).toEqual({ sessions: 3, pc_jobs: 1, ai_connections: 2 });

    const ev = await w.events();
    expect(ev.length).toBe(1);
    expect(ev[0]).toMatchObject({
      kind_id: "close",
      subject_type: "tenant",
      subject_id: w.T.tenantId,
      requested_by: w.admin.id,
      status_id: "pending",
      resolved_at: null,
    });
    expect(await liveSessions()).toBe(0);
    expect(
      await w.n("select count(*) n from sessions where tenant_id = $1 and revoke_reason_id = 'tenant_closed'", [w.T.tenantId]),
    ).toBe(3);
    expect(await w.n("select count(*) n from sessions where id = $1 and revoked_at is not null", [pc])).toBe(1);
    const j = (await w.f.admin.query("select state_id, stopped_reason from bridge_jobs where id = $1", [job])).rows[0];
    expect(j).toMatchObject({ state_id: "cancelled", stopped_reason: JOB_STOP_TEXT });
    expect((await w.f.admin.query("select state_id from bridge_jobs where id = $1", [done])).rows[0]!.state_id).toBe("done");
    expect(await liveGrants()).toBe(0);
    expect(
      await w.n("select count(*) n from kaname_auth.oauth_grants where tenant_id = $1 and revoke_reason = 'workspace_closed'", [
        w.T.tenantId,
      ]),
    ).toBe(2);
    expect(await w.n("select count(*) n from sessions where id = $1 and revoked_at is null", [otherSession])).toBe(1);
    expect(await w.n("select count(*) n from kaname_auth.oauth_grants where id = $1 and revoked_at is null", [otherGrant])).toBe(1);
    expect(await audits("workspace.closure_requested")).toBe(1);
    const audit = (
      await w.f.admin.query(
        "select actor_member_id, choke_point_id, payload from audit_events where tenant_id = $1 and action = 'workspace.closure_requested'",
        [w.T.tenantId],
      )
    ).rows[0]!;
    expect(audit.actor_member_id).toBe(w.admin.id);
    expect(audit.choke_point_id).toBe("C2");
    expect(audit.payload).toMatchObject({ cut: { sessions: 3, pc_jobs: 1, ai_connections: 2 } });
    expect(JSON.stringify(audit.payload)).not.toContain(WS);
    expect(await w.n("select count(*) n from tenants where id = $1 and deletion_requested_at is null", [w.T.tenantId])).toBe(1);

    const again = (await w.json(await read())).data!["closure"] as Record<string, unknown>;
    expect(again["status"]).toBe("pending");
    expect(again["requested_at"]).toBe(c["requested_at"]);
  });

  it("K2027-API-004 名前が違う（全角・前後の空白・大文字小文字・別の会社の名前）：409 E-WS-030・体に field も details も無い。行もセッションもつなぎも記録も変わらない", async () => {
    await w.reset();
    await w.webSession(w.member);
    await w.grant(w.member);
    for (const bad of ["株式会社Ｋ２０２７", ` ${WS}`, `${WS} `, "株式会社k2027", "K-2027 の別の会社"]) {
      const r = await start(w.admin, bad);
      expect(r.status, bad).toBe(409);
      const b = await w.json(r);
      expect(b.code).toBe("E-WS-030");
      expect(b.details).toBeUndefined();
      expect(b["field"]).toBeUndefined();
    }
    expect((await w.events()).length).toBe(0);
    expect(await liveSessions()).toBe(1);
    expect(await liveGrants()).toBe(1);
    expect(await audits("workspace.closure_requested")).toBe(0);
  });

  it("K2027-API-005 体の形：confirm_name が無い・空・101 字・数・知らない欄は 422（confirm_name の欄つき。知らない欄は欄の名前つき）。100 字ちょうどは形としては通り 409 E-WS-030。何も変わらない", async () => {
    await w.reset();
    for (const body of [{}, { confirm_name: "" }, { confirm_name: "あ".repeat(101) }, { confirm_name: 2027 }]) {
      const r = await w.hit("POST", w.admin, { body });
      expect(r.status, JSON.stringify(body)).toBe(422);
      expect((await w.json(r)).details!.some((x) => x.field === "confirm_name")).toBe(true);
    }
    const extra = await w.hit("POST", w.admin, { body: { confirm_name: WS, force: true } });
    expect(extra.status).toBe(422);
    const edge = await start(w.admin, "あ".repeat(100));
    expect(edge.status).toBe(409);
    expect((await w.json(edge)).code).toBe("E-WS-030");
    expect((await w.events()).length).toBe(0);
  });

  it("K2027-API-006 本人確認の取り直し：取り直し無し・16 分前は 403 STEP_UP_REQUIRED で始まらない（セッションも切れない）。1 分前は 200", async () => {
    await w.reset();
    await w.webSession(w.member);
    for (const su of [null, Date.now() - 16 * MIN]) {
      const r = await start(w.admin, WS, su);
      expect(r.status).toBe(403);
      expect((await w.json(r)).code).toBe("STEP_UP_REQUIRED");
    }
    expect((await w.events()).length).toBe(0);
    expect(await liveSessions()).toBe(1);
    expect((await start(w.admin, WS, Date.now() - MIN)).status).toBe(200);
  });

  it("K2027-API-007 申し込める人：マネージャー・メンバー・閲覧のみは 403 FORBIDDEN・ログインなしは 401・別の会社の管理者が T の名前を打っても 409 E-WS-030 で T は変わらない。「誰ができるか」が 管理者とマネージャー ならマネージャーは 200", async () => {
    await w.reset();
    for (const p of [w.mgr, w.member, w.viewer]) {
      const r = await start(p);
      expect(r.status).toBe(403);
      expect((await w.json(r)).code).toBe("FORBIDDEN");
    }
    expect((await w.hit("POST", null, { body: { confirm_name: WS } })).status).toBe(401);
    const o = await start(w.outsider, WS);
    expect(o.status).toBe(409);
    expect((await w.json(o)).code).toBe("E-WS-030");
    expect((await w.events()).length).toBe(0);
    expect((await w.events(w.O.tenantId)).length).toBe(0);
    await w.f.admin.query("update tenants set who_delete_workspace = 'admin_manager' where id = $1", [w.T.tenantId]);
    const m = await start(w.mgr);
    expect(m.status).toBe(200);
    expect((await closureOf(m))["requested_by"]).toEqual({ id: w.mgr.id, name: "佐藤 花子" });
  });

  it("K2027-API-008 すでに手続き中にもう一度申し込む（別の管理者でも）：409 E-WS-040・行は 1 つのまま・記録は増えない・始めた時刻は変わらない", async () => {
    await w.reset();
    const first = await closureOf(await start());
    for (const p of [w.admin, w.admin2]) {
      const r = await start(p);
      expect(r.status).toBe(409);
      expect((await w.json(r)).code).toBe("E-WS-040");
    }
    expect((await w.events()).length).toBe(1);
    expect(await audits("workspace.closure_requested")).toBe(1);
    expect((await closureOf(await read()))["requested_at"]).toBe(first["requested_at"]);
  });

  it("K2027-API-009 前からの「ワークスペースを消す手続き」（14 日・tenants.deletion_requested_at）が進んでいる会社：読むと legacy_deletion 真・status none。申し込むと 409 E-WS-043 で行もセッションも変わらない。前の手続きの時刻は変わらない", async () => {
    await w.reset();
    await w.webSession(w.member);
    await w.f.admin.query("update tenants set deletion_requested_at = now() - interval '2 days' where id = $1", [w.T.tenantId]);
    const d = (await w.json(await read())).data!;
    expect(d["legacy_deletion"]).toBe(true);
    expect(d["closure"]).toEqual(NONE);
    const r = await start();
    expect(r.status).toBe(409);
    expect((await w.json(r)).code).toBe("E-WS-043");
    expect((await w.events()).length).toBe(0);
    expect(await liveSessions()).toBe(1);
    expect(await w.n("select count(*) n from tenants where id = $1 and deletion_requested_at is not null", [w.T.tenantId])).toBe(1);
  });

  it("K2027-API-010 書く途中で落ちる（記録の行が書けない）：503 E-PAGE-003・取引ごと戻る＝手続きの行は無い・セッションもつなぎも PC の仕事も生きたまま。もう一度申し込むと 200", async () => {
    await w.reset();
    await w.webSession(w.member);
    await w.grant(w.member);
    const job = await w.pcJob(w.member, "queued");
    await w.failOn("audit_events", "new.action = 'workspace.closure_requested'", async () => {
      const r = await start();
      expect(r.status).toBe(503);
      expect((await w.json(r)).code).toBe("E-PAGE-003");
    });
    expect((await w.events()).length).toBe(0);
    expect(await liveSessions()).toBe(1);
    expect(await liveGrants()).toBe(1);
    expect((await w.f.admin.query("select state_id from bridge_jobs where id = $1", [job])).rows[0]!.state_id).toBe("queued");
    expect((await start()).status).toBe(200);
  });

  it("K2027-API-011 2 人の管理者が同時に申し込む：片方が 200・もう片方が 409 E-WS-040。行は 1 つ・記録は 1 つ", async () => {
    await w.reset();
    const rs = await Promise.all([start(w.admin), start(w.admin2)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const lost = rs.find((r) => r.status === 409)!;
    expect((await w.json(lost)).code).toBe("E-WS-040");
    expect(await pending()).toBe(1);
    expect(await audits("workspace.closure_requested")).toBe(1);
  });

  it("K2027-API-016 上限：1 分 2 回にした申し込みの口は 3 回目が 429・retry_after_sec が 1 以上。手続きは始まらない", async () => {
    await w.reset();
    w.limits["requestWorkspaceClosure"] = 2;
    await start(w.admin, "ちがう名前");
    await start(w.admin, "ちがう名前");
    const r = await start();
    expect(r.status).toBe(429);
    expect((await w.json(r)).retry_after_sec).toBeGreaterThanOrEqual(1);
    expect((await w.events()).length).toBe(0);
    w.limits["requestWorkspaceClosure"] = 10_000;
  });

  it("K2027-API-019 手続き中に入り直した人：会社は止まらない（tenants.stopped_at・stop_on・deletion_requested_at は null のまま・所属は active のまま）。入り直した管理者は退会の口を読めて 200・status pending。メンバーが読むと 403 のまま", async () => {
    await w.reset();
    expect((await start()).status).toBe(200);
    expect(
      await w.n(
        "select count(*) n from tenants where id = $1 and stopped_at is null and stop_on is null and deletion_requested_at is null",
        [w.T.tenantId],
      ),
    ).toBe(1);
    expect(
      await w.n("select count(*) n from tenant_memberships where tenant_id = $1 and status = 'active'", [w.T.tenantId]),
    ).toBe(5);
    const again = await read(w.admin2);
    expect(again.status).toBe(200);
    expect((await closureOf(again))["status"]).toBe("pending");
    expect((await read(w.member)).status).toBe(403);
  });
});

describe("K-2027 退会の口：取り消す", () => {
  it("K2027-API-012 30 日の内に取り消す：200・closure は全部 null で status none。行は cancelled・resolved_at が入る。記録 workspace.closure_cancelled が 1 つ。切ったセッションとつなぎは戻らない（切れたまま）。その後もう一度申し込める（行は 2 つ・pending は 1 つ）", async () => {
    await w.reset();
    await w.webSession(w.member);
    await w.grant(w.member);
    expect((await start()).status).toBe(200);
    const r = await cancel(w.admin2);
    expect(r.status).toBe(200);
    expect(await closureOf(r)).toEqual(NONE);
    const ev = await w.events();
    expect(ev[0]!["status_id"]).toBe("cancelled");
    expect(ev[0]!["resolved_at"]).not.toBeNull();
    expect(await audits("workspace.closure_cancelled")).toBe(1);
    expect(await liveSessions()).toBe(0);
    expect(await liveGrants()).toBe(0);
    expect(await closureOf(await read())).toEqual(NONE);
    expect((await start()).status).toBe(200);
    expect((await w.events()).length).toBe(2);
    expect(await pending()).toBe(1);
  });

  it("K2027-API-013 取り消せない人・時：手続きが無ければ 409 E-WS-042。マネージャー・メンバー・閲覧のみは 403 FORBIDDEN・ログインなしは 401・取り直し無しと 16 分前は 403 STEP_UP_REQUIRED。どれも手続きは続く", async () => {
    await w.reset();
    const none = await cancel();
    expect(none.status).toBe(409);
    expect((await w.json(none)).code).toBe("E-WS-042");
    expect((await start()).status).toBe(200);
    for (const p of [w.mgr, w.member, w.viewer]) expect((await cancel(p)).status).toBe(403);
    expect((await w.hit("DELETE", null)).status).toBe(401);
    for (const su of [null, Date.now() - 16 * MIN]) {
      const r = await cancel(w.admin, su);
      expect(r.status).toBe(403);
      expect((await w.json(r)).code).toBe("STEP_UP_REQUIRED");
    }
    expect(await pending()).toBe(1);
    expect(await audits("workspace.closure_cancelled")).toBe(0);
  });

  it("K2027-API-014 30 日の境：始めて 29 日 23 時間は取り消せる（200）。30 日と 1 秒を過ぎたら 409 E-WS-041 で行は pending のまま・読むと status overdue・days_left 0", async () => {
    await w.reset();
    expect((await start()).status).toBe(200);
    await w.backdate("30 days 1 second");
    const late = await cancel();
    expect(late.status).toBe(409);
    expect((await w.json(late)).code).toBe("E-WS-041");
    expect(await pending()).toBe(1);
    const c = await closureOf(await read());
    expect(c["status"]).toBe("overdue");
    expect(c["days_left"]).toBe(0);
    await w.backdate("29 days 23 hours");
    expect((await closureOf(await read()))["status"]).toBe("pending");
    expect((await cancel()).status).toBe(200);
  });

  it("K2027-API-015 残りの日数：始めて 10 日と 1 時間たった手続きは days_left 20（残り 19 日 23 時間を切り上げ）。29 日と 1 時間なら 1", async () => {
    await w.reset();
    expect((await start()).status).toBe(200);
    await w.backdate("10 days 1 hour");
    expect((await closureOf(await read()))["days_left"]).toBe(20);
    await w.backdate("29 days 1 hour");
    expect((await closureOf(await read()))["days_left"]).toBe(1);
  });

  it("K2027-API-018 取り消す途中で落ちる（記録の行が書けない）：503 E-PAGE-003・行は pending のまま・resolved_at は null。もう一度取り消すと 200", async () => {
    await w.reset();
    expect((await start()).status).toBe(200);
    await w.failOn("audit_events", "new.action = 'workspace.closure_cancelled'", async () => {
      const r = await cancel();
      expect(r.status).toBe(503);
      expect((await w.json(r)).code).toBe("E-PAGE-003");
    });
    const ev = await w.events();
    expect(ev[0]).toMatchObject({ status_id: "pending", resolved_at: null });
    expect((await cancel()).status).toBe(200);
  });

  it("K2027-API-020 消す仕事が取りかかった後（status_id erasing）：取り消すと 409 E-WS-041・申し込むと 409 E-WS-040・読むと status overdue。行は erasing のまま", async () => {
    await w.reset();
    expect((await start()).status).toBe(200);
    await w.backdate("31 days");
    await w.f.admin.query(
      "update account_events set status_id = 'erasing' where tenant_id = $1 and kind_id = 'close' and status_id = 'pending'",
      [w.T.tenantId],
    );
    const c = await cancel();
    expect(c.status).toBe(409);
    expect((await w.json(c)).code).toBe("E-WS-041");
    const s = await start();
    expect(s.status).toBe(409);
    expect((await w.json(s)).code).toBe("E-WS-040");
    expect((await closureOf(await read()))["status"]).toBe("overdue");
    expect((await w.events())[0]!["status_id"]).toBe("erasing");
  });

  it("K2027-API-021 取り消せる日数は設定の値：設定 grace_days を 10 にして申し込むと、消す日は始めた時刻のちょうど 10 日後・days_left 10・grace_days 10・行の grace_days 列が 10。その後に設定を 45 にしても、進んでいる手続きの消す日と grace_days は変わらない（10 のまま）。10 日と 1 秒で取り消すと 409 E-WS-041。手続きの無い別の会社が読むと grace_days 45", async () => {
    await w.reset();
    await w.setting("grace_days", 10);
    const r = await start();
    expect(r.status).toBe(200);
    const c = await closureOf(r);
    expect(new Date(String(c["erase_at"])).getTime() - new Date(String(c["requested_at"])).getTime()).toBe(10 * DAY);
    expect(c["days_left"]).toBe(10);
    expect(c["grace_days"]).toBe(10);
    expect((await w.events())[0]!["grace_days"]).toBe(10);

    await w.setting("grace_days", 45);
    const again = await closureOf(await read(w.admin2));
    expect(again["erase_at"]).toBe(c["erase_at"]);
    expect(again["grace_days"]).toBe(10);
    expect(again["days_left"]).toBe(10);
    expect((await closureOf(await read(w.outsider)))["grace_days"]).toBe(45);

    await w.backdate("10 days 1 second");
    const late = await cancel(w.admin2);
    expect(late.status).toBe(409);
    expect((await w.json(late)).code).toBe("E-WS-041");
    expect((await closureOf(await read(w.admin2)))["status"]).toBe("overdue");
    await w.reset();
  });
});
