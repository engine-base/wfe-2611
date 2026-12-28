// K-2031「アプリと通知」の口の試験（本物の DB・偽の画面のログイン。土台 F10/me.harness.ts）。
//   行 ID（K2031-API-…）は 11_tickets/K-2031.md の表と 1 対 1。
//   listMyAppDevices          GET  /me/app-devices               → 200 { data: AppDevice[], meta: { limit } }
//   putMyAppDevice            PUT  /me/app-devices/:install_id   → 200 { data: AppDevice }
//   askMyAppDevicePermission  POST /me/app-devices/:id/ask       → 200 { data: { id, asked_at } }
//     AppDevice の鍵はちょうど 9 つ：id・install_id・platform・device_label・app_version・permission・permission_at・asked_at・last_seen_at
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { setupMe, type P } from "../F10/me.harness.js";

const h = setupMe("app-setup.ts");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
const KEYS = [
  "app_version",
  "asked_at",
  "device_label",
  "id",
  "install_id",
  "last_seen_at",
  "permission",
  "permission_at",
  "platform",
];
const OPS = ["listMyAppDevices", "putMyAppDevice", "askMyAppDevicePermission"];
type Row = Record<string, unknown>;
type Who = { tenantId: string; id: string };

const IPHONE = { platform: "ios", device_label: "iPhone", app_version: "1.2", permission: "granted" };
const put = (p: P, install: string, body: unknown, headers?: Record<string, string>) =>
  h.call(p, "PUT", `/me/app-devices/${install}`, headers ? { body, headers } : { body });
const list = (p: P, headers?: Record<string, string>) =>
  h.call(p, "GET", "/me/app-devices", headers ? { headers } : {});
const ask = (p: P, id: string, headers?: Record<string, string>) =>
  h.call(p, "POST", `/me/app-devices/${id}/ask`, headers ? { body: {}, headers } : { body: {} });
const data = async (r: Response): Promise<Row> => (await h.json(r)).data as Row;
const rowsOf = async (p: P): Promise<Row[]> => (await h.json(await list(p))).data as Row[];
/** 届けて、答えの行を返す（200 を確かめる） */
async function reg(p: P, install: string, o: Record<string, unknown> = {}): Promise<Row> {
  const r = await put(p, install, { ...IPHONE, ...o });
  expect(r.status, await r.clone().text()).toBe(200);
  return data(r);
}
/** その人の消していない行の数（行の守りの外で数える） */
const count = (p: Who) =>
  h.num("select count(*)::int as n from push_devices where member_id = $1 and deleted_at is null", [p.id]);
const dbRow = (id: string) =>
  h.one<{
    tenant_id: string;
    member_id: string;
    token_ref: string | null;
    asked_at: Date | null;
    permission_at: Date | null;
    last_seen_at: Date | null;
    deleted_at: Date | null;
  }>(
    "select tenant_id, member_id, token_ref, asked_at, permission_at, last_seen_at, deleted_at from push_devices where id = $1",
    [id],
  );
/** 行の時刻を昔にずらす（時間の流れを作る） */
const age = (id: string, col: "last_seen_at" | "permission_at" | "asked_at", minutes: number) =>
  h.f.admin.query(`update push_devices set ${col} = now() - make_interval(mins => $2) where id = $1`, [id, minutes]);
const nearNow = (iso: unknown) => Math.abs(Date.now() - new Date(String(iso)).getTime()) < 60_000;

/** 同じログインの人を別の会社のメンバーとしても入れ、その人の端末の行を直に 1 つ入れる（アカウント全体の確かめ・my-usage.test.ts と同じ入れ方）。行の id を返す */
async function deviceElsewhere(p: P, w: { tenantId: string; eg: string }, label: string): Promise<string> {
  const login = (
    await h.one<{ a: string }>("select auth_user_id as a from tenant_memberships where member_id = $1", [p.id])
  ).a;
  // members.auth_user_id は 1 人 1 行（unique）。2 つ目の会社の人の行はログインを持たず、所属（tenant_memberships.auth_user_id）でつなぐ（D-125.150）
  const q = await h.f.person(w.tenantId, w.eg, { name: p.name });
  await h.f.admin.query(
    "insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status) values ($1, $2, $3, 'member', 'active')",
    [w.tenantId, q.id, login],
  );
  const r = await h.one<{ id: string }>(
    `insert into push_devices (tenant_id, member_id, install_id, platform_id, device_label, permission, permission_at, last_seen_at, created_by)
     values ($1, $2, $3, 'android', $4, 'granted', now(), now() + interval '1 minute', $2) returning id`,
    [w.tenantId, q.id, randomUUID(), label],
  );
  return r.id;
}

describe("K-2031 アプリと通知：アプリの端末と通知の許可の状態（listMyAppDevices・putMyAppDevice・askMyAppDevicePermission）", () => {
  it("K2031-API-001 入力：初めての install_id を届ける → 200・鍵はちょうど 9 つ・値は送ったとおり・時刻は今・asked_at は null・行が 1 つ・一覧が同じ 1 行を返す", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const r = await put(w.member, install, IPHONE);
    expect(r.status, await r.clone().text()).toBe(200);
    const d = await data(r);
    expect(Object.keys(d).sort()).toEqual(KEYS);
    expect(d).toMatchObject({
      install_id: install,
      platform: "ios",
      device_label: "iPhone",
      app_version: "1.2",
      permission: "granted",
      asked_at: null,
    });
    expect(nearNow(d["permission_at"])).toBe(true);
    expect(nearNow(d["last_seen_at"])).toBe(true);
    expect(await count(w.member)).toBe(1);
    const row = await dbRow(String(d["id"]));
    expect(row.tenant_id).toBe(w.tenantId);
    expect(row.member_id).toBe(w.member.id);
    expect(row.token_ref).toBeNull();
    const l = await list(w.member);
    expect(l.status).toBe(200);
    expect((await h.json(l)).data).toEqual([d]);
    // 版を送らない・null でも届く
    const d2 = await reg(w.admin, randomUUID(), { app_version: null, platform: "android", device_label: "Pixel" });
    expect(d2["app_version"]).toBeNull();
    const body3 = { platform: "win", device_label: "事務所の PC", permission: "pending" };
    const r3 = await put(w.admin, randomUUID(), body3);
    expect(r3.status).toBe(200);
    expect(await data(r3)).toMatchObject({ platform: "win", app_version: null, permission: "pending" });
  });

  it("K2031-API-002 対象の状態：同じ install_id でもう一度届ける → 行は 1 つのまま・名前は空白を外した字・版が替わる・last_seen_at が進む。permission が同じなら permission_at は前のまま、違えば今", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const a = await reg(w.member, install);
    const id = String(a["id"]);
    await age(id, "last_seen_at", 30);
    await age(id, "permission_at", 30);
    const before = await dbRow(id);
    const b = await reg(w.member, install, { device_label: "  高本の iPhone  ", app_version: "1.3" });
    expect(b["id"]).toBe(id);
    expect(b["device_label"]).toBe("高本の iPhone");
    expect(b["app_version"]).toBe("1.3");
    expect(await count(w.member)).toBe(1);
    expect(nearNow(b["last_seen_at"])).toBe(true);
    expect(new Date(String(b["permission_at"])).getTime()).toBe(before.permission_at?.getTime());
    const c = await reg(w.member, install, { permission: "denied" });
    expect(c["permission"]).toBe("denied");
    expect(nearNow(c["permission_at"])).toBe(true);
    expect(await count(w.member)).toBe(1);
  });

  it("K2031-API-003 対象の状態：一覧は 0 件なら空・last_seen_at の新しい順・消した行と失効した行は出ない・同じログインの別のワークスペースで届けた行も出る", async () => {
    await h.ready();
    const w = await h.world();
    const none = await list(w.member);
    expect(none.status).toBe(200);
    expect((await h.json(none)).data).toEqual([]);
    const old = await reg(w.member, randomUUID(), { device_label: "古い端末" });
    const mid = await reg(w.member, randomUUID(), { device_label: "中の端末" });
    const fresh = await reg(w.member, randomUUID(), { device_label: "新しい端末" });
    await age(String(old["id"]), "last_seen_at", 300);
    await age(String(mid["id"]), "last_seen_at", 60);
    const gone = await reg(w.member, randomUUID(), { device_label: "消した端末" });
    await h.f.admin.query("update push_devices set deleted_at = now() where id = $1", [gone["id"]]);
    const revoked = await reg(w.member, randomUUID(), { device_label: "失効した端末" });
    await h.f.admin.query("update push_devices set revoked_at = now() where id = $1", [revoked["id"]]);
    expect((await rowsOf(w.member)).map((x) => x["device_label"])).toEqual(["新しい端末", "中の端末", "古い端末"]);
    // 同じログインの人が別のワークスペースで入れた端末（last_seen_at はいちばん新しい）
    const elsewhere = await deviceElsewhere(w.member, w.other, "別の会社で入れた端末");
    const all = await rowsOf(w.member);
    expect(all.map((x) => x["id"])).toEqual([elsewhere, fresh["id"], mid["id"], old["id"]]);
    expect(all[0]?.["device_label"]).toBe("別の会社で入れた端末");
    // 別の会社のほかの人には出ない
    expect((await rowsOf(w.outsider)).length).toBe(0);
  });

  it("K2031-API-004 入力：体と道の値が決まりに合わなければ 422（欄つき）で行は増えない。名前 60 字・版 40 字は通る", async () => {
    await h.ready();
    const w = await h.world();
    const bad: [string, unknown, string][] = [
      ["platform が無い", { device_label: "iPhone", permission: "granted" }, "platform"],
      ["platform が知らない字", { ...IPHONE, platform: "linux" }, "platform"],
      ["device_label が無い", { platform: "ios", permission: "granted" }, "device_label"],
      ["device_label が空", { ...IPHONE, device_label: "" }, "device_label"],
      ["device_label が空白だけ", { ...IPHONE, device_label: "   " }, "device_label"],
      ["device_label が 61 字", { ...IPHONE, device_label: "あ".repeat(61) }, "device_label"],
      ["permission が無い", { platform: "ios", device_label: "iPhone" }, "permission"],
      ["permission が知らない字", { ...IPHONE, permission: "default" }, "permission"],
      ["app_version が 41 字", { ...IPHONE, app_version: "1".repeat(41) }, "app_version"],
      ["asked が真偽でない", { ...IPHONE, asked: "yes" }, "asked"],
      ["知らない欄", { ...IPHONE, token: "x" }, "token"],
    ];
    for (const [name, body, field] of bad) {
      const r = await put(w.member, randomUUID(), body);
      expect(r.status, name).toBe(422);
      const j = await h.json(r);
      const fields = ((j.details ?? []) as { field: string }[]).map((x) => x.field);
      expect(
        fields.some((f) => f === field || f.startsWith(`${field}.`) || f === "body"),
        `${name}：${fields.join(",")}`,
      ).toBe(true);
    }
    const noUuid = await put(w.member, "not-a-uuid", IPHONE);
    expect(noUuid.status).toBe(422);
    expect(await count(w.member)).toBe(0);
    const edge = await put(w.member, randomUUID(), {
      ...IPHONE,
      device_label: "あ".repeat(60),
      app_version: "1".repeat(40),
    });
    expect(edge.status).toBe(200);
    expect(await count(w.member)).toBe(1);
  });

  it("K2031-API-005 時間：許可待ちの端末にたずねる → 200 { id, asked_at }・一覧も同じ値。60 秒の内は前の値のまま・2 分前の後は新しい時刻", async () => {
    await h.ready();
    const w = await h.world();
    const d = await reg(w.member, randomUUID(), { permission: "pending" });
    const id = String(d["id"]);
    const r1 = await ask(w.member, id);
    expect(r1.status, await r1.clone().text()).toBe(200);
    const a1 = await data(r1);
    expect(Object.keys(a1).sort()).toEqual(["asked_at", "id"]);
    expect(a1["id"]).toBe(id);
    expect(nearNow(a1["asked_at"])).toBe(true);
    expect((await rowsOf(w.member))[0]?.["asked_at"]).toBe(a1["asked_at"]);
    const r2 = await ask(w.member, id);
    expect(r2.status).toBe(200);
    expect((await data(r2))["asked_at"]).toBe(a1["asked_at"]);
    await age(id, "asked_at", 2);
    const old = (await dbRow(id)).asked_at?.getTime() ?? 0;
    const r3 = await ask(w.member, id);
    expect(r3.status).toBe(200);
    const a3 = await data(r3);
    expect(new Date(String(a3["asked_at"])).getTime()).toBeGreaterThan(old);
    expect(nearNow(a3["asked_at"])).toBe(true);
  });

  it("K2031-API-006 守り：許可あり・許可なしの端末は 409 CONFLICT、ほかの人・別の会社の人・無い・消した端末は 404（在るかを漏らさない）。どれも asked_at は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    for (const permission of ["granted", "denied"]) {
      const d = await reg(w.member, randomUUID(), { permission });
      const r = await ask(w.member, String(d["id"]));
      expect(r.status, permission).toBe(409);
      const j = await h.json(r);
      expect(j.code).toBe("CONFLICT");
      expect(j.message).toBe("この端末は、通知の許可を待っていません");
      expect((await dbRow(String(d["id"]))).asked_at).toBeNull();
    }
    const mine = await reg(w.admin, randomUUID(), { permission: "pending" });
    const theirs = await reg(w.outsider, randomUUID(), { permission: "pending" });
    const gone = await reg(w.member, randomUUID(), { permission: "pending" });
    await h.f.admin.query("update push_devices set deleted_at = now() where id = $1", [gone["id"]]);
    for (const id of [String(mine["id"]), String(theirs["id"]), randomUUID(), String(gone["id"])]) {
      const r = await ask(w.member, id);
      expect(r.status, id).toBe(404);
      expect(await h.json(r)).toEqual({ error: "not_found", code: "NOT_FOUND" });
    }
    for (const d of [mine, theirs, gone]) expect((await dbRow(String(d["id"]))).asked_at).toBeNull();
  });

  it("K2031-API-007 対象の状態：たずねた後に端末が答える。asked: true は asked_at を消すだけ・permission を替えると asked_at が消えて permission_at が今・asked: false は何も消さない", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const d = await reg(w.member, install, { permission: "pending" });
    const id = String(d["id"]);
    await age(id, "permission_at", 30);
    const kept = (await dbRow(id)).permission_at?.getTime();
    expect((await ask(w.member, id)).status).toBe(200);
    const same = await reg(w.member, install, { permission: "pending", asked: false });
    expect(same["asked_at"]).not.toBeNull();
    const shown = await reg(w.member, install, { permission: "pending", asked: true });
    expect(shown["asked_at"]).toBeNull();
    expect(new Date(String(shown["permission_at"])).getTime()).toBe(kept);
    expect((await ask(w.member, id)).status).toBe(200);
    const allowed = await reg(w.member, install, { permission: "granted" });
    expect(allowed["asked_at"]).toBeNull();
    expect(allowed["permission"]).toBe("granted");
    expect(nearNow(allowed["permission_at"])).toBe(true);
  });

  it("K2031-API-008 利用者の状態：閲覧のみの人は自分の分で 200・止めた人は 401 か 403・ログインなしは 401・別のログインの人の同じ install_id は別の行で、互いの一覧に出ない", async () => {
    await h.ready();
    const w = await h.world();
    const viewer = await h.make({ tenantId: w.tenantId, eg: w.eg }, "viewer", "閲覧のみの人", { role: "viewer" });
    const v = await reg(viewer, randomUUID(), { permission: "pending" });
    expect((await list(viewer)).status).toBe(200);
    expect((await ask(viewer, String(v["id"]))).status).toBe(200);
    expect([401, 403]).toContain((await put(w.stopped, randomUUID(), IPHONE)).status);
    expect([401, 403]).toContain((await list(w.stopped)).status);
    expect(await count(w.stopped)).toBe(0);
    const off = { authorization: "" };
    expect((await put(w.member, randomUUID(), IPHONE, off)).status).toBe(401);
    expect((await list(w.member, off)).status).toBe(401);
    expect((await ask(w.member, String(v["id"]), off)).status).toBe(401);
    expect(await count(w.member)).toBe(0);
    // 同じ端末（同じ install_id）に 2 人が入った
    const shared = randomUUID();
    const a = await reg(w.member, shared, { device_label: "共用の iPad" });
    const b = await reg(w.admin, shared, { device_label: "共用の iPad" });
    expect(a["id"]).not.toBe(b["id"]);
    expect((await rowsOf(w.member)).map((x) => x["id"])).toEqual([a["id"]]);
    expect((await rowsOf(w.admin)).map((x) => x["id"])).toEqual([b["id"]]);
    expect((await rowsOf(w.outsider)).length).toBe(0);
  });

  it("K2031-API-009 失敗：3 つの口それぞれで DB が落ちたら 503・E-PAGE-003（data なし）。行と asked_at は前のまま", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const d = await reg(w.member, install, { permission: "pending" });
    const id = String(d["id"]);
    await h.breakPool(OPS, async () => {
      const calls = [
        await list(w.member),
        await put(w.member, install, { ...IPHONE, permission: "granted" }),
        await put(w.member, randomUUID(), IPHONE),
        await ask(w.member, id),
      ];
      for (const r of calls) {
        expect(r.status).toBe(503);
        const j = await h.json(r);
        expect(j.code).toBe("E-PAGE-003");
        expect(j.data).toBeUndefined();
      }
    });
    expect(await count(w.member)).toBe(1);
    const after = (await rowsOf(w.member))[0];
    expect(after?.["permission"]).toBe("pending");
    expect(after?.["asked_at"]).toBeNull();
  });

  it("K2031-API-010 守り：1 分あたりの上限を超えた 2 回目は 429（届ける・たずねる）", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const d = await reg(w.member, install, { permission: "pending" });
    h.limits["putMyAppDevice"] = 1;
    h.limits["askMyAppDevicePermission"] = 1;
    try {
      expect((await put(w.admin, randomUUID(), IPHONE)).status).toBe(200);
      expect((await put(w.admin, randomUUID(), IPHONE)).status).toBe(429);
      expect((await ask(w.member, String(d["id"]))).status).toBe(200);
      expect((await ask(w.member, String(d["id"]))).status).toBe(429);
    } finally {
      h.limits["putMyAppDevice"] = 10_000;
      h.limits["askMyAppDevicePermission"] = 10_000;
    }
    expect(await count(w.admin)).toBe(1);
  });

  it("K2031-API-011 操作の揺れ（G-16）：21 台目を届けると、いちばん古い 1 台が消えて 20 台のまま。同じ install_id の同時 2 本はどちらも 200 で行は 1 つ", async () => {
    await h.ready();
    const w = await h.world();
    const ids: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const d = await reg(w.member, randomUUID(), { device_label: `端末 ${i + 1}` });
      ids.push(String(d["id"]));
      await age(String(d["id"]), "last_seen_at", 1000 - i * 10);
    }
    expect(await count(w.member)).toBe(20);
    const extra = await reg(w.member, randomUUID(), { device_label: "21 台目" });
    expect(await count(w.member)).toBe(20);
    expect((await dbRow(ids[0] ?? "")).deleted_at).not.toBeNull();
    expect((await dbRow(ids[1] ?? "")).deleted_at).toBeNull();
    const now = await rowsOf(w.member);
    expect(now.length).toBe(20);
    expect(now[0]?.["id"]).toBe(extra["id"]);
    expect(now.map((x) => x["id"])).not.toContain(ids[0]);
    // 同時の 2 本（別の人で、ほかの行が混ざらないように）
    const twin = randomUUID();
    const [a, b] = await Promise.all([put(w.admin, twin, IPHONE), put(w.admin, twin, IPHONE)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await count(w.admin)).toBe(1);
    expect((await data(a))["id"]).toBe((await data(b))["id"]);
  });

  it("K2031-API-012 入口：表の目録で push_devices は骨格（skeleton）・凍結のままにしない", () => {
    const catalog = JSON.parse(readFileSync(join(ROOT, "03_architecture/db-catalog.json"), "utf8")) as {
      tables: Record<string, { class: string }>;
    };
    expect(catalog.tables["push_devices"]?.class).toBe("skeleton");
  });

  it("K2031-API-013 対象の状態：失効した端末（revoked_at が入った行）が同じ install_id で届け直す → 200・新しい行が 1 つ出来て一覧に 1 行・失効した行は失効のまま。失効した端末にたずねると 404 で asked_at は変わらない", async () => {
    await h.ready();
    const w = await h.world();
    const install = randomUUID();
    const first = await reg(w.member, install, { permission: "pending" });
    await h.f.admin.query("update push_devices set revoked_at = now() where id = $1", [first["id"]]);
    const gone = await ask(w.member, String(first["id"]));
    expect(gone.status).toBe(404);
    expect((await dbRow(String(first["id"]))).asked_at).toBeNull();
    const again = await reg(w.member, install, { permission: "pending" });
    expect(again["id"]).not.toBe(first["id"]);
    expect((await rowsOf(w.member)).map((x) => x["id"])).toEqual([again["id"]]);
    expect(
      await h.num("select count(*)::int as n from push_devices where id = $1 and revoked_at is not null", [first["id"]]),
    ).toBe(1);
  });

  it("K2031-API-014 守り：同じログインの別のワークスペースで入れた許可待ちの端末に、今のワークスペースからたずねる → 200・asked_at が入る。別のワークスペースの人として入れた install_id を今のワークスペースから届けても行は 1 つのまま", async () => {
    await h.ready();
    const w = await h.world();
    const id = await deviceElsewhere(w.member, w.other, "別の会社で入れた端末");
    await h.f.admin.query("update push_devices set permission = 'pending' where id = $1", [id]);
    const r = await ask(w.member, id);
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await dbRow(id)).asked_at).not.toBeNull();
    const install = (await h.one<{ i: string }>("select install_id as i from push_devices where id = $1", [id])).i;
    const d = await reg(w.member, install, { device_label: "同じ端末" });
    expect(d["id"]).toBe(id);
    expect((await rowsOf(w.member)).length).toBe(1);
  });

  it("K2031-API-015 守り：push_devices の読む方針は本人（同じログインの人）だけ。会社の境だけの方針 push_devices_tenant_read は残っていない", async () => {
    await h.ready();
    const pols = await h.rows<{ policyname: string; cmd: string; qual: string | null }>(
      "select policyname, cmd, qual from pg_policies where schemaname = 'public' and tablename = 'push_devices'",
    );
    expect(pols.map((x) => x.policyname)).not.toContain("push_devices_tenant_read");
    const reads = pols.filter((x) => x.cmd === "SELECT" || x.cmd === "ALL");
    expect(reads.length).toBeGreaterThan(0);
    for (const x of reads) expect(x.qual ?? "").toMatch(/account_members|member_id/);
  });
});
