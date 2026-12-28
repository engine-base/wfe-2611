// K-2033 運営の記録（listOpsAudit・GET /api/v1/ops/audit）：全部のワークスペースをまたぐ 運営の記録・セキュリティの出来事・運営の人。
//   行 ID は 11_tickets/K-2033.md の表。土台は ops-ws.harness.ts。
//   記録の表は追記専用で、同じ DB にほかの試験の行も在る。この試験が作った会社（run の頭）の行だけを見る。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { startOpsWs, OPS_TENANT, type Json, type OpsWs, type Ws } from "./ops-ws.harness.js";
import { quietWrite, type Person } from "../fixture.js";

type Row = Record<string, unknown>;
interface Answer {
  logs: Row[];
  logs_total: number;
  logs_next: string | null;
  security: Row[];
  security_waiting: number;
  security_next: string | null;
  people: Row[];
}

let t: OpsWs;
let boss: Person;
let money: Person;

beforeAll(async () => {
  t = await startOpsWs("k2033", ["ops-audit"]);
  boss = await t.ops("高本");
  money = await t.ops("お金だけ", ["money"]);
});
afterAll(async () => {
  await t.close();
});

const read = async (q = "", who: Person | null = boss): Promise<{ status: number; body: Json; data: Answer }> => {
  const r = await t.call(who, "GET", `/ops/audit${q}`);
  const body = await t.json(r);
  return { status: r.status, body, data: body.data as Answer };
};
/** 時刻を先の日に置いて、ほかの試験の行より前に出す */
const at = (sec: number): string => new Date(Date.UTC(2099, 0, 1, 0, 0, sec)).toISOString();
const record = async (tenant: string, action: string, payload: Row, when: string, by = boss): Promise<string> => {
  const ctx: TenantContext = { tenantId: null, userId: by.id, role: "ops" };
  const id = await withTenant(t.f.pool, ctx, async (c) => {
    const r = await c.query<{ id: string }>(
      "select app.record_ops_audit($1::uuid, $2, 'tenants', $1::uuid::text, null, $3) as id",
      [tenant, action, payload],
    );
    return r.rows[0]!.id;
  });
  await quietWrite(t.f, "update ops_audit_events set occurred_at = $2 where id = $1", [id, when]);
  return id;
};
const event = async (w: Ws, kind: string, when: string, detail: Row = {}): Promise<string> => {
  const r = await t.f.admin.query<{ id: string }>(
    `insert into security_events (tenant_id, kind_id, member_id, ip_region, detail, occurred_at)
     values ($1, $2, $3, 'JP', $4, $5) returning id`,
    [w.tenantId, kind, w.admin.id, detail, when],
  );
  return r.rows[0]!.id;
};
const of = (rows: Row[], w: Ws): Row[] => rows.filter((r) => r["workspace_id"] === w.tenantId);

describe("K-2033 運営の記録", () => {
  it("K2033-API-001 3 つの区画の形・新しい順・別々の会社の行が 1 つの並びに出る・運営の会社の操作は workspace_id が null", async () => {
    const a = await t.ws("ミナト企画");
    const b = await t.ws("サクラ会計");
    const first = await record(a.tenantId, "peek.open", { reason: "止まった実行の調べ" }, at(1));
    const second = await record(b.tenantId, "workspace.resume", { target_label: b.name }, at(2));
    const third = await record(OPS_TENANT, "disclosure.publish", { target_label: "第 8 版" }, at(3));
    const { status, data } = await read("?limit=100");
    expect(status).toBe(200);
    expect(Object.keys(data).sort()).toEqual(
      ["logs", "logs_next", "logs_total", "people", "security", "security_next", "security_waiting"].sort(),
    );
    const mine = data.logs.filter((r) => [first, second, third].includes(String(r["id"])));
    expect(mine.map((r) => r["id"])).toEqual([third, second, first]);
    expect(Object.keys(mine[0]!).sort()).toEqual(
      [
        "action",
        "action_label",
        "actor_name",
        "at",
        "from_man",
        "id",
        "reason",
        "target_label",
        "to_man",
        "workspace_id",
        "workspace_name",
        "workspace_open",
      ].sort(),
    );
    expect(mine[0]).toMatchObject({
      workspace_id: null,
      workspace_open: false,
      action_label: "開示資料の版を出した",
      target_label: "第 8 版",
    });
    expect(mine[2]).toMatchObject({
      at: at(1),
      actor_name: "運営 高本",
      workspace_id: a.tenantId,
      workspace_name: a.name,
      workspace_open: true,
      action_label: "中を見た",
      reason: "止まった実行の調べ",
      from_man: null,
      to_man: null,
    });
    expect(data.logs_total).toBeGreaterThanOrEqual(3);
  });

  it("K2033-API-002 問い合わせの題は inquiry を持つ人にだけ出る。上限の前と後は出し、ほかの payload の欄は答えに無い", async () => {
    const w = await t.ws("題");
    await record(w.tenantId, "inquiry.reply", { target_label: "お客さんが書いた題" }, at(10));
    await record(
      w.tenantId,
      "llm.limit_set",
      { reason: "増やす相談", from_man: 50, to_man: 80, secret_note: "出さない字" },
      at(11),
    );
    const seen = of((await read("?limit=100")).data.logs, w);
    expect(seen.map((r) => r["target_label"])).toEqual([null, "お客さんが書いた題"]);
    expect(seen[0]).toMatchObject({ from_man: 50, to_man: 80, reason: "増やす相談" });
    const other = await read("?limit=100", money);
    expect(other.status).toBe(200);
    expect(of(other.data.logs, w).map((r) => r["target_label"])).toEqual([null, null]);
    expect(JSON.stringify(other.body)).not.toContain("お客さんが書いた題");
    expect(JSON.stringify(seen)).not.toContain("出さない字");
  });

  it("K2033-API-010 操作の字：書く口が使う名前は全部、決まった字を持つ（「運営の操作」に落ちない）", async () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "../../../../../packages/db/migrations");
    const names = new Set<string>();
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")))
      for (const m of readFileSync(join(dir, f), "utf8").matchAll(/record_ops_audit\(\s*[^,]+,\s*'([a-z_]+\.[a-z_]+)'/g))
        names.add(m[1]!);
    expect(names.size).toBeGreaterThan(20);
    const r = await t.f.admin.query<{ a: string; l: string }>(
      "select a, app.ops_audit_action_label(a) as l from unnest($1::text[]) a",
      [[...names]],
    );
    expect(r.rows.filter((x) => x.l === "運営の操作").map((x) => x.a)).toEqual([]);
  });
});

describe("K-2033 セキュリティの出来事", () => {
  it("K2033-API-003 止めたログイン・外した PC・新しい端末・知らない種類が出る。1 回の失敗と成功は出ない。detail は答えに無い", async () => {
    const w = await t.ws("出来事");
    await event(w, "login_failed", at(20));
    await event(w, "login_succeeded", at(21));
    await event(w, "login_locked", at(22), { note: "中の字" });
    await event(w, "device_removed", at(23));
    await event(w, "something_new", at(24));
    await t.f.admin.query(
      `insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_at)
       values ($1, $2, 'inapp', 'security.new_device', '{"device":"中の字"}'::jsonb, $3, $4)`,
      [w.tenantId, w.admin.id, `new_device:${w.tenantId}`, at(25)],
    );
    const { data, body } = await read("?part=security&limit=100");
    const rows = of(data.security, w);
    expect(rows.map((r) => r["kind"])).toEqual(["new_device", "something_new", "device_removed", "login_locked"]);
    expect(Object.keys(rows[0]!).sort()).toEqual(
      [
        "at",
        "handled",
        "id",
        "kind",
        "label",
        "person_name",
        "state",
        "workspace_id",
        "workspace_name",
        "workspace_open",
      ].sort(),
    );
    expect(rows[3]).toMatchObject({ label: "ログインに続けて失敗", state: "done", workspace_name: w.name });
    expect(String(rows[3]!["person_name"])).toContain("管理者");
    expect(rows.every((r) => r["label"] !== "" && r["handled"] !== "")).toBe(true);
    expect(JSON.stringify(body)).not.toContain("中の字");
    expect(data.logs).toEqual([]);
    expect(data.people).toEqual([]);
  });

  it("K2033-API-004 照合が使えなかった登録は waiting、確かめた後は done", async () => {
    const w = await t.ws("照合");
    await event(w, "pwned_check_unavailable", at(30));
    const before = (await read("?part=security&limit=100")).data;
    expect(of(before.security, w)).toMatchObject([{ kind: "pwned_check_unavailable", state: "waiting" }]);
    expect(before.security_waiting).toBeGreaterThanOrEqual(1);
    await event(w, "pwned_check_acknowledged", at(31));
    const after = (await read("?part=security&limit=100")).data;
    expect(of(after.security, w)).toMatchObject([{ kind: "pwned_check_unavailable", state: "done" }]);
    expect(after.security_waiting).toBe(before.security_waiting - 1);
  });
});

describe("K-2033 続きと断り", () => {
  it("K2033-API-005 続きの印：limit ごとに読み進めると、抜けも重なりも無い（同じ時刻の行が在っても）", async () => {
    const w = await t.ws("続き");
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await record(w.tenantId, "notice.send", {}, at(i < 3 ? 40 : 41)));
    const got: string[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 40 && got.length < 5; n++) {
      const q: string = `?part=log&limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const { status, data } = await read(q);
      expect(status).toBe(200);
      expect(data.logs.length).toBeLessThanOrEqual(2);
      expect(data.security).toEqual([]);
      got.push(...of(data.logs, w).map((r) => String(r["id"])));
      cursor = data.logs_next;
      if (cursor === null) break;
    }
    expect(got).toHaveLength(5);
    expect([...got].sort()).toEqual([...ids].sort());
  });

  it("K2033-API-006 422：知らない part・印の中身・part 無しの cursor・limit の外・知らない名前", async () => {
    const bad = Buffer.from("中身が違う").toString("base64url");
    for (const q of ["?part=people", `?part=log&cursor=${bad}`, `?cursor=${bad}`, "?limit=101", "?actor=1"])
      expect((await read(q)).status, q).toBe(422);
  });

  it("K2033-API-007 ログインなし 401・会社の管理者 403・関数の中の 2 層目 42501", async () => {
    const w = await t.ws("守り");
    expect((await read("", null)).status).toBe(401);
    expect((await read("", w.admin)).status).toBe(403);
    const asMember: TenantContext = { tenantId: w.tenantId, userId: w.admin.id, role: "member" };
    const e = await withTenant(t.f.pool, asMember, (c) =>
      c.query("select app.ops_audit_read(null, null, null, 50)"),
    ).then(
      () => null,
      (x: { code?: string }) => x,
    );
    expect(e?.code).toBe("42501");
  });

  it("K2033-API-008 DB の関数が無い時は 503 E-PAGE-003。読んでも記録は増えない", async () => {
    const count = () => t.n("select count(*) as n from ops_audit_events");
    const before = await count();
    expect((await read()).status).toBe(200);
    expect(await count()).toBe(before);
    const sig = "(text, timestamptz, uuid, integer)";
    await t.f.admin.query(`alter function app.ops_audit_read${sig} rename to ops_audit_read_k2033`);
    try {
      const { status, body } = await read();
      expect(status).toBe(503);
      expect(body["code"]).toBe("E-PAGE-003");
      expect(JSON.stringify(body)).not.toContain("ops_audit_read");
    } finally {
      await t.f.admin.query(`alter function app.ops_audit_read_k2033${sig} rename to ops_audit_read`);
    }
  });

  it("K2033-API-009 運営の人：名前・できること・自分の印だけ。外した人は出ない・メールは出ない", async () => {
    const gone = await t.ops("外した人");
    await t.f.admin.query("update ops_members set revoked_at = now() where member_id = $1", [gone.id]);
    const people = (await read("", money)).data.people;
    const me = people.find((p) => p["member_id"] === money.id);
    expect(me).toEqual({ member_id: money.id, name: "運営 お金だけ", caps: ["money"], is_self: true });
    expect(people.find((p) => p["member_id"] === boss.id)).toMatchObject({ is_self: false });
    expect(people.some((p) => p["member_id"] === gone.id)).toBe(false);
  });
});
