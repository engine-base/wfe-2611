// K-2031「本線に入れた画面と下絵の違いの直し」のうち、お知らせ（通知の受け方）の口の試験（本物の DB・偽の画面のログイン。土台 me.harness.ts）。
//   行 ID（K2031-API-02x）は 11_tickets/K-2031.md の表と 1 対 1。正の絵は下絵 v2-notices（届け方は ベル・メール・プッシュ・出来事は 9 つ）。
//   getNotificationSettings    GET   /me/notification-settings → events の 1 行は { key, bell, mail, push, fixed }・9 行（7 つの後に notice・inquiry）
//   updateNotificationSettings PATCH /me/notification-settings { events: [{ key, bell?, mail?, push? }] }（ベル・メール・プッシュのどれか 1 つ以上）
//   copyNotificationSettings   POST  /me/notification-settings/copy（プッシュの行も写る）
//   保存だけ（プッシュを端末へ送る側はこの葉では作らない・D-154.55 と同じ）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type MeWorld, type P } from "./me.harness.js";

const h = setupMe("me-notify.ts");
type Row = Record<string, unknown>;
/** 出来事：key・ベル・メール・プッシュ・止められないか（下絵 features/V2/notices/sample.ts の見本と同じ既定） */
const DEFAULTS: readonly [string, boolean, boolean, boolean, boolean][] = [
  ["approval_waiting", true, true, true, false],
  ["mentioned", true, true, true, false],
  ["handed_over", true, true, true, false],
  ["clone_stopped", true, true, true, false],
  ["clone_finished", true, false, false, false],
  ["ticket_changed", true, false, false, false],
  ["new_device", true, true, true, true],
  ["notice", true, true, true, false],
  ["inquiry", true, true, false, false],
];
const get = (p: P, ws?: string) => h.call(p, "GET", `/me/notification-settings${ws ? `?workspace_id=${ws}` : ""}`);
const patch = (p: P, body: unknown) => h.call(p, "PATCH", "/me/notification-settings", { body });
const copy = (p: P, from: string, to: string[]) =>
  h.call(p, "POST", "/me/notification-settings/copy", { body: { from_workspace_id: from, to_workspace_ids: to } });
const events = async (r: Response): Promise<Row[]> => {
  expect(r.status, await r.clone().text()).toBe(200);
  return ((await h.json(r)).data as Row)["events"] as Row[];
};
const ev = (rows: Row[], key: string): Row | undefined => rows.find((e) => e["key"] === key);
const prefs = (p: P) =>
  h.rows<{ event_kind_id: string; channel_id: string; enabled: boolean }>(
    "select event_kind_id, channel_id, enabled from notification_preferences where member_id = $1 and deleted_at is null order by 1, 2",
    [p.id],
  );
/** 同じログインを別の会社にも入れる。その会社での人を返す */
async function second(w: MeWorld) {
  const co = await h.f.company(`K2031 別の会社-${randomUUID().slice(0, 4)}`, "ZZ");
  const there = await h.f.alsoIn(w.member, co.tenantId, co.rootScope);
  return { co, there };
}

describe("K-2031 お知らせ：届け方にプッシュ・出来事は 9 つ（getNotificationSettings・updateNotificationSettings・copyNotificationSettings）", () => {
  it("K2031-API-020 読む（まだ保存が無い）：出来事は 9 行で決まった順・1 行の鍵は key・bell・mail・push・fixed だけ・既定は下絵の見本と同じ・保存の行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const rows = await events(await get(w.member));
    expect(rows.map((e) => e["key"])).toEqual(DEFAULTS.map((d) => d[0]));
    for (const e of rows) expect(Object.keys(e).sort()).toEqual(["bell", "fixed", "key", "mail", "push"]);
    for (const [key, bell, mail, push, fixed] of DEFAULTS) expect(ev(rows, key)).toEqual({ key, bell, mail, push, fixed });
    expect(await prefs(w.member)).toEqual([]);
  });

  it("K2031-API-021 プッシュを直す：clone_finished の push を真にすると 200・その行の push だけ真・ほかの行と bell・mail は前のまま・保存の行は (clone_finished, push, 真) の 1 つ。偽に戻すと同じ行が偽になる", async () => {
    await h.ready();
    const w = await h.world();
    const on = await events(await patch(w.member, { events: [{ key: "clone_finished", push: true }] }));
    expect(ev(on, "clone_finished")).toEqual({ key: "clone_finished", bell: true, mail: false, push: true, fixed: false });
    expect(ev(on, "ticket_changed")).toMatchObject({ push: false });
    expect(await prefs(w.member)).toEqual([{ event_kind_id: "clone_finished", channel_id: "push", enabled: true }]);
    expect(ev(await events(await get(w.member)), "clone_finished")).toMatchObject({ push: true });
    const off = await events(await patch(w.member, { events: [{ key: "clone_finished", push: false }] }));
    expect(ev(off, "clone_finished")).toMatchObject({ push: false });
    expect(await prefs(w.member)).toEqual([{ event_kind_id: "clone_finished", channel_id: "push", enabled: false }]);
  });

  it("K2031-API-022 入力：push が真偽でない・届け方が 1 つも無い行・知らない欄・知らない出来事・10 行は 422（欄 events か events.<番号>）で保存の行は増えない。9 行は通る", async () => {
    await h.ready();
    const w = await h.world();
    const bad: [string, unknown][] = [
      ["events.0", [{ key: "mentioned", push: "yes" }]],
      ["events.0", [{ key: "mentioned" }]],
      ["events.0", [{ key: "mentioned", push: true, sms: true }]],
      ["events.0", [{ key: "unknown_event", push: true }]],
      ["events", Array.from({ length: 10 }, (_, i) => ({ key: DEFAULTS[i % 9]?.[0], bell: true }))],
    ];
    for (const [field, value] of bad) {
      const r = await patch(w.member, { events: value });
      expect(r.status, JSON.stringify(value)).toBe(422);
      const details = (await h.json(r))["details"] as { field: string }[];
      expect(details[0]?.field, JSON.stringify(value)).toBe(field);
    }
    expect(await prefs(w.member)).toEqual([]);
    const nine = DEFAULTS.filter((d) => !d[4]).map((d) => ({ key: d[0], push: true }));
    const all = [...nine, { key: "new_device", push: true }];
    expect(all.length).toBe(9);
    const rows = await events(await patch(w.member, { events: all }));
    for (const e of rows) expect(e["push"], String(e["key"])).toBe(true);
  });

  it("K2031-API-023 守り：止められない出来事 new_device の push を切る体は 409・E-ME-040・同じ体の中のほかの変更も入らない。真を入れ直す体は通る", async () => {
    await h.ready();
    const w = await h.world();
    const r = await patch(w.member, {
      events: [
        { key: "mentioned", push: false },
        { key: "new_device", push: false },
      ],
    });
    expect(r.status).toBe(409);
    expect((await h.json(r))["code"]).toBe("E-ME-040");
    expect(await prefs(w.member)).toEqual([]);
    const rows = await events(await patch(w.member, { events: [{ key: "new_device", push: true }] }));
    expect(ev(rows, "new_device")).toEqual({ key: "new_device", bell: true, mail: true, push: true, fixed: true });
  });

  it("K2031-API-024 足した出来事：notice のメールを切り・inquiry のプッシュを付けると 200 で読み直しに出る。ほかの人・同じ人の別の会社の行は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const { co } = await second(w);
    const rows = await events(
      await patch(w.member, {
        events: [
          { key: "notice", mail: false },
          { key: "inquiry", push: true },
        ],
      }),
    );
    expect(ev(rows, "notice")).toEqual({ key: "notice", bell: true, mail: false, push: true, fixed: false });
    expect(ev(rows, "inquiry")).toEqual({ key: "inquiry", bell: true, mail: true, push: true, fixed: false });
    const mine = await events(await get(w.member));
    expect(ev(mine, "notice")).toMatchObject({ mail: false });
    expect(ev(await events(await get(w.admin)), "notice")).toMatchObject({ mail: true });
    expect(ev(await events(await get(w.member, co.tenantId)), "inquiry")).toMatchObject({ push: false });
  });

  it("K2031-API-025 写す：プッシュを変えた設定を別の会社へ写すと 201・写し先を読むとプッシュも同じ値。写し元は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const { co } = await second(w);
    await events(
      await patch(w.member, {
        events: [
          { key: "clone_finished", push: true },
          { key: "mentioned", push: false },
        ],
      }),
    );
    const r = await copy(w.member, w.tenantId, [co.tenantId]);
    expect(r.status, await r.clone().text()).toBe(201);
    const there = await events(await get(w.member, co.tenantId));
    expect(ev(there, "clone_finished")).toMatchObject({ push: true });
    expect(ev(there, "mentioned")).toMatchObject({ push: false });
    const here = await events(await get(w.member));
    expect(ev(here, "clone_finished")).toMatchObject({ push: true });
  });

  it("K2031-API-026 前からの呼び方：push の鍵が無い体（bell か mail だけ）は今までどおり通り、プッシュは前の値のまま（保存の行に push は増えない）", async () => {
    await h.ready();
    const w = await h.world();
    const rows = await events(await patch(w.member, { events: [{ key: "ticket_changed", mail: true }] }));
    expect(ev(rows, "ticket_changed")).toEqual({ key: "ticket_changed", bell: true, mail: true, push: false, fixed: false });
    expect((await prefs(w.member)).map((x) => x.channel_id)).toEqual(["mail"]);
  });

  it("K2031-API-027 失敗・利用者の状態：DB が落ちたら 503・E-PAGE-003 で保存の行は増えない。ログインなしは 401", async () => {
    await h.ready();
    const w = await h.world();
    await h.breakPool(["updateNotificationSettings"], async () => {
      const r = await patch(w.member, { events: [{ key: "mentioned", push: false }] });
      expect(r.status).toBe(503);
      expect((await h.json(r))["code"]).toBe("E-PAGE-003");
    });
    expect(await prefs(w.member)).toEqual([]);
    const anon = await h.call(w.member, "GET", "/me/notification-settings", { headers: { authorization: "" } });
    expect(anon.status).toBe(401);
  });
});
