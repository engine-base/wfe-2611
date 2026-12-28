// K-2022「チケットのくり返しを決める・止める・やめる」の口の単体の試験（口と DB・本物の Postgres）。道具は ticket-repeat.harness.ts。
// テストの名前の頭の行 ID（K2022-API-…）は 11_tickets/K-2022.md の行の表に 1 対 1 で結ぶ。回を作る関数の試験は ticket-repeat-fire.test.ts。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { BARE, bareKeys, setupSpecs, type Person, type World } from "./test-spec.harness.js";
import {
  ORIGIN_KEYS,
  REPEAT_HOOKS,
  REPEAT_KEYS,
  REPEAT_OPS,
  ROW_KEYS,
  dailyBody,
  fieldsOf,
  jstYmd,
  repeatKit,
} from "./ticket-repeat.harness.js";

const h = setupSpecs(REPEAT_HOOKS);
const k = repeatKit(h);

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）

/** DB の関数 app.ticket_repeat_next を直に呼ぶ（決まりと「今」→ 次の回。日本時間の字か null） */
async function nextOf(rule: Record<string, unknown>, after: string, rest: string[] = []): Promise<string | null> {
  const r = await h.f.admin.query<{ t: string | null }>(
    `select to_char(app.ticket_repeat_next($1::jsonb, $2::timestamptz, $3::date[]) at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI') as t`,
    [JSON.stringify(rule), after, rest],
  );
  return r.rows[0]!.t;
}
const jst = (ymd: string, time: string): string => `${ymd}T${time}:00+09:00`;

beforeAll(async () => {
  w = await h.world("K2022 会社 A");
  wb = await h.world("K2022 会社 B");
  for (const op of REPEAT_OPS) h.limit(op, 100_000);
}, 60_000);

describe("K-2022 チケットのくり返し（読む・決める・止める・一覧）", () => {
  it("K2022-API-001 決めた事が無いチケットを読む：200・鍵はちょうど 25・既定の値（くり返さない・毎日 09:00・明日から・終わりなし）・version 0・表に行は増えない", async () => {
    const t = await h.ticket(w, { title: "発注ナビの新着を台帳に入れる" });
    const before = await k.ruleCount(w);
    const r = await k.get(w.writer, t.id);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await k.dataOf(r);
    expect(Object.keys(d).sort()).toEqual(REPEAT_KEYS);
    expect(d).toMatchObject({
      ticket_id: t.id,
      number: t.number,
      title: "発注ナビの新着を台帳に入れる",
      on: false,
      paused: false,
      unit: "daily",
      weekdays: [1],
      month_day: "1",
      interval_n: 3,
      interval_unit: "day",
      time: "09:00",
      until_on: null,
      holiday: "run",
      next_kind: "off",
      next_run_at: null,
      runner_name: null,
      version: 0,
      can_edit: true,
      origin: null,
      runs: [],
      rest_days: [],
      skill: null,
    });
    expect([jstYmd(1), jstYmd(2)]).toContain(d.from_on); // 日付の変わり目をまたいでも落ちない
    expect(d.now_ymd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(d.now_time).toMatch(/^\d{2}:\d{2}$/);
    expect(await k.ruleCount(w)).toBe(before);
  });

  it("K2022-API-002 毎日 06:00 を入れる：200・on true・version 1・next_kind at・next_run_at は DB の関数の答えと同じで今より後・動かす人は入れた人・表 1 行・証跡 1・やり取り 0 行・読み直しも同じ", async () => {
    const t = await h.ticket(w);
    const r = await k.put(w.writer, t.id, dailyBody(0));
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await k.dataOf(r);
    expect(Object.keys(d).sort()).toEqual(REPEAT_KEYS);
    expect(d).toMatchObject({ on: true, paused: false, unit: "daily", time: "06:00", version: 1, next_kind: "at" });
    expect(d.runner_name).toBe(await h.name(w.writer));
    expect(Date.parse(d.next_run_at!)).toBeGreaterThan(Date.now());
    const row = await k.rule(t.id);
    expect(row).toMatchObject({ enabled: true, paused: false, run_time: "06:00", runner_member_id: w.writer.id });
    expect(row!.next_run_at!.toISOString()).toBe(new Date(d.next_run_at!).toISOString());
    // 次の回は 06:00（日本時間）ちょうど
    expect(new Date(Date.parse(d.next_run_at!) + 9 * 3_600_000).toISOString().slice(11, 16)).toBe("06:00");
    expect(await k.audits(w, "set", t.id)).toBe(1);
    expect((await h.messages(t.id)).length).toBe(0);
    const again = await k.read(w.writer, t.id);
    expect({ ...again, now_time: "" }).toEqual({ ...d, now_time: "" });
  });

  it("K2022-API-003 直す → 切る → 読む：version が上がり、切ると next_kind off・next_run_at null で決め（毎週 月水金・いつまで）は残る。決めた事が無いチケットに on false は 200・version 0・行は増えない", async () => {
    const t = await h.ticket(w);
    await k.set(w.writer, t.id, dailyBody(0));
    const until = jstYmd(90);
    const weekly = await k.set(
      w.writer,
      t.id,
      dailyBody(1, { unit: "weekly", weekdays: [5, 1, 3], time: "09:00", until_on: until, holiday: "next" }),
    );
    expect(weekly).toMatchObject({ version: 2, unit: "weekly", weekdays: [1, 3, 5], until_on: until, holiday: "next" });
    const off = await k.set(w.writer, t.id, { on: false, version: 2 });
    expect(off).toMatchObject({
      on: false,
      version: 3,
      next_kind: "off",
      next_run_at: null,
      unit: "weekly",
      weekdays: [1, 3, 5],
      until_on: until,
      time: "09:00",
    });
    expect(await k.rule(t.id)).toMatchObject({ enabled: false, next_run_at: null, version: 3 });

    const fresh = await h.ticket(w);
    const before = await k.ruleCount(w);
    const noop = await k.set(w.writer, fresh.id, { on: false, version: 0 });
    expect(noop).toMatchObject({ on: false, version: 0 });
    expect(await k.ruleCount(w)).toBe(before);
  });

  it("K2022-API-004 入力の形：欠け・値域の外・組み合わせの誤り・知らない欄・:id が uuid でない は 422（欄つき）。表の行も証跡も変わらない", async () => {
    const t = await h.ticket(w);
    const ok = dailyBody(0);
    const without = (key: string): Record<string, unknown> =>
      Object.fromEntries(Object.entries(ok).filter(([x]) => x !== key));
    const bad: [string, string, unknown][] = [
      ["on 無し", "on", without("on")],
      ["version 無し", "version", without("version")],
      ["version -1", "version", { ...ok, version: -1 }],
      ["知らない unit", "unit", { ...ok, unit: "yearly" }],
      ["unit 無し", "unit", without("unit")],
      ["weekly で weekdays が空", "weekdays", { ...ok, unit: "weekly", weekdays: [] }],
      ["weekly で weekdays 無し", "weekdays", { ...ok, unit: "weekly" }],
      ["weekdays に 7", "weekdays", { ...ok, unit: "weekly", weekdays: [1, 7] }],
      ["weekdays が重なる", "weekdays", { ...ok, unit: "weekly", weekdays: [1, 1] }],
      ["month_day 0", "month_day", { ...ok, unit: "monthly", month_day: "0" }],
      ["month_day 32", "month_day", { ...ok, unit: "monthly", month_day: "32" }],
      ["monthly で month_day 無し", "month_day", { ...ok, unit: "monthly" }],
      ["interval_n 0", "interval_n", { ...ok, unit: "interval", interval_n: 0, interval_unit: "day" }],
      ["interval_n 366", "interval_n", { ...ok, unit: "interval", interval_n: 366, interval_unit: "day" }],
      ["week の 53", "interval_n", { ...ok, unit: "interval", interval_n: 53, interval_unit: "week" }],
      ["interval で interval_n 無し", "interval_n", { ...ok, unit: "interval", interval_unit: "day" }],
      ["time 25:00", "time", { ...ok, time: "25:00" }],
      ["time 6:00（2 桁でない）", "time", { ...ok, time: "6:00" }],
      ["from_on 2026-02-30", "from_on", { ...ok, from_on: "2026-02-30" }],
      ["from_on 無し", "from_on", without("from_on")],
      ["until_on が from_on より前", "until_on", { ...ok, from_on: "2026-12-10", until_on: "2026-12-09" }],
      ["知らない holiday", "holiday", { ...ok, holiday: "shift" }],
    ];
    for (const [label, field, body] of bad) {
      const r = await k.put(w.writer, t.id, body);
      expect(r.status, label).toBe(422);
      expect(
        fieldsOf(await h.json(r)).some((f) => f.startsWith(field)),
        label,
      ).toBe(true);
    }
    expect((await k.put(w.writer, t.id, { ...ok, skill: "ledger" })).status).toBe(422);
    expect((await k.put(w.writer, "not-a-uuid", ok)).status).toBe(422);
    expect((await k.get(w.writer, "not-a-uuid")).status).toBe(422);
    for (const body of [{}, { paused: true }, { version: 1 }, { paused: "yes", version: 1 }, { paused: true, version: 1, x: 1 }])
      expect((await k.pause(w.writer, t.id, body)).status, JSON.stringify(body)).toBe(422);
    expect(await k.rule(t.id)).toBeUndefined();
    expect(await k.audits(w, "set", t.id)).toBe(0);
  });

  it("K2022-API-005 人ごと：読むだけの人は GET 200（can_edit false）・PUT と pause は 403／見えない人・別の会社・無い id・消されたチケットは 404（error と code だけ）／ログインなしは 401。表の行も証跡も変わらない", async () => {
    const t = await h.ticket(w);
    await k.set(w.writer, t.id, dailyBody(0));
    const body = dailyBody(1, { time: "07:00" });
    const stop = { paused: true, version: 1 };

    const seen = await k.get(w.viewer, t.id);
    expect(seen.status).toBe(200);
    expect(await k.dataOf(seen)).toMatchObject({ can_edit: false, on: true, version: 1 });
    expect((await k.put(w.viewer, t.id, body)).status).toBe(403);
    expect((await k.pause(w.viewer, t.id, stop)).status).toBe(403);

    const hidden: [string, Person, string][] = [
      ["見えない人", w.stranger, t.id],
      ["別の会社の人", wb.writer, t.id],
      ["無い id", w.writer, randomUUID()],
    ];
    for (const [label, who, id] of hidden) {
      for (const r of [await k.get(who, id), await k.put(who, id, body), await k.pause(who, id, stop)]) {
        expect(r.status, label).toBe(404);
        expect(bareKeys(await h.json(r)), label).toEqual(BARE);
      }
    }
    for (const r of [await k.get(null, t.id), await k.put(null, t.id, body), await k.pause(null, t.id, stop)])
      expect(r.status).toBe(401);
    expect((await k.list(null)).status).toBe(401);

    const removed = await h.ticket(w);
    await k.set(w.writer, removed.id, dailyBody(0));
    await h.removeTicket(removed.id);
    expect((await k.get(w.writer, removed.id)).status).toBe(404);
    expect((await k.put(w.writer, removed.id, body)).status).toBe(404);
    expect((await k.pause(w.writer, removed.id, stop)).status).toBe(404);

    expect(await k.rule(t.id)).toMatchObject({ run_time: "06:00", paused: false, version: 1 });
    expect(await k.audits(w, "set", t.id)).toBe(1);
    expect(await k.audits(w, "pause", t.id)).toBe(0);
  });

  it("K2022-API-006 完了したチケット：on true は 409 E-RPT-001（error と code だけ）で行は増えない。くり返していたチケットを完了にした後の on false は 200 で切れる。GET は 200", async () => {
    const done = await h.ticket(w);
    await h.finish(done.id);
    const r = await k.put(w.writer, done.id, dailyBody(0));
    expect(r.status).toBe(409);
    const j = await h.json(r);
    expect(j["code"]).toBe("E-RPT-001");
    expect(bareKeys(j)).toEqual(BARE);
    expect(await k.rule(done.id)).toBeUndefined();
    expect((await k.get(w.writer, done.id)).status).toBe(200);

    const was = await h.ticket(w);
    await k.set(w.writer, was.id, dailyBody(0));
    await h.finish(was.id);
    expect((await k.put(w.writer, was.id, dailyBody(1, { time: "07:00" }))).status).toBe(409);
    const off = await k.set(w.writer, was.id, { on: false, version: 1 });
    expect(off).toMatchObject({ on: false, version: 2, next_kind: "off" });
  });

  it("K2022-API-007 版のずれ：古い version は 409 E-RPT-002 で決まりは変わらない。同じ version の 2 本同時は 200 が 1 つ・409 E-RPT-002 が 1 つで version は 1 だけ上がる", async () => {
    const t = await h.ticket(w);
    await k.set(w.writer, t.id, dailyBody(0));
    const stale = await k.put(w.writer, t.id, dailyBody(0, { time: "07:00" }));
    expect(stale.status).toBe(409);
    const j = await h.json(stale);
    expect(j["code"]).toBe("E-RPT-002");
    expect(bareKeys(j)).toEqual(BARE);
    expect(await k.rule(t.id)).toMatchObject({ run_time: "06:00", version: 1 });

    const [a, b] = await Promise.all([
      k.put(w.writer, t.id, dailyBody(1, { time: "08:00" })),
      k.put(w.writer, t.id, dailyBody(1, { time: "10:00" })),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const lost = a.status === 409 ? a : b;
    expect((await h.json(lost))["code"]).toBe("E-RPT-002");
    const row = await k.rule(t.id);
    expect(row!.version).toBe(2);
    expect(["08:00", "10:00"]).toContain(row!.run_time);
    expect(await k.audits(w, "set", t.id)).toBe(2);
  });

  it("K2022-API-008 止める・再開：止めると paused true・next_kind paused・next_run_at null・version＋1・証跡 1。もう一度止めても同じ形で version も証跡も増えない。再開で next_kind at。古い version は 409 E-RPT-002。くり返していないチケットは 409 E-RPT-004", async () => {
    const t = await h.ticket(w);
    await k.set(w.writer, t.id, dailyBody(0));
    const r = await k.pause(w.writer, t.id, { paused: true, version: 1 });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await k.dataOf(r);
    expect(Object.keys(d).sort()).toEqual(REPEAT_KEYS);
    expect(d).toMatchObject({ on: true, paused: true, next_kind: "paused", next_run_at: null, version: 2 });
    expect(await k.rule(t.id)).toMatchObject({ enabled: true, paused: true, next_run_at: null, version: 2 });
    expect(await k.audits(w, "pause", t.id)).toBe(1);

    const same = await k.pause(w.writer, t.id, { paused: true, version: 2 });
    expect(same.status).toBe(200);
    expect(await k.dataOf(same)).toMatchObject({ paused: true, version: 2 });
    expect(await k.audits(w, "pause", t.id)).toBe(1);

    const stale = await k.pause(w.writer, t.id, { paused: false, version: 1 });
    expect(stale.status).toBe(409);
    expect((await h.json(stale))["code"]).toBe("E-RPT-002");

    const back = await k.dataOf(await k.pause(w.writer, t.id, { paused: false, version: 2 }));
    expect(back).toMatchObject({ paused: false, next_kind: "at", version: 3 });
    expect(Date.parse(back.next_run_at!)).toBeGreaterThan(Date.now());
    expect(await k.audits(w, "pause", t.id)).toBe(2);

    const never = await h.ticket(w);
    const none = await k.pause(w.writer, never.id, { paused: true, version: 0 });
    expect(none.status).toBe(409);
    const j = await h.json(none);
    expect(j["code"]).toBe("E-RPT-004");
    expect(bareKeys(j)).toEqual(BARE);
    await k.set(w.writer, t.id, { on: false, version: 3 });
    const off = await k.pause(w.writer, t.id, { paused: true, version: 4 });
    expect(off.status).toBe(409);
    expect((await h.json(off))["code"]).toBe("E-RPT-004");
  });

  it("K2022-API-009 動いた回のチケット：GET は origin（鍵はちょうど 6）に元の ticket_id・number・title・slot_at、結果がまだ無いので result と report は null。on true は 409 E-RPT-003 で行は増えない", async () => {
    const t = await h.ticket(w, { title: "入金を照合して台帳に書く" });
    await k.midnight(w.writer, t.id);
    await k.due(t.id);
    expect((await k.fire(w.writer)).ok).toBe(true);
    const run = (await k.runTickets(t.id))[0]!;
    const d = await k.read(w.writer, run.id);
    expect(d.origin).toEqual({
      ticket_id: t.id,
      number: t.number,
      title: "入金を照合して台帳に書く",
      slot_at: expect.any(String),
      result: null,
      report: null,
    });
    expect(Object.keys(d.origin!).sort()).toEqual(ORIGIN_KEYS);
    expect(new Date(d.origin!.slot_at).toISOString()).toBe(await k.midnightToday());
    expect(d).toMatchObject({ on: false, version: 0 });
    const r = await k.put(w.writer, run.id, dailyBody(0));
    expect(r.status).toBe(409);
    const j = await h.json(r);
    expect(j["code"]).toBe("E-RPT-003");
    expect(bareKeys(j)).toEqual(BARE);
    expect(await k.rule(run.id)).toBeUndefined();
    expect((await k.read(w.writer, t.id)).origin).toBeNull();
  });

  it("K2022-API-010 証跡を書く所で落ちる：決める・止めるとも 503 E-PAGE-003・表の行は前のまま（1 つの取引）・証跡は増えない", async () => {
    const t = await h.ticket(w);
    const undoSet = await h.breakAudit(w.tenantId, "ticket_repeat.set");
    try {
      const r = await k.put(w.writer, t.id, dailyBody(0));
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undoSet();
    }
    expect(await k.rule(t.id)).toBeUndefined();
    expect(await k.audits(w, "set", t.id)).toBe(0);

    await k.set(w.writer, t.id, dailyBody(0));
    const undoPause = await h.breakAudit(w.tenantId, "ticket_repeat.pause");
    try {
      const r = await k.pause(w.writer, t.id, { paused: true, version: 1 });
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    } finally {
      await undoPause();
    }
    expect(await k.rule(t.id)).toMatchObject({ paused: false, version: 1 });
    expect(await k.audits(w, "pause", t.id)).toBe(0);
  });

  it("K2022-API-011 上限：1 分あたりの上限 2 で 3 回決めると 3 回目は 429・retry_after_sec が数・決まりは 2 回目のまま", async () => {
    const t = await h.ticket(w);
    const me = await h.f.person(w.tenantId, w.rootScope, { name: "数える人 2022", ticketAbility: "edit" });
    h.limit("setTicketRepeat", 2);
    try {
      expect((await k.put(me, t.id, dailyBody(0))).status).toBe(200);
      expect((await k.put(me, t.id, dailyBody(1, { time: "07:00" }))).status).toBe(200);
      const r = await k.put(me, t.id, dailyBody(2, { time: "08:00" }));
      expect(r.status).toBe(429);
      expect(typeof (await h.json(r))["retry_after_sec"]).toBe("number");
    } finally {
      h.limit("setTicketRepeat", 100_000);
    }
    expect(await k.rule(t.id)).toMatchObject({ run_time: "07:00", version: 2 });
  });

  it("K2022-API-012 一覧：見える on の決まりだけ・鍵はちょうど 12・次に動く順で止めている行は最後・meta.count と limit。切った物・別の会社・消されたチケットは入らない。根の席の人（書ける人・読むだけの人）には下のグループの決まりも出る（4 件）・下のグループの席の人には自分のグループの 1 件だけ", async () => {
    const wl = await h.world("K2022 一覧の会社");
    const late = await h.ticket(wl, { title: "遅い回" });
    const soon = await h.ticket(wl, { title: "早い回" });
    const held = await h.ticket(wl, { title: "止めている" });
    const cut = await h.ticket(wl, { title: "切った" });
    const gone = await h.ticket(wl, { title: "消された" });
    await k.set(wl.writer, late.id, dailyBody(0, { from_on: jstYmd(20) }));
    await k.set(wl.writer, soon.id, dailyBody(0, { from_on: jstYmd(10) }));
    await k.set(wl.writer, held.id, dailyBody(0));
    await k.pause(wl.writer, held.id, { paused: true, version: 1 });
    await k.set(wl.writer, cut.id, dailyBody(0));
    await k.set(wl.writer, cut.id, { on: false, version: 1 });
    await k.set(wl.writer, gone.id, dailyBody(0));
    await h.removeTicket(gone.id);
    // 下のグループ（見えない人の席のグループ・根の席の人には見える）のチケットの決まりと、別の会社の決まり。next_run_at は今＋1 時間で一番早い
    const far = await h.ticket(wl);
    await h.f.admin.query(
      "update tickets set scope_id = (select id from scopes where tenant_id = $2 and name = '別のグループ') where id = $1",
      [far.id, wl.tenantId],
    );
    await h.f.admin.query(
      `insert into app.ticket_repeat_rules (ticket_id, tenant_id, enabled, unit, run_time, from_on, holiday, runner_member_id, next_run_at)
       values ($1, $2, true, 'daily', '06:00', current_date, 'run', $3, now() + interval '1 hour')`,
      [far.id, wl.tenantId, wl.stranger.id],
    );
    const other = await h.ticket(wb);
    await k.set(wb.writer, other.id, dailyBody(0));

    const r = await k.list(wl.writer);
    expect(r.status, await r.clone().text()).toBe(200);
    const j = await h.json(r);
    const rows = j.data as Record<string, unknown>[];
    expect(rows.map((x) => x["ticket_id"])).toEqual([far.id, soon.id, late.id, held.id]);
    for (const x of rows) expect(Object.keys(x).sort()).toEqual(ROW_KEYS);
    expect(rows.map((x) => x["next_kind"])).toEqual(["at", "at", "at", "paused"]);
    expect(rows[3]).toMatchObject({ title: "止めている", paused: true, next_run_at: null, unit: "daily", time: "06:00" });
    expect(j.meta).toMatchObject({ count: 4, limit: 500 });

    const viewer = (await h.json(await k.list(wl.viewer))).data as Record<string, unknown>[];
    expect(viewer.map((x) => x["ticket_id"])).toEqual([far.id, soon.id, late.id, held.id]);
    const stranger = await h.json(await k.list(wl.stranger));
    expect((stranger.data as Record<string, unknown>[]).map((x) => x["ticket_id"])).toEqual([far.id]);
    expect(stranger.meta).toMatchObject({ count: 1 });
  });

  it("K2022-API-013 次に動く日時（app.ticket_repeat_next）：チケットの「次に動く日時の表」の 22 組（うるう年の 2 月・祝日つき）が日本時間でそのとおり・過ぎた決まりは null・年またぎは UTC で 2026-12-31T21:00:00Z", async () => {
    const base = { unit: "daily", time: "06:00", from_on: "2026-12-01", until_on: null, holiday: "run" };
    const A = jst("2026-12-27", "10:00"); // 日曜
    const B = jst("2026-12-25", "10:00"); // 金曜
    const month31 = { ...base, unit: "monthly", month_day: "31", time: "09:00", from_on: "2027-01-15" };
    const REST = ["2027-01-01", "2027-01-11"]; // 元日（金）・成人の日（月）
    const leap = jst("2028-02-01", "10:00");
    const table: [string, Record<string, unknown>, string, string | null, string[]?][] = [
      ["c01 毎日", base, A, "2026-12-28 06:00"],
      ["c02 今日の後の時刻", { ...base, time: "18:00" }, A, "2026-12-27 18:00"],
      [
        "c03 毎週 月水金・次の営業日",
        { ...base, unit: "weekly", weekdays: [1, 3, 5], time: "09:00", from_on: "2026-12-28", until_on: "2027-03-31", holiday: "next" },
        A,
        "2026-12-28 09:00",
      ],
      ["c04 月末・前の営業日", { ...base, unit: "monthly", month_day: "last", time: "17:00", holiday: "prev" }, A, "2026-12-31 17:00"],
      ["c05 毎月 31 日", month31, A, "2027-01-31 09:00"],
      ["c06 31 日が無い月は月末", month31, jst("2027-02-01", "10:00"), "2027-02-28 09:00"],
      ["c07 3 日ごと・飛ばす", { ...base, unit: "interval", interval_n: 3, interval_unit: "day", holiday: "skip" }, A, "2026-12-28 06:00"],
      ["c08 金曜から・土日を飛ばす", { ...base, holiday: "skip" }, B, "2026-12-28 06:00"],
      ["c09 金曜から・次の営業日", { ...base, holiday: "next" }, B, "2026-12-28 06:00"],
      ["c10 金曜から・前の営業日（朝は過ぎた）", { ...base, holiday: "prev" }, B, "2026-12-28 06:00"],
      ["c11 金曜から・前の営業日（夕方はまだ）", { ...base, holiday: "prev", time: "18:00" }, B, "2026-12-25 18:00"],
      ["c12 いつまでを過ぎた", { ...base, until_on: "2026-12-26" }, A, null],
      ["c13 いつからが先", { ...base, time: "09:00", from_on: "2027-01-04" }, A, "2027-01-04 09:00"],
      ["c14 2 週ごと", { ...base, unit: "interval", interval_n: 2, interval_unit: "week", time: "09:00" }, A, "2026-12-29 09:00"],
      ["c15 日曜を次の営業日へ", { ...base, unit: "weekly", weekdays: [0], time: "09:00", holiday: "next" }, A, "2026-12-28 09:00"],
      [
        "c16 ずらすと いつから より前",
        { ...base, unit: "weekly", weekdays: [6], time: "09:00", holiday: "prev", from_on: "2027-01-02" },
        A,
        "2027-01-08 09:00",
      ],
      ["c17 年またぎ", base, jst("2026-12-31", "23:30"), "2027-01-01 06:00"],
      [
        "c18 31 日が日曜で翌月の月曜",
        { ...base, unit: "monthly", month_day: "31", time: "09:00", holiday: "next", from_on: "2027-01-01" },
        A,
        "2027-02-01 09:00",
      ],
      ["c19 うるう年の 2 月・30 日は 29 日", { ...month31, month_day: "30" }, leap, "2028-02-29 09:00"],
      [
        "c20 うるう年の月末・前の営業日",
        { ...base, unit: "monthly", month_day: "last", time: "17:00", holiday: "prev" },
        leap,
        "2028-02-29 17:00",
      ],
      ["c21 元日が休みの日・次の営業日", { ...base, holiday: "next" }, jst("2026-12-31", "23:30"), "2027-01-04 06:00", REST],
      [
        "c22 月曜が休みの日・前の営業日",
        { ...base, unit: "weekly", weekdays: [1], time: "09:00", holiday: "prev" },
        jst("2027-01-05", "10:00"),
        "2027-01-08 09:00",
        REST,
      ],
    ];
    expect(table.length).toBe(22);
    for (const [label, rule, after, want, rest] of table) expect(await nextOf(rule, after, rest ?? []), label).toBe(want);
    const utc = await h.f.admin.query<{ t: Date }>("select app.ticket_repeat_next($1::jsonb, $2::timestamptz) as t", [
      JSON.stringify(base),
      jst("2026-12-31", "23:30"),
    ]);
    expect(utc.rows[0]!.t.toISOString()).toBe("2026-12-31T21:00:00.000Z");
  });

  it("K2022-API-014 動かない決まりを読む：いつまでを過ぎた決まりは next_kind ended・next_run_at null。動かす人が会社で使えなくなった決まりは next_kind no_runner・next_run_at null で runner_name は残る", async () => {
    const ended = await h.ticket(w);
    await k.set(w.writer, ended.id, dailyBody(0, { from_on: jstYmd(-30), until_on: jstYmd(-2) }));
    expect(await k.read(w.writer, ended.id)).toMatchObject({ on: true, next_kind: "ended", next_run_at: null });

    const left = await h.f.person(w.tenantId, w.rootScope, { name: "退いた人 2022", ticketAbility: "edit" });
    const orphan = await h.ticket(w);
    await k.set(left, orphan.id, dailyBody(0));
    const name = await h.name(left);
    await h.f.admin.query("update members set deleted_at = now() where id = $1", [left.id]);
    expect(await k.read(w.writer, orphan.id)).toMatchObject({
      on: true,
      next_kind: "no_runner",
      next_run_at: null,
      runner_name: name,
    });
    // 書ける人が保存し直すと、その人が動かす人になって動く
    const mine = await k.set(w.writer, orphan.id, dailyBody(1));
    expect(mine).toMatchObject({ next_kind: "at", runner_name: await h.name(w.writer) });
  });
});
