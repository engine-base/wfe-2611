// K-1959「80% を超えたら知らせる・いつも使う PC」の口と DB の試験（本物の DB・本物の PC の印の解決）。
//   行 ID（K1959-API-…）は 11_tickets/K-1959.md の表と 1 対 1。
//   updateMyUsage  PATCH /me/usage { notify_at_percent?, primary_device_id? } → 200 { data: { notify_at_percent, primary_device_id } }
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { makeFixture, nextIp, type Fixture, type Person } from "../fixture.js";
import { leafHooks } from "./leaf-hooks.js";

type Row = Record<string, unknown>;
let f: Fixture;
let T1: { tenantId: string; rootScope: string };
let T2: { tenantId: string; rootScope: string };

const json = async (r: Response) => (await r.json()) as Row & { data?: Row };
const dev = (token: string) => ({ "x-bridge-session": token });
const newPerson = (o: Parameters<Fixture["person"]>[2] = {}) => f.person(T1.tenantId, T1.rootScope, o);
/** PC を 1 台つなぐ。live なら生きている知らせも届いた形にする */
const connect = async (p: Person, label: string, live = true) => {
  const c = await f.req("POST", "/bridge/pairing-codes", { body: {}, headers: p.auth });
  expect(c.status, await c.clone().text()).toBe(201);
  const code = ((await json(c)).data as { code: string }).code;
  const r = await f.req("POST", "/bridge/claim", { body: { code, device_label: label }, ip: nextIp() });
  expect(r.status, await r.clone().text()).toBe(201);
  const d = (await json(r)).data as { device_token: string; device_id: string };
  if (live) await wake(d.device_id);
  return d;
};
const wake = (id: string) =>
  f.admin.query("update sessions set alive_at = coalesce(alive_at, now()), last_seen_at = now() where id = $1", [id]);
const sleep = (id: string) =>
  f.admin.query(
    "update sessions set alive_at = now() - interval '1 hour', last_seen_at = now() - interval '10 minutes' where id = $1",
    [id],
  );
const set = (headers: Record<string, string>, body: unknown) => f.req("PATCH", "/me/usage", { body, headers });
const setOk = async (p: Person, body: unknown) => {
  const r = await set(p.auth, body);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await json(r)).data!;
};
const notifyAt = async (p: Person) =>
  ((await json(await f.req("GET", "/me/usage", { headers: p.auth }))).data as Row)["notify_at_percent"];
/** 一覧の札：id → always_use */
const always = async (p: Person) => {
  const r = await f.req("GET", "/bridge/devices", { headers: p.auth });
  return Object.fromEntries(((await json(r)).data as unknown as Row[]).map((x) => [String(x["id"]), x["always_use"]]));
};
const queue = async (p: Person, kind = "chat") =>
  (
    await f.admin.query<{ id: string }>(
      `insert into bridge_jobs (tenant_id, member_id, state_id, prompt, kind, created_by)
       values ($1, $2, 'queued', '宛先の無い仕事', $3, $2) returning id`,
      [p.tenantId, p.id, kind],
    )
  ).rows[0]!.id;
/** その PC が仕事を取る。protocol は Bridge の約束の版（K-2017 から、取る関数は版を受け取る） */
const take = async (sessionId: string, protocol = 7) =>
  (
    await f.admin.query<{ id: string }>("select job_id as id from app.bridge_take_job_inner($1, false, $2)", [
      sessionId,
      protocol,
    ])
  ).rows[0]?.id ?? null;
/** Bridge が届ける枠の知らせ（limit）を 1 つ */
const limit = async (p: Person, sessionId: string, window: string, utilization: number, resetsAt: number) => {
  const job = await queue(p);
  await f.admin.query(
    "update bridge_jobs set state_id = 'running', started_at = now(), taken_session_id = $2 where id = $1",
    [job, sessionId],
  );
  const r = await f.admin.query<{ ok: boolean }>("select app.bridge_progress($1, $2, 1, 'limit', $3::jsonb) as ok", [
    sessionId,
    job,
    JSON.stringify({ windows: [{ window, utilization, resets_at: resetsAt }] }),
  ]);
  expect(r.rows[0]!.ok).toBe(true);
};
const notes = async (p: Person) =>
  (
    await f.admin.query<{ payload: Row }>(
      "select payload from notifications where member_id = $1 and event_kind_id = 'usage.near' order by created_at",
      [p.id],
    )
  ).rows.map((x) => x.payload);
const ticket = async (p: Person) =>
  (
    await f.admin.query<{ id: string }>(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by)
       values ($1, $2, '', (select id from ticket_kinds where tenant_id = $1 order by created_at, id limit 1),
               (select id from ticket_stages where tenant_id = $1 and key = 'doing'), '請求書を送る', $3, $3) returning id`,
      [T1.tenantId, T1.rootScope, p.id],
    )
  ).rows[0]!.id;
const inHours = (h: number) => Math.floor(Date.now() / 1000) + h * 3600;

beforeAll(async () => {
  f = await makeFixture();
  leafHooks(f, ["my-usage"]);
  T1 = await f.company("K1959 の会社 1");
  T2 = await f.company("K1959 の会社 2");
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("K-1959 PC と使った量の設定", () => {
  it("K1959-API-001 知らせる割合：初めは 80。90 に変える・null で切る。答えの鍵は 2 つ・読む口も同じ値", async () => {
    const p = await newPerson();
    expect(await notifyAt(p)).toBe(80);
    expect(await setOk(p, { notify_at_percent: 90 })).toEqual({ notify_at_percent: 90, primary_device_id: null });
    expect(await notifyAt(p)).toBe(90);
    expect(await setOk(p, { notify_at_percent: null })).toEqual({ notify_at_percent: null, primary_device_id: null });
    expect(await notifyAt(p)).toBeNull();
  });

  it("K1959-API-002 いつも使う PC：1 台だけならその PC に印。2 台なら選ぶまで印なし・選んだ 1 台だけ・送らない欄は変わらない・null で外す・外した PC の印は消える", async () => {
    const p = await newPerson();
    const a = await connect(p, "PC A");
    expect(await always(p)).toEqual({ [a.device_id]: true });
    const b = await connect(p, "PC B");
    expect(await always(p)).toEqual({ [a.device_id]: false, [b.device_id]: false });
    await setOk(p, { notify_at_percent: 70 });
    expect(await setOk(p, { primary_device_id: b.device_id })).toEqual({
      notify_at_percent: 70,
      primary_device_id: b.device_id,
    });
    expect(await always(p)).toEqual({ [a.device_id]: false, [b.device_id]: true });
    await setOk(p, { primary_device_id: null });
    expect(await always(p)).toEqual({ [a.device_id]: false, [b.device_id]: false });
    await setOk(p, { primary_device_id: b.device_id });
    await f.admin.query("update sessions set revoked_at = now() where id = $1", [b.device_id]);
    expect(await always(p)).toEqual({ [a.device_id]: true });
    expect(await notifyAt(p)).toBe(70);
  });

  it("K1959-API-003 守り：ほかの人の PC・別の会社の人の PC・外した PC・無い PC はどれも 404。一緒に送った割合も変わらない", async () => {
    const p = await newPerson();
    const other = await connect(await newPerson(), "ほかの人の PC");
    const far = await connect(await f.person(T2.tenantId, T2.rootScope, {}), "別の会社の PC");
    const gone = await connect(p, "外した PC");
    await f.admin.query("update sessions set revoked_at = now() where id = $1", [gone.device_id]);
    for (const id of [other.device_id, far.device_id, gone.device_id, randomUUID()]) {
      const r = await set(p.auth, { primary_device_id: id, notify_at_percent: 55 });
      expect(r.status).toBe(404);
      expect((await json(r))["code"]).toBe("NOT_FOUND");
    }
    expect(await notifyAt(p)).toBe(80);
  });

  it("K1959-API-004 入力：空の体・0・101・小数・字・uuid でない id・知らない欄は 422 で何も変わらない。境目の 1 と 100 は 200", async () => {
    const p = await newPerson();
    for (const body of [
      {},
      { notify_at_percent: 0 },
      { notify_at_percent: 101 },
      { notify_at_percent: 80.5 },
      { notify_at_percent: "abc" },
      { primary_device_id: "not-a-uuid" },
      { notify_at_percent: 60, on_exhausted: "stop" },
    ]) {
      const r = await set(p.auth, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    expect(await notifyAt(p)).toBe(80);
    expect((await setOk(p, { notify_at_percent: 1 }))["notify_at_percent"]).toBe(1);
    expect((await setOk(p, { notify_at_percent: 100 }))["notify_at_percent"]).toBe(100);
  });

  it("K1959-API-005 入口：ログインなしは 401。閲覧のみの人も自分の設定は変えられ、ほかの人の設定は変わらない", async () => {
    expect((await set({}, { notify_at_percent: 50 })).status).toBe(401);
    const v = await newPerson({ ticketAbility: "view" });
    const p = await newPerson();
    await setOk(v, { notify_at_percent: 50 });
    expect(await notifyAt(v)).toBe(50);
    expect(await notifyAt(p)).toBe(80);
  });

  it("K1959-API-006 失敗：DB が落ちたら 503・E-PAGE-003", async () => {
    const { myUsageFeature } = await import("../../../src/features/F3/usage/index.js");
    const broken = { query: () => Promise.reject(new Error("落ちた")) };
    const r = await myUsageFeature({ appPool: broken as never }).update({
      ctx: { userId: randomUUID() },
      input: { notify_at_percent: 70 },
    } as never);
    expect(r?.status).toBe(503);
    expect((r?.body as Row)["code"]).toBe("E-PAGE-003");
  });

  it("K1959-API-007 知らせ：79% では出ない・80% で 1 回・同じ枠の 85% では増えない・次の枠（戻る時刻が違う）でまた 1 回・週の枠は別に数える", async () => {
    const p = await newPerson();
    const a = await connect(p, "PC A");
    const r1 = inHours(2);
    await limit(p, a.device_id, "five_hour", 0.79, r1);
    expect(await notes(p)).toHaveLength(0);
    await limit(p, a.device_id, "five_hour", 0.8, r1);
    await limit(p, a.device_id, "five_hour", 0.85, r1);
    expect(await notes(p)).toHaveLength(1);
    expect((await notes(p))[0]).toMatchObject({ window: "five_hour", percent: 80, notify_at_percent: 80 });
    await limit(p, a.device_id, "five_hour", 0.9, r1 + 5 * 3600);
    await limit(p, a.device_id, "week", 0.95, inHours(100));
    expect((await notes(p)).map((x) => x["window"])).toEqual(["five_hour", "five_hour", "week"]);
  });

  it("K1959-API-008 知らせの設定：切った人には 99% でも出ない。90 にした人は 85% で出ず 90% で出る。戻る時刻を過ぎた報告では出ない", async () => {
    const off = await newPerson();
    const a = await connect(off, "PC A");
    await setOk(off, { notify_at_percent: null });
    await limit(off, a.device_id, "five_hour", 0.99, inHours(2));
    expect(await notes(off)).toHaveLength(0);
    const p = await newPerson();
    const b = await connect(p, "PC B");
    await setOk(p, { notify_at_percent: 90 });
    await limit(p, b.device_id, "five_hour", 0.95, inHours(-1));
    await limit(p, b.device_id, "five_hour", 0.85, inHours(2));
    expect(await notes(p)).toHaveLength(0);
    await limit(p, b.device_id, "five_hour", 0.9, inHours(2));
    expect(await notes(p)).toHaveLength(1);
  });

  it("K1959-API-009 仕事の配り先：いつも使う PC が生きている間、宛先の無い仕事はほかの PC に渡らず、その PC に渡る。選んでいない人は今までどおり", async () => {
    const p = await newPerson();
    const a = await connect(p, "PC A");
    const b = await connect(p, "PC B");
    const j1 = await queue(p);
    expect(await take(b.device_id)).toBe(j1);
    await f.admin.query("update bridge_jobs set state_id = 'done' where id = $1", [j1]);
    await setOk(p, { primary_device_id: a.device_id });
    const j2 = await queue(p);
    expect(await take(b.device_id)).toBeNull();
    expect(await take(a.device_id)).toBe(j2);
  });

  it("K1959-API-010 いつも使う PC が閉じている：ふつうの仕事はほかの PC が受け取る。承認の後の実行はほかの PC に渡らず、開いたらその PC が受け取る", async () => {
    const p = await newPerson();
    const a = await connect(p, "PC A");
    const b = await connect(p, "PC B");
    await setOk(p, { primary_device_id: a.device_id });
    await sleep(a.device_id);
    const j1 = await queue(p);
    expect(await take(b.device_id)).toBe(j1);
    await f.admin.query("update bridge_jobs set state_id = 'done' where id = $1", [j1]);
    // 承認の後の実行：24 時間の内に許された承認と、消していないチケットに結ぶ
    const t = await ticket(p);
    const ap = (
      await f.admin.query<{ id: string }>(
        `insert into approvals (tenant_id, scope_id, ticket_id, decision, decided_at, created_by)
         select tenant_id, scope_id, id, 'approve', now(), $2 from tickets where id = $1 returning id`,
        [t, p.id],
      )
    ).rows[0]!.id;
    const j2 = await queue(p);
    await f.admin.query(
      `insert into action_runs (tenant_id, scope_id, ticket_id, approval_id, bridge_job_id, phase, status_id, created_by)
       select tenant_id, scope_id, id, $2, $3, 'execute', 'queued', $4 from tickets where id = $1`,
      [t, ap, j2, p.id],
    );
    expect(await take(b.device_id)).toBeNull();
    await wake(a.device_id);
    expect(await take(a.device_id)).toBe(j2);
  });

  it("K1959-API-011 いつも使う PC が生きているが版が古い（6）：新しい種類の仕事は版 7 のほかの PC が受け取る。前からの種類の仕事はほかの PC に渡らず、いつも使う PC が受け取る。版 7 になったら、新しい種類もその PC だけが受け取る", async () => {
    const p = await newPerson();
    const a = await connect(p, "PC A");
    const b = await connect(p, "PC B");
    await setOk(p, { primary_device_id: a.device_id });
    const protocolOf = (id: string, v: number) =>
      f.admin.query("update sessions set bridge_protocol = $2 where id = $1", [id, v]);
    await protocolOf(a.device_id, 6);
    await protocolOf(b.device_id, 7);
    const fresh = await queue(p, "ledger_ai");
    const old = await queue(p);
    expect(await take(b.device_id, 7)).toBe(fresh);
    expect(await take(b.device_id, 7)).toBeNull();
    expect(await take(a.device_id, 6)).toBe(old);
    await protocolOf(a.device_id, 7);
    const next = await queue(p, "ledger_ai");
    expect(await take(b.device_id, 7)).toBeNull();
    expect(await take(a.device_id, 7)).toBe(next);
  });
});
