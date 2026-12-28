// K-2027「退会する：取り消せる日数（設定の値・最初は 30 日）を過ぎた後に消す仕事」の試験（本物の DB・土台 account-close.harness.ts）。行 ID（K2027-JOB-…）は 11_tickets/K-2027.md の表と 1 対 1。
//   仕事の入口：apps/api/src/features/F10/account-close/erase-job.ts の
//     runDueClosures(d: { appPool, objects, secrets }, o?: { limit?: number }): Promise<{ event_id, tenant_id, result: "erased" | "failed", step?: "objects" | "secrets" | "db" }[]>
//   手順（1 社ずつ）：取りかかる（account_events pending → erasing）→ 置き場の実体を消す（objects.delete）→ 預かり先を消す（secrets.revoke）
//     → DB の 1 取引（app.account_close_erase：残す表のほかを消す・消した証明 erasure_certificates・行を erased・記録 workspace.closure_erased）。
//   途中で落ちた会社は erasing のまま残り、設定 retry_minutes（最初は 15 分）たったら次の回がやり直す。1 回に消す会社の数は設定 batch_limit（最初は 5）。置き場と預かり先は偽（呼ばれた ref を数える）。
//   仕事を時間で起こす台（毎日 1 回など）はこのチケットに無い（決める人への問い）。ここは入口の関数を直に呼ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { JOB_FILE, setupClose, type Company, type Who } from "./account-close.harness.js";

const w = setupClose("株式会社K2027J");

interface Run {
  event_id: string;
  tenant_id: string;
  result: "erased" | "failed";
  step?: "objects" | "secrets" | "db";
}
interface Fakes {
  objects: { delete: (ctx: unknown, ref: string) => Promise<{ status: "done"; value: boolean }> };
  secrets: { revoke: (ctx: unknown, ref: string) => Promise<boolean> };
  deleted: string[];
  revoked: string[];
  ctxs: Record<string, unknown>[];
  failObject: boolean;
  failSecret: boolean;
}
const fakes = (): Fakes => {
  const x = { deleted: [], revoked: [], ctxs: [], failObject: false, failSecret: false } as unknown as Fakes;
  const gone = new Set<string>();
  x.objects = {
    delete: async (ctx, ref) => {
      if (x.failObject) throw new Error("置き場が落ちた（試験）");
      x.ctxs.push(ctx as Record<string, unknown>);
      x.deleted.push(ref);
      const first = !gone.has(ref);
      gone.add(ref);
      return { status: "done", value: first };
    },
  };
  x.secrets = {
    revoke: async (_ctx, ref) => {
      if (x.failSecret) throw new Error("預かり先が落ちた（試験）");
      x.revoked.push(ref);
      return true;
    },
  };
  return x;
};
const run = async (fk: Fakes, limit?: number): Promise<Run[]> => {
  const job = (await import(JOB_FILE)) as {
    runDueClosures: (d: unknown, o?: { limit?: number }) => Promise<Run[]>;
  };
  return job.runDueClosures(
    { appPool: w.f.pool, objects: fk.objects, secrets: fk.secrets },
    limit === undefined ? {} : { limit },
  );
};

/** 残す表（チケットの「前提と制約」の表と同じ）。これと、請求の 3 つの表を指す表のほかは全部消える */
const KEEP = [
  "tenants",
  "account_events",
  "account_event_items",
  "erasure_certificates",
  "retention_holds",
  "audit_events",
  "security_events",
  "ops_audit_events",
  "subscriptions",
  "invoices",
  "payments",
];
const tenantTables = async (): Promise<string[]> =>
  (
    await w.f.admin.query<{ t: string }>(
      `select c.table_name t from information_schema.columns c
         join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
        where c.table_schema = 'public' and c.column_name = 'tenant_id' order by 1`,
    )
  ).rows.map((r) => r.t);
/** 請求の 3 つの表を外部キーで指す表（明細など）も残す */
const billingChildren = async (): Promise<string[]> =>
  (
    await w.f.admin.query<{ t: string }>(
      `select distinct k.conrelid::regclass::text t from pg_constraint k
        where k.contype = 'f' and k.confrelid in ('invoices'::regclass, 'payments'::regclass, 'subscriptions'::regclass)`,
    )
  ).rows.map((r) => r.t.replace(/^public\./, ""));
const countsOf = async (tenantId: string): Promise<Record<string, number>> => {
  const out: Record<string, number> = {};
  for (const t of await tenantTables())
    out[t] = await w.n(`select count(*) n from "${t}" where tenant_id = $1`, [tenantId]);
  return out;
};
const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
const certs = (tenantId: string) =>
  w.n("select count(*) n from erasure_certificates where tenant_id = $1", [tenantId]);

/** 退会を申し込んで ago だけ前にずらした会社を作る（置き場の実体 1・預けたログイン情報 1・契約 1 を持つ） */
async function dueCompany(label: string, ago = "30 days 1 minute"): Promise<{ c: Company; boss: Who; staff: Who }> {
  const x = await w.newCompany(label);
  await w.f.admin.query(
    "insert into export_jobs (tenant_id, requested_by, kind_id, storage_ref) values ($1, $2, 'k2027', $3)",
    [x.c.tenantId, x.boss.id, `k2027/${x.c.tenantId}/a.bin`],
  );
  await w.f.admin.query(
    "insert into credentials (tenant_id, scope_id, owner_member_id, vault_ref) values ($1, $2, $3, $4)",
    [x.c.tenantId, x.c.rootScope, x.staff.id, `vault://k2027/${x.c.tenantId}`],
  );
  await w.f.admin.query("insert into subscriptions (tenant_id, status_id, started_at) values ($1, 'active', now())", [
    x.c.tenantId,
  ]);
  await w.grant(x.staff);
  const r = await w.hit("POST", x.boss, { body: { confirm_name: label } });
  expect(r.status, `${label} の申し込み`).toBe(200);
  await w.backdate(ago, x.c.tenantId);
  return x;
}
const statusOf = async (tenantId: string) => (await w.events(tenantId))[0]!["status_id"];

describe("K-2027 30 日後に消す仕事", () => {
  it("K2027-JOB-001 消す日を過ぎた会社：結果は erased。残す表のほかの、その会社の行が全部 0。置き場の実体と預かり先が 1 回ずつ消される。契約・記録・手続きの行・会社の行は残る（会社の名前は「退会したワークスペース」・stopped_at が入る）。消した証明が 1 つ（issued_at・content_hash は 64 字の 16 進）。行は erased・resolved_at が入る。記録 workspace.closure_erased が 1 つ（会社の前の名前を含まない）。Claude のつなぎと所属の行も 0。別の会社の行の数は 1 つも変わらない", async () => {
    const x = await dueCompany("株式会社消す001");
    const before = await countsOf(w.O.tenantId);
    const fk = fakes();
    const out = await run(fk);
    const mine = out.filter((o) => o.tenant_id === x.c.tenantId);
    expect(mine).toEqual([{ event_id: (await w.events(x.c.tenantId))[0]!["id"], tenant_id: x.c.tenantId, result: "erased" }]);

    const keep = new Set([...KEEP, ...(await billingChildren())]);
    const after = await countsOf(x.c.tenantId);
    const left = Object.entries(after).filter(([t, n]) => !keep.has(t) && n > 0);
    expect(left, `消えていない表：${JSON.stringify(left)}`).toEqual([]);
    expect(fk.deleted).toEqual([`k2027/${x.c.tenantId}/a.bin`]);
    expect(fk.revoked).toEqual([`vault://k2027/${x.c.tenantId}`]);
    expect(fk.ctxs[0]).toMatchObject({ tenantId: x.c.tenantId, userId: x.boss.id });

    expect(after["subscriptions"]).toBe(1);
    expect(after["account_events"]).toBe(1);
    expect(after["audit_events"]).toBeGreaterThanOrEqual(2);
    const t = (await w.f.admin.query("select name, stopped_at from tenants where id = $1", [x.c.tenantId])).rows[0]!;
    expect(t.name).toBe("退会したワークスペース");
    expect(t.stopped_at).not.toBeNull();

    expect(await certs(x.c.tenantId)).toBe(1);
    const cert = (
      await w.f.admin.query("select issued_at, content_hash, sent_to, storage_ref from erasure_certificates where tenant_id = $1", [
        x.c.tenantId,
      ])
    ).rows[0]!;
    expect(cert.issued_at).not.toBeNull();
    expect(cert.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(cert.sent_to).toBeNull();
    expect(cert.storage_ref).toBeNull();

    const ev = (await w.events(x.c.tenantId))[0]!;
    expect(ev["status_id"]).toBe("erased");
    expect(ev["resolved_at"]).not.toBeNull();
    const audit = (
      await w.f.admin.query(
        "select actor_member_id, actor_role, target_type, payload from audit_events where tenant_id = $1 and action = 'workspace.closure_erased'",
        [x.c.tenantId],
      )
    ).rows;
    expect(audit.length).toBe(1);
    expect(audit[0]).toMatchObject({ actor_member_id: null, actor_role: "system", target_type: "workspace" });
    expect(audit[0]!.payload).toMatchObject({ content_hash: cert.content_hash });
    expect(Number((audit[0]!.payload as { rows: number }).rows)).toBeGreaterThan(0);
    expect(JSON.stringify(audit[0]!.payload)).not.toContain("消す001");
    expect(await w.n("select count(*) n from kaname_auth.oauth_grants where tenant_id = $1", [x.c.tenantId])).toBe(0);
    expect(after["tenant_memberships"]).toBe(0);
    expect(after["members"]).toBe(0);
    expect(await countsOf(w.O.tenantId)).toEqual(before);
  });

  it("K2027-JOB-002 まだ消さない会社：始めて 29 日 23 時間の会社・取り消した会社・手続きの無い会社は、結果に出ず、行の数も 1 つも変わらない・置き場も呼ばれない", async () => {
    const early = await dueCompany("株式会社まだ002", "29 days 23 hours");
    const cancelled = await dueCompany("株式会社取消002", "5 days");
    expect((await w.hit("DELETE", cancelled.boss)).status).toBe(200);
    await w.f.admin.query(
      "update account_events set created_at = now() - interval '40 days' where tenant_id = $1 and kind_id = 'close'",
      [cancelled.c.tenantId],
    );
    const b1 = await countsOf(early.c.tenantId);
    const b2 = await countsOf(cancelled.c.tenantId);
    const b3 = await countsOf(w.T.tenantId);
    const fk = fakes();
    const out = await run(fk);
    const ids = out.map((o) => o.tenant_id);
    expect(ids).not.toContain(early.c.tenantId);
    expect(ids).not.toContain(cancelled.c.tenantId);
    expect(ids).not.toContain(w.T.tenantId);
    expect(await countsOf(early.c.tenantId)).toEqual(b1);
    expect(await countsOf(cancelled.c.tenantId)).toEqual(b2);
    expect(await countsOf(w.T.tenantId)).toEqual(b3);
    expect(fk.deleted.filter((r) => r.includes(early.c.tenantId) || r.includes(cancelled.c.tenantId))).toEqual([]);
    expect(await statusOf(early.c.tenantId)).toBe("pending");
  });

  it("K2027-JOB-003 消す日ちょうどの境：始めて 30 日から 1 分前は消さない（pending のまま）。30 日と 1 秒は消す", async () => {
    const x = await dueCompany("株式会社境003", "29 days 23 hours 59 minutes");
    await run(fakes());
    expect(await statusOf(x.c.tenantId)).toBe("pending");
    await w.backdate("30 days 1 second", x.c.tenantId);
    const out = (await run(fakes())).filter((o) => o.tenant_id === x.c.tenantId);
    expect(out.map((o) => o.result)).toEqual(["erased"]);
  });

  it("K2027-JOB-004 置き場が落ちる：結果は failed・step objects。行は erasing のまま・DB の行は 1 つも消えない・消した証明は無い。すぐの次の回はやり直さない（15 分の内）。取りかかった時刻が 16 分前になったら次の回がやり直して erased・証明は 1 つ", async () => {
    const x = await dueCompany("株式会社置場004");
    const before = await countsOf(x.c.tenantId);
    const fk = fakes();
    fk.failObject = true;
    const out = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
    expect(out).toMatchObject([{ result: "failed", step: "objects" }]);
    expect(await statusOf(x.c.tenantId)).toBe("erasing");
    const mid = await countsOf(x.c.tenantId);
    expect({ ...mid, audit_events: 0, security_events: 0 }).toEqual({ ...before, audit_events: 0, security_events: 0 });
    expect(await certs(x.c.tenantId)).toBe(0);

    fk.failObject = false;
    expect((await run(fk)).filter((o) => o.tenant_id === x.c.tenantId)).toEqual([]);
    expect(await statusOf(x.c.tenantId)).toBe("erasing");
    await w.f.admin.query(
      "update account_events set updated_at = now() - interval '16 minutes' where tenant_id = $1 and kind_id = 'close'",
      [x.c.tenantId],
    );
    const again = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
    expect(again.map((o) => o.result)).toEqual(["erased"]);
    expect(await certs(x.c.tenantId)).toBe(1);
  });

  it("K2027-JOB-005 DB の取引が落ちる（置き場と預かり先は消した後）：結果は failed・step db。DB の行は全部戻る（1 つも消えない）・証明は無い・行は erasing。置き場の実体は消えたまま（戻せない）。やり直しの回は、もう無い実体を「無い」と受けて先へ進み erased", async () => {
    const x = await dueCompany("株式会社取引005");
    const before = await countsOf(x.c.tenantId);
    const fk = fakes();
    await w.failOn(
      "erasure_certificates",
      `new.tenant_id = '${x.c.tenantId}'`,
      async () => {
        const out = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
        expect(out).toMatchObject([{ result: "failed", step: "db" }]);
      },
      "insert",
    );
    expect(fk.deleted.length).toBe(1);
    expect(fk.revoked.length).toBe(1);
    const mid = await countsOf(x.c.tenantId);
    expect(mid["members"]).toBe(before["members"]);
    expect(mid["export_jobs"]).toBe(1);
    expect(mid["credentials"]).toBe(1);
    expect(await certs(x.c.tenantId)).toBe(0);
    expect(await statusOf(x.c.tenantId)).toBe("erasing");

    await w.f.admin.query(
      "update account_events set updated_at = now() - interval '16 minutes' where tenant_id = $1 and kind_id = 'close'",
      [x.c.tenantId],
    );
    const again = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
    expect(again.map((o) => o.result)).toEqual(["erased"]);
    expect(fk.deleted.length).toBe(2);
    expect(await certs(x.c.tenantId)).toBe(1);
  });

  it("K2027-JOB-006 預かり先が落ちる：結果は failed・step secrets。置き場の実体は消えたまま・DB の行は消えない・行は erasing・証明は無い", async () => {
    const x = await dueCompany("株式会社預り006");
    const fk = fakes();
    fk.failSecret = true;
    const out = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
    expect(out).toMatchObject([{ result: "failed", step: "secrets" }]);
    expect(fk.deleted.length).toBe(1);
    expect(await w.n("select count(*) n from credentials where tenant_id = $1", [x.c.tenantId])).toBe(1);
    expect(await statusOf(x.c.tenantId)).toBe("erasing");
    expect(await certs(x.c.tenantId)).toBe(0);
  });

  it("K2027-JOB-007 残す決まり（retention_holds）：期限が今日以降で record_type が表の名前（export_jobs）の行がある会社は、その表の行だけ残り、ほかは消える。期限切れの決まり（credentials・昨日まで）は効かず消える。証明の記録の held に export_jobs が載る", async () => {
    const x = await dueCompany("株式会社保管007");
    await w.f.admin.query(
      `insert into retention_holds (tenant_id, record_type, record_ref, retain_until, legal_basis) values
         ($1, 'export_jobs', 'all', current_date + 30, '試験の決まり'), ($1, 'credentials', 'all', current_date - 1, '切れた決まり')`,
      [x.c.tenantId],
    );
    const fk = fakes();
    const out = (await run(fk)).filter((o) => o.tenant_id === x.c.tenantId);
    expect(out.map((o) => o.result)).toEqual(["erased"]);
    const after = await countsOf(x.c.tenantId);
    expect(after["export_jobs"]).toBe(1);
    expect(after["credentials"]).toBe(0);
    expect(after["retention_holds"]).toBe(2);
    expect(fk.deleted).toEqual([]);
    expect(fk.revoked.length).toBe(1);
    const audit = (
      await w.f.admin.query(
        "select payload from audit_events where tenant_id = $1 and action = 'workspace.closure_erased'",
        [x.c.tenantId],
      )
    ).rows[0]!;
    expect((audit.payload as { held: string[] }).held).toEqual(["export_jobs"]);
  });

  it("K2027-JOB-008 同じ時に 2 回流す：同じ会社を 2 回は消さない（結果を合わせて erased が 1 つ・証明は 1 つ・記録は 1 つ・置き場の呼びは 1 回）", async () => {
    const x = await dueCompany("株式会社同時008");
    const fk = fakes();
    const outs = await Promise.all([run(fk), run(fk)]);
    const mine = outs.flat().filter((o) => o.tenant_id === x.c.tenantId);
    expect(mine.map((o) => o.result)).toEqual(["erased"]);
    expect(await certs(x.c.tenantId)).toBe(1);
    expect(
      await w.n("select count(*) n from audit_events where tenant_id = $1 and action = 'workspace.closure_erased'", [
        x.c.tenantId,
      ]),
    ).toBe(1);
    expect(fk.deleted.length).toBe(1);
  });

  it("K2027-JOB-009 1 回に消す数の上限：消す日を過ぎた会社が 3 つ・上限 2 なら、古い順に 2 つだけ erased・残りの 1 つは pending のまま。次の回で残りが erased", async () => {
    await run(fakes(), 50);
    const a = await dueCompany("株式会社上限009a", "33 days");
    const b = await dueCompany("株式会社上限009b", "32 days");
    const c = await dueCompany("株式会社上限009c", "31 days");
    const first = await run(fakes(), 2);
    expect(first.map((o) => o.tenant_id)).toEqual([a.c.tenantId, b.c.tenantId]);
    expect(first.every((o) => o.result === "erased")).toBe(true);
    expect(await statusOf(c.c.tenantId)).toBe("pending");
    const second = await run(fakes(), 2);
    expect(second.map((o) => o.tenant_id)).toEqual([c.c.tenantId]);
  });

  it("K2027-JOB-010 1 社が落ちても次の会社は消す：置き場が 1 社目の ref でだけ落ちる時、1 社目は failed・2 社目は erased", async () => {
    await run(fakes(), 50);
    const a = await dueCompany("株式会社続き010a", "33 days");
    const b = await dueCompany("株式会社続き010b", "32 days");
    const fk = fakes();
    const inner = fk.objects.delete;
    fk.objects.delete = async (ctx, ref) => {
      if (ref.includes(a.c.tenantId)) throw new Error("この会社の置き場だけ落ちる（試験）");
      return inner(ctx, ref);
    };
    const out = await run(fk, 5);
    expect(out.find((o) => o.tenant_id === a.c.tenantId)).toMatchObject({ result: "failed", step: "objects" });
    expect(out.find((o) => o.tenant_id === b.c.tenantId)).toMatchObject({ result: "erased" });
    expect(await statusOf(a.c.tenantId)).toBe("erasing");
  });

  it("K2027-JOB-011 消した後の会社：前の管理者の印で退会の口を読むと 403（所属が無い）。同じ名前で申し込んでも 403。消した会社は次の回の結果に出ない", async () => {
    const x = await dueCompany("株式会社後011");
    expect((await run(fakes())).some((o) => o.tenant_id === x.c.tenantId)).toBe(true);
    expect((await w.hit("GET", x.boss)).status).toBe(403);
    expect((await w.hit("POST", x.boss, { body: { confirm_name: "退会したワークスペース" } })).status).toBe(403);
    expect((await run(fakes())).some((o) => o.tenant_id === x.c.tenantId)).toBe(false);
  });

  it("K2027-JOB-012 やり直すまでの分と 1 回に消す数は設定の値：設定 retry_minutes を 2 にすると、取りかかって 3 分たった会社を次の回がやり直す（1 分ではやり直さない）。設定 batch_limit を 1 にして上限を渡さずに流すと、消す日を過ぎた 2 社のうち古い 1 社だけ erased・次の回でもう 1 社", async () => {
    await run(fakes(), 50);
    await w.setting("retry_minutes", 2);
    const x = await dueCompany("株式会社設定012");
    const fk = fakes();
    fk.failObject = true;
    expect((await run(fk)).filter((o) => o.tenant_id === x.c.tenantId)).toMatchObject([{ result: "failed", step: "objects" }]);
    fk.failObject = false;
    const taken = (ago: string) =>
      w.f.admin.query(
        `update account_events set updated_at = now() - interval '${ago}' where tenant_id = $1 and kind_id = 'close'`,
        [x.c.tenantId],
      );
    await taken("1 minute");
    expect((await run(fk)).filter((o) => o.tenant_id === x.c.tenantId)).toEqual([]);
    await taken("3 minutes");
    expect((await run(fk)).filter((o) => o.tenant_id === x.c.tenantId).map((o) => o.result)).toEqual(["erased"]);

    await w.setting("batch_limit", 1);
    const a = await dueCompany("株式会社設定012a", "33 days");
    const b = await dueCompany("株式会社設定012b", "32 days");
    const first = await run(fakes());
    expect(first.map((o) => o.tenant_id)).toEqual([a.c.tenantId]);
    expect(await statusOf(b.c.tenantId)).toBe("pending");
    const second = await run(fakes());
    expect(second.map((o) => o.tenant_id)).toEqual([b.c.tenantId]);
    await w.setting("retry_minutes", 15);
    await w.setting("batch_limit", 5);
  });
});
