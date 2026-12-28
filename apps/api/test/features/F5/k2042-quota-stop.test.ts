// K-2042「運営が用意する AI の枠を使い切った時の断り」の単体の試験（口・本物の DB）。
//   名前の頭の行 ID（K2042-API-…）は 11_tickets/K-2042.md の表と 1 対 1。土台は F5/talk.harness.ts。
//   断り：409 E-LIM-004 と href（管理者 /settings/llm?from=quota・ほか /account/ai-link?from=quota）。AI を呼ばず、行も仕事も積まない。
//   見るのは自分の PC が無い人だけ（自分のサブスクで動く人は、会社の枠に関わらず止めない）。
//   会社の AI の道・使用量・プランの上限は DB に直に置く（上限の置き場は plan_versions.quotas の行 llm_managed・万・K-2025）。
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withTenant } from "@kaname/db/context";
import { quietWrite } from "../fixture.js";
import { jstDay } from "../../jst-clock.js";
import { setupTalk, type Person, type World } from "./talk.harness.js";

const h = setupTalk(
  ["talk-say", "ticket-talk", "draft-talk", "clone-room", "delegate"],
  ["sendConversationMessage", "sendTicketAgentMessage", "sendDraftMessage", "delegateTicket", "getMyClone"],
);

const MAN = 10_000;
const CODE = "E-LIM-004";
const ADMIN_HREF = "/settings/llm?from=quota";
const MEMBER_HREF = "/account/ai-link?from=quota";
const plans: string[] = [];
const q = (sql: string, p: unknown[] = []) => h.f.admin.query<Record<string, unknown>>(sql, p);

afterAll(async () => {
  await q("delete from subscriptions where plan_id = any($1::uuid[])", [plans]);
  await q("delete from plan_versions where plan_id = any($1::uuid[])", [plans]);
  await q("delete from plans where id = any($1::uuid[])", [plans]);
});

interface Setup {
  /** 動かす道・PC が閉じているときの道（台帳の key・null は決めていない） */
  route?: string | null;
  offline?: string | null;
  /** 今月の使用量（トークン） */
  tokens?: number;
  /** プランの上限（万）。null は上限の無いプラン */
  limitMan?: number | null;
}
/** 会社の AI の道・上限・使用量を置く。既定は「運営の AI で動く会社が、上限 1 万をちょうど使い切った」 */
async function company(w: World, o: Setup = {}) {
  const man = o.limitMan === undefined ? 1 : o.limitMan;
  const key = `k2042-${randomUUID().slice(0, 8)}`;
  const id = (
    await q("insert into plans (key, name, price_monthly, limits) values ($1, $1, 0, '{}'::jsonb) returning id", [key])
  ).rows[0]!["id"] as string;
  plans.push(id);
  const quotas = man === null ? [] : [{ key: "llm_managed", label: "上限", amount: man, unit: "万", note: "" }];
  await q("insert into plan_versions (plan_id, version, quotas) values ($1, 1, $2::jsonb)", [
    id,
    JSON.stringify(quotas),
  ]);
  await q("update subscriptions set ended_at = now() where tenant_id = $1 and ended_at is null", [w.tenantId]);
  await q("insert into subscriptions (tenant_id, plan_id, started_at) values ($1, $2, now())", [w.tenantId, id]);
  await q("update llm_routes set deleted_at = now() where tenant_id = $1 and deleted_at is null", [w.tenantId]);
  await q(
    "insert into llm_routes (tenant_id, default_kind_id, offline_kind_id, managed_allowed_at) values ($1, $2, $3, now())",
    [w.tenantId, o.route === undefined ? "managed" : o.route, o.offline ?? null],
  );
  await q("delete from usage_meters where tenant_id = $1 and meter_key like 'llm.managed.%'", [w.tenantId]);
  await q(
    "insert into usage_meters (tenant_id, meter_key, period_start, value) values ($1, 'llm.managed.anthropic.tokens', $2::date, $3)",
    [w.tenantId, `${jstDay().slice(0, 7)}-01`, o.tokens ?? MAN],
  );
}
/** 会社に入れる（役割の束の引き金は通さない＝権限は土台が決めたまま） */
const joinAs = (p: Person, role: "admin" | "member") =>
  quietWrite(
    h.f,
    `insert into tenant_memberships (tenant_id, member_id, role, status) values ($1, $2, $3, 'active')
     on conflict (tenant_id, member_id) do update set role = excluded.role, status = 'active'`,
    [p.tenantId, p.id, role],
  );
const post = (who: Person, path: string, body: unknown) => h.call(who, "POST", path, { body });
const DRAFT = { title: "請求書を送る", body: "11 月分", checks: [] };
/** 4 つの口。どれも「自分の AI を動かす」所 */
async function gates(w: World): Promise<{ name: string; noPc: string; run: (p: Person) => Promise<Response> }[]> {
  const clone = await h.conversation(w, w.me);
  const draft = await h.conversation(w, w.me, { kind: "draft" });
  const t = await h.ticket(w);
  return [
    {
      name: "分身との会話",
      noPc: "E-TALK-010",
      run: (p) => post(p, `/conversations/${clone}/messages`, { text: "a" }),
    },
    {
      name: "チケットの会話",
      noPc: "E-TALK-050",
      run: (p) => post(p, `/tickets/${t.id}/agent-session/messages`, { text: "a" }),
    },
    {
      name: "作る画面の会話",
      noPc: "E-TALK-060",
      run: (p) => post(p, `/ticket_draft_conversations/${draft}/messages`, { text: "a", draft: DRAFT }),
    },
    {
      name: "AI に任せる",
      noPc: "E-CONN-001",
      run: (p) => post(p, `/tickets/${t.id}/delegate`, { no_spec_reason: "小さな仕事" }),
    },
  ];
}
const shot = (w: World) =>
  Promise.all(
    ["conversations", "messages", "bridge_jobs", "action_runs"].map((t) =>
      h.count(`select count(*) as n from ${t} where tenant_id = $1`, [w.tenantId]),
    ),
  );
const stopOf = (p: Person, role: "member" | "client" = "member") =>
  withTenant(
    h.f.pool,
    { tenantId: p.tenantId, userId: p.id, role },
    async (cl) => (await cl.query<{ v: string | null }>("select app.llm_managed_stop() as v")).rows[0]!.v,
  );

describe("K-2042 運営が用意する AI の枠を使い切った時", () => {
  it("K2042-API-001 4 つの口とも、PC の無い人には 409・E-LIM-004 と、管理者でない人の行き先（自分の AI との連携）を返す。行も仕事も実行も増えない", async () => {
    const w = await h.world("k2042-001");
    await company(w);
    const all = await gates(w);
    const before = await shot(w);
    for (const g of all) {
      const r = await g.run(w.me);
      expect(r.status, `${g.name}：${await r.clone().text()}`).toBe(409);
      expect(await h.json(r), g.name).toMatchObject({ code: CODE, href: MEMBER_HREF });
    }
    expect(await shot(w)).toEqual(before);
  });

  it("K2042-API-002 管理者には、会社の AI の動かし方の道を返す", async () => {
    const w = await h.world("k2042-002");
    await company(w);
    await joinAs(w.me, "admin");
    for (const g of await gates(w)) {
      const r = await g.run(w.me);
      expect(r.status, g.name).toBe(409);
      expect(await h.json(r), g.name).toMatchObject({ code: CODE, href: ADMIN_HREF });
    }
  });

  it("K2042-API-003 自分の PC をつないだ人は、会社の枠を使い切っていても止めない（会話の 3 つの口は 201・任せる口も枠切れとつながりでは断らない）", async () => {
    const w = await h.world("k2042-003");
    await company(w, { tokens: 5 * MAN });
    await joinAs(w.me, "member"); // 任せる口は会社に入っている人の「必ず守る」を読む
    await h.pc(w.me);
    const all = await gates(w);
    for (const g of all.slice(0, 3)) {
      const r = await g.run(w.me);
      expect(r.status, `${g.name}：${await r.clone().text()}`).toBe(201);
    }
    const d = await all[3]!.run(w.me);
    expect(d.status, await d.clone().text()).not.toBe(409);
  });

  it("K2042-API-004 境：上限の 1 つ手前は今までの断り（PC をつなぐ）・ちょうどで枠切れ・上限の無いプランは止めない", async () => {
    const w = await h.world("k2042-004");
    const all = await gates(w);
    for (const o of [{ tokens: MAN - 1 }, { tokens: 900 * MAN, limitMan: null }] satisfies Setup[]) {
      await company(w, o);
      for (const g of all) {
        const r = await g.run(w.me);
        expect(r.status, g.name).toBe(409);
        expect((await h.json(r))["code"], `${g.name} ${JSON.stringify(o)}`).toBe(g.noPc);
      }
    }
    await company(w, { tokens: MAN });
    expect((await h.json(await all[0]!.run(w.me)))["code"]).toBe(CODE);
  });

  it("K2042-API-005 会社の道：動かす道が運営か、各自の側で「PC が閉じているとき」が運営の時だけ。会社の API キー・各自の PC だけ・決めていない会社では今までの断り", async () => {
    const w = await h.world("k2042-005");
    const [talk] = await gates(w);
    const cases: [Setup, string][] = [
      [{ route: "bridge", offline: "managed" }, CODE],
      [{ route: null, offline: "managed" }, CODE],
      [{ route: "bridge", offline: "wait" }, talk!.noPc],
      [{ route: "byok", offline: "managed" }, talk!.noPc],
      [{ route: null, offline: null }, talk!.noPc],
    ];
    for (const [o, code] of cases) {
      await company(w, o);
      expect((await h.json(await talk!.run(w.me)))["code"], JSON.stringify(o)).toBe(code);
    }
  });

  it("K2042-API-006 別の会社の使用量・先月の使用量では止めない", async () => {
    const w = await h.world("k2042-006");
    const rival = await h.world("k2042-006b");
    await company(rival, { tokens: 9 * MAN });
    await company(w, { tokens: 0 });
    await q(
      "insert into usage_meters (tenant_id, meter_key, period_start, value) values ($1, 'llm.managed.anthropic.tokens', ($2::date - interval '1 month')::date, $3)",
      [w.tenantId, `${jstDay().slice(0, 7)}-01`, 9 * MAN],
    );
    const [talk] = await gates(w);
    expect((await h.json(await talk!.run(w.me)))["code"]).toBe(talk!.noPc);
  });

  it("K2042-API-007 分身の頭（getMyClone）：PC が無く枠切れの時だけ pc.managed_over が true。PC をつなぐと鍵ごと無い・枠の内側でも無い", async () => {
    const w = await h.world("k2042-007");
    const pcOf = async () =>
      ((await h.json(await h.call(w.me, "GET", "/clones/me"))).data as { pc: Record<string, unknown> }).pc;
    await company(w, { tokens: MAN - 1 });
    expect(await pcOf()).toEqual({ state: "none", label: null });
    await company(w);
    expect(await pcOf()).toEqual({ state: "none", label: null, managed_over: true });
    await h.pc(w.me);
    const live = await pcOf();
    expect(live["state"]).toBe("live");
    expect(Object.keys(live)).not.toContain("managed_over");
  });

  it("K2042-API-008 DB の関数の守り：public からは呼べない・取引先の人の役では null・台帳の運営の行は「上限に届くと止まります」", async () => {
    const w = await h.world("k2042-008");
    await company(w);
    expect(await stopOf(w.me)).toBe("member");
    expect(await stopOf(w.me, "client")).toBeNull();
    const f = (
      await q(
        `select p.prosecdef as d, has_function_privilege('kaname_app', p.oid, 'execute') as app,
                exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as pub
           from pg_proc p where p.oid = 'app.llm_managed_stop()'::regprocedure`,
      )
    ).rows[0];
    expect(f).toEqual({ d: true, app: true, pub: false });
    const note = (await q("select note from llm_route_kinds where key = 'managed'")).rows[0]!["note"];
    expect(note).toBe("運営のキーで動きます。プランの上限まで使えます。上限に届くと止まります。");
  });
});
