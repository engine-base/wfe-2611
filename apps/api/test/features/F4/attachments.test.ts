// K-2066「ファイルを付ける」の単体の試験の 1：上げる・決まり・開く・片付け（口・本物の DB・試験だけの置き場）。付ける所は attachments-attach.test.ts、会話と AI は F5/talk-attachments.test.ts。
//   名前の頭の行 ID（K2066-AP-…）は 11_tickets/K-2066.md の行の表と 1 対 1。土台は attachments.kit.ts。
//   口：POST /attachments/uploads → 上げ先（upload_url）と上げ終わり（done_url）／GET /attachments/settings／GET /attachments/:id/file
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs } from "../../../src/contract/deps.js";
import { resetWorkIdle } from "../../../src/features/F1/password-reset/index.js";
import { createGetAttachmentFile } from "../../../src/features/F4/attachments/file.js";
import { createRemoveTicketAttachment } from "../../../src/features/F4/attachments/remove.js";
import { createGetAttachmentRules } from "../../../src/features/F4/attachments/rules.js";
import { sweepAttachments } from "../../../src/features/F4/attachments/sweep.js";
import { checkShape } from "../../../src/features/F12/ops/plans/shape.js";
import type { Person } from "../fixture.js";
import {
  GB,
  MB,
  startAttachmentKit,
  UPLOADS,
  type Begun,
  type FileView,
  type Kit,
  type World,
} from "./attachments.kit.js";

let k: Kit;
let w: World;
const drafts = (tenantId: string) =>
  k.t.n("select count(*) as n from attachments where tenant_id = $1 and deleted_at is null", [tenantId]);
const open = (who: Person | null, id: string) => k.t.call(who, "GET", `/attachments/${id}/file`);
const settings = async (who: Person) => k.data(await k.t.call(who, "GET", "/attachments/settings"));
const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });
const tokenOf = (url: string) => /\/attachments\/([\w-]{43})\/done$/.exec(url)![1]!;

beforeAll(async () => {
  k = await startAttachmentKit("k2066a");
  w = await k.world("上げる");
}, 120_000);
afterAll(async () => {
  await k?.t.close();
});

describe("K-2066 上げ先を求める（startAttachmentUpload）", () => {
  it("K2066-AP-001 求める × 社内の人 × グループを送らない・送る：201・鍵は 4 つ。行は 1 つで、持つのは印の sha256 だけ（どこにも付いていない・上げた本人の物）。同じ Idempotency-Key の 2 回目も別の印になる", async () => {
    const r = await k.ask(w.writer);
    const d = await k.data<Begun>(r, 201);
    expect(Object.keys(d).sort()).toEqual(["done_url", "expires_at", "max_bytes", "upload_url"]);
    expect(r.headers.get("cache-control") ?? "").toMatch(/no-store/);
    expect(d.upload_url.startsWith(`${UPLOADS}/local?`)).toBe(true);
    const token = tokenOf(d.done_url);
    const ttl = Date.parse(d.expires_at) - Date.now();
    expect(ttl).toBeGreaterThan(8 * 60_000);
    expect(ttl).toBeLessThanOrEqual(10 * 60_000);
    const hash = createHash("sha256").update(token).digest("hex");
    const rows = await k.q("select * from attachments where upload_token_hash = $1", [hash]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      owner_type: "draft",
      owner_id: null,
      storage_ref: null,
      scope_id: w.dev,
      uploaded_by: w.writer.id,
      name: "見積書.pdf",
      mime: "application/pdf",
    });
    expect(JSON.stringify(rows[0])).not.toContain(token);
    await k.data(await k.ask(w.writer, { scope_id: w.dev }), 201);
    await k.data(await k.ask(w.writer, { scope_id: null }), 201);
    const key = { ...w.writer.auth, "idempotency-key": randomUUID() };
    const twice = async () =>
      k.data<Begun>(
        await k.t.f.req("POST", "/attachments/uploads", {
          body: { name: "a.pdf", mime: "application/pdf", size: 5 },
          headers: key,
        }),
        201,
      );
    expect((await twice()).done_url).not.toBe((await twice()).done_url);
  });

  it("K2066-AP-002 入口と範囲：ログインなし 401・先方の役 403（求める・決まり・開くの 3 つとも）。見えないグループ・別の会社のグループ・無いグループは同じ 404 で、行を作らない", async () => {
    const other = await k.world("別の会社");
    const before = await drafts(w.tenantId);
    for (const [who, status] of [
      [null, 401],
      [w.guest, 403],
    ] as const) {
      expect((await k.ask(who)).status).toBe(status);
      expect((await k.t.call(who, "GET", "/attachments/settings")).status).toBe(status);
      expect((await open(who, randomUUID())).status).toBe(status);
    }
    for (const scope_id of [w.sales, other.root, randomUUID()]) {
      const r = await k.ask(w.writer, { scope_id });
      expect(r.status, scope_id).toBe(404);
      expect(await r.json()).toEqual({ error: "not_found", code: "NOT_FOUND" });
    }
    expect(await drafts(w.tenantId)).toBe(before);
  });

  it("K2066-AP-003 断りの境：上限ちょうどは 201・1 バイト超えは 422 E-ATT-001（上限の値つき）・0 は E-ATT-003・名前のどこかの拡張子が並びに在れば E-ATT-002（大文字・途中の拡張子も）。断りは行を作らない", async () => {
    const x = await k.world("境");
    await k.rules(x.tenantId, { max_bytes: 100, blocked_extensions: ["exe", "js"] });
    const ok = await k.data<Begun>(await k.ask(x.writer, { size: 100 }), 201);
    expect(ok.max_bytes).toBe(100);
    const big = await k.ask(x.writer, { size: 101 });
    expect(big.status).toBe(422);
    expect(await big.json()).toMatchObject({
      error: "too_large",
      code: "E-ATT-001",
      message: expect.any(String),
      detail: { max_bytes: 100 },
    });
    const empty = await k.ask(x.writer, { size: 0 });
    expect([empty.status, await k.codeOf(empty)]).toEqual([422, "E-ATT-003"]);
    for (const name of ["a.exe", "A.EXE", "見積.js.pdf", "C:\\置き場\\a.exe"]) {
      const r = await k.ask(x.writer, { name });
      expect([r.status, await k.codeOf(r)], name).toEqual([422, "E-ATT-002"]);
    }
    await k.data(await k.ask(x.writer, { name: "exe" }), 201);
    expect(await drafts(x.tenantId)).toBe(2);
  });

  it("K2066-AP-004 形の誤り：欄が無い・空白だけ・長すぎる・数でない・小数・負・uuid でないグループ・知らない欄は 422 で、欄の名前が付く。何も作らない", async () => {
    const before = await drafts(w.tenantId);
    const good = { name: "a.pdf", mime: "application/pdf", size: 5 };
    const bad: [Record<string, unknown>, string][] = [
      [{ mime: good.mime, size: 5 }, "name"],
      [{ name: good.name, size: 5 }, "mime"],
      [{ name: good.name, mime: good.mime }, "size"],
      [{ ...good, name: "  " }, "name"],
      [{ ...good, name: "あ".repeat(256) }, "name"],
      [{ ...good, mime: " " }, "mime"],
      [{ ...good, size: "5" }, "size"],
      [{ ...good, size: 1.5 }, "size"],
      [{ ...good, size: -1 }, "size"],
      [{ ...good, scope_id: "x" }, "scope_id"],
      [{ ...good, owner_id: randomUUID() }, "owner_id"],
    ];
    for (const [body, field] of bad) {
      const r = await k.t.call(w.writer, "POST", "/attachments/uploads", body);
      expect(r.status, JSON.stringify(body)).toBe(422);
      const j = (await r.json()) as { code: string; details: unknown };
      expect(j.code, field).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(j.details), JSON.stringify(body).slice(0, 80)).toContain(field);
    }
    expect(await drafts(w.tenantId)).toBe(before);
  });
});

describe("K-2066 上げ終わり（/api/uploads/attachments/:token/done）", () => {
  it("K2066-AP-005 置いて終わる：200・答えは { attachment: { id, name, mime, size } }。中身は新しい参照に在り、上げ先の物は消え、印は使えなくなる（2 回目・知らない印・形の違う印は 404）。期限は決まった日数の先・証跡 1 つ（名前を入れない）", async () => {
    const x = await k.world("終わる");
    await k.rules(x.tenantId, { unattached_days: 3 });
    const body = Buffer.from("%PDF-1.7 中身");
    const b = await k.data<Begun>(
      await k.ask(x.writer, { name: "  C:\\見積\\見積書 12月.pdf ", size: body.length }),
      201,
    );
    const upRef = String(
      (await k.q("select upload_ref from attachments where tenant_id = $1", [x.tenantId]))[0]!["upload_ref"],
    );
    expect((await k.put(b, body)).status).toBe(200);
    const { attachment: f } = await k.data<{ attachment: FileView }>(await k.done(b.done_url));
    expect(f).toEqual({ id: expect.any(String), name: "見積書 12月.pdf", mime: "application/pdf", size: body.length });
    const row = await k.row(f.id);
    expect(row).toMatchObject({ owner_type: "draft", owner_id: null, upload_token_hash: null, upload_ref: null });
    expect(row["scanned_at"]).toBeTruthy();
    const left = (row["upload_expires_at"] as Date).getTime() - Date.now();
    expect(Math.round(left / 86_400_000)).toBe(3);
    expect(row["storage_ref"]).not.toBe(upRef);
    expect(Buffer.from((await k.inStore(x, String(row["storage_ref"])))!.body).equals(body)).toBe(true);
    expect(await k.inStore(x, upRef)).toBeNull();
    const aud = await k.q("select payload from audit_events where tenant_id = $1 and action = 'attachment.put'", [
      x.tenantId,
    ]);
    expect(aud).toHaveLength(1);
    expect(JSON.stringify(aud)).not.toContain("見積書");
    expect((await k.done(b.done_url)).status).toBe(404);
    expect((await k.done(`${UPLOADS}/attachments/${"A".repeat(43)}/done`)).status).toBe(404);
    expect((await k.done(`${UPLOADS}/attachments/short/done`)).status).toBe(404);
  });

  it("K2066-AP-006 受けない物：印の期限切れは 404・置いていない（大きさ違い）は 400 E-ATT-003・中身の頭が実行形式は 415 E-ATT-002・上げている間に上限が下がったら 413 E-ATT-001。どれも受けた物にならない", async () => {
    const x = await k.world("受けない");
    const start = async (size = 5) => k.data<Begun>(await k.ask(x.writer, { size }), 201);
    const late = await start();
    await k.put(late, Buffer.from("hello"));
    await k.t.f.admin.query(
      "update attachments set upload_expires_at = now() - interval '1 second' where tenant_id = $1",
      [x.tenantId],
    );
    expect((await k.done(late.done_url)).status).toBe(404);
    const none = await k.done((await start()).done_url);
    expect([none.status, await k.codeOf(none)]).toEqual([400, "E-ATT-003"]);
    const exe = await start(4);
    await k.put(exe, Buffer.from([0x4d, 0x5a, 0x90, 0x00]));
    const no = await k.done(exe.done_url);
    expect([no.status, await k.codeOf(no)]).toEqual([415, "E-ATT-002"]);
    const down = await start();
    await k.put(down, Buffer.from("hello"));
    await k.rules(x.tenantId, { max_bytes: 4 });
    const big = await k.done(down.done_url);
    expect(big.status).toBe(413);
    expect(await big.json()).toMatchObject({ code: "E-ATT-001", detail: { max_bytes: 4 } });
    expect(
      await k.t.n("select count(*) as n from attachments where tenant_id = $1 and storage_ref is not null", [
        x.tenantId,
      ]),
    ).toBe(0);
  });
});

describe("K-2066 会社の合計の量", () => {
  it("K2066-AP-007 合計の境：ちょうどは 201・1 バイト超えは 409 E-ATT-004。上げ途中の分も数え、同じ実体の行（複製）は 1 回・付けないまま期限の過ぎた物と消した物は数えない。ほかの会社の量に響かない", async () => {
    const x = await k.world("合計");
    await k.plan(x.tenantId, { total: 1 });
    const ref = `tenants/${x.tenantId}/${randomUUID()}`;
    const big = await k.seed(x.mate, { size: GB - 10, ref });
    await k.seed(x.mate, { size: GB - 10, ref });
    await k.seed(x.mate, { size: 500, expired: true });
    expect(await settings(x.writer)).toMatchObject({ total_bytes_limit: GB, total_bytes_used: GB - 10 });
    const over = await k.ask(x.writer, { size: 11 });
    expect([over.status, await k.codeOf(over)]).toEqual([409, "E-ATT-004"]);
    const b = await k.data<Begun>(await k.ask(x.writer, { size: 10 }), 201);
    expect(await settings(x.writer)).toMatchObject({ total_bytes_used: GB });
    expect((await k.ask(x.writer, { size: 1 })).status).toBe(409);
    await k.put(b, Buffer.alloc(10, 1));
    expect((await k.done(b.done_url)).status).toBe(200);
    expect(await settings(x.writer)).toMatchObject({ total_bytes_used: GB });
    await k.t.f.admin.query("update attachments set deleted_at = now() where storage_ref = $1", [ref]);
    expect(big).toBeTruthy();
    expect(await settings(x.writer)).toMatchObject({ total_bytes_used: 10 });
    expect((await k.ask(w.writer, { size: 11 })).status).toBe(201);
  });

  it("K2066-AP-008 競り合い：残り 10 バイトに 8 バイトを同時に 4 つ求めると、通るのは 1 つだけ。上げ終わる前に合計が減ったら 409 で物を残さない。同じ印の上げ終わりを同時に 2 回呼ぶと 200 と 404 で、受けた物は 1 つ", async () => {
    const x = await k.world("競り合い");
    await k.plan(x.tenantId, { total: 1 });
    await k.seed(x.mate, { size: GB - 10 });
    const got = await Promise.all([x.writer, x.mate, x.writer, x.mate].map((p) => k.ask(p, { size: 8 })));
    expect(got.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const b = await k.data<Begun>(
      got.find((r) => r.status === 201)!,
      201,
    );
    await k.put(b, Buffer.alloc(8, 1));
    await k.seed(x.mate, { size: 5 });
    const no = await k.done(b.done_url);
    expect([no.status, await k.codeOf(no)]).toEqual([409, "E-ATT-004"]);
    expect((await k.done(b.done_url)).status).toBe(404);
    expect(await settings(x.writer)).toMatchObject({ total_bytes_used: GB - 5 });

    const y = await k.data<Begun>(await k.ask(w.writer), 201);
    await k.put(y, Buffer.from("hello"));
    const before = await k.t.n(
      "select count(*) as n from attachments where tenant_id = $1 and storage_ref is not null",
      [w.tenantId],
    );
    const two = await Promise.all([k.done(y.done_url), k.done(y.done_url)]);
    expect(two.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(
      await k.t.n("select count(*) as n from attachments where tenant_id = $1 and storage_ref is not null", [
        w.tenantId,
      ]),
    ).toBe(before + 1);
  });
});

describe("K-2066 今効く決まり（getAttachmentRules）", () => {
  it("K2066-AP-009 読む順：プランの行 → 会社の行 → 全体の既定。大きさは置き場の天井で止まり、合計の行が無ければ null（上限なし）。求める口も同じ値で断る", async () => {
    const x = await k.world("決まり");
    const base = (await k.q("select * from attachment_settings where tenant_id is null"))[0]!;
    const first = await settings(x.writer);
    expect(Object.keys(first).sort()).toEqual([
      "blocked_extensions",
      "max_bytes",
      "max_files",
      "total_bytes_limit",
      "total_bytes_used",
      "unattached_days",
    ]);
    expect(first).toEqual({
      max_bytes: base["max_bytes"],
      max_files: base["max_files"],
      unattached_days: base["unattached_days"],
      blocked_extensions: base["blocked_extensions"],
      total_bytes_limit: null,
      total_bytes_used: 0,
    });
    await k.rules(x.tenantId, { max_bytes: 1000, max_files: 2 });
    expect(await settings(x.viewer)).toMatchObject({ max_bytes: 1000, max_files: 2 });
    await k.plan(x.tenantId, { max: 3, total: 2 });
    expect(await settings(x.writer)).toMatchObject({ max_bytes: 3 * MB, max_files: 2, total_bytes_limit: 2 * GB });
    expect((await k.ask(x.writer, { size: 3 * MB })).status).toBe(201);
    expect((await k.ask(x.writer, { size: 3 * MB + 1 })).status).toBe(422);
    await k.plan(x.tenantId, { max: 99_999 });
    expect(await settings(x.writer)).toMatchObject({ max_bytes: base["ceiling_bytes"], total_bytes_limit: null });
  });

  it("K2066-AP-010 運営のプランの行の形：1〜99999 の整数と決まった単位（MB・GB）だけが通る。0・100000・小数・空・単位違いは、口の確かめと DB の確かめの両方が断る", async () => {
    const quota = (key: string, amount: unknown, unit: string) => ({ key, label: "上限", amount, unit });
    const dbOk = async (row: unknown) =>
      (await k.q<{ v: boolean }>("select app.plan_quotas_ok($1::jsonb) as v", [JSON.stringify([row])]))[0]!.v;
    const apiOk = (row: unknown) => checkShape({ quotas: [row] }).ok;
    const cases: [ReturnType<typeof quota>, boolean][] = [
      [quota("attachment_max", 1, "MB"), true],
      [quota("attachment_max", 99_999, "MB"), true],
      [quota("attachment_total", 5, "GB"), true],
      [quota("attachment_max", 0, "MB"), false],
      [quota("attachment_total", 100_000, "GB"), false],
      [quota("attachment_max", 1.5, "MB"), false],
      [quota("attachment_max", null, "MB"), false],
      [quota("attachment_max", 5, "GB"), false],
      [quota("attachment_total", 5, "MB"), false],
    ];
    for (const [row, ok] of cases) {
      expect(await dbOk(row), JSON.stringify(row)).toBe(ok);
      expect(apiOk(row), JSON.stringify(row)).toBe(ok);
    }
  });
});

describe("K-2066 開く（getAttachmentFile）", () => {
  it("K2066-AP-011 まだ付けていない物：上げた本人だけが 200（鍵 4 つ・10 分の住所・署名が合う・置き場の証跡 1 つ）。同じグループの人・別の会社の人・上げ途中・期限切れ・消した物は同じ 404。HTML と SVG は中身の動かない種類で置く", async () => {
    const f = await k.upload(w.writer, {
      name: "議事録.html",
      mime: "text/html",
      body: Buffer.from("<script>1</script>"),
    });
    const r = await open(w.writer, f.id);
    const d = await k.data(r);
    expect(Object.keys(d).sort()).toEqual(["expires_at", "mime", "name", "url"]);
    expect(d).toMatchObject({ name: "議事録.html", mime: "text/html" });
    expect(r.headers.get("cache-control") ?? "").toMatch(/no-store/);
    const ttl = Date.parse(String(d["expires_at"])) - Date.now();
    expect(ttl).toBeGreaterThan(8 * 60_000);
    expect(ttl).toBeLessThanOrEqual(10 * 60_000);
    const url = new URL(String(d["url"]));
    const ref = decodeURIComponent(url.pathname.split("/files/")[1]!);
    expect(ref).toBe(await k.ref(f.id));
    expect(
      k.t.objects.verifySigned(ref, Number(url.searchParams.get("exp")), String(url.searchParams.get("sig"))),
    ).toBe(true);
    expect(
      await k.t.n("select count(*) as n from audit_events where action = 'object.sign' and target_id = $1", [ref]),
    ).toBe(1);
    expect((await k.inStore(w, ref))!.mime).toBe("application/octet-stream");
    const svg = await k.upload(w.writer, { name: "図.svg", mime: "image/svg+xml", body: Buffer.from("<svg/>") });
    expect((await k.inStore(w, await k.ref(svg.id)))!.mime).toBe("application/octet-stream");
    const png = await k.upload(w.writer, { name: "図.png", mime: "image/png" });
    expect((await k.inStore(w, await k.ref(png.id)))!.mime).toBe("image/png");

    const other = await k.world("開く別の会社");
    const half = await k.data<Begun>(await k.ask(w.writer), 201);
    const halfId = String(
      (
        await k.q("select id from attachments where upload_token_hash = $1", [
          createHash("sha256").update(tokenOf(half.done_url)).digest("hex"),
        ])
      )[0]!["id"],
    );
    const gone = await k.seed(w.writer);
    await k.t.f.admin.query("update attachments set deleted_at = now() where id = $1", [gone]);
    for (const [who, id] of [
      [w.mate, f.id],
      [other.writer, f.id],
      [w.writer, halfId],
      [w.writer, await k.seed(w.writer, { expired: true })],
      [w.writer, gone],
      [w.writer, randomUUID()],
    ] as const) {
      const no = await open(who, id);
      expect(no.status).toBe(404);
      expect(await no.json()).toEqual({ error: "not_found", code: "NOT_FOUND" });
    }
  });
});

describe("K-2066 落ちた時・片付け・行の守り", () => {
  it("K2066-AP-012 DB か置き場が使えない：求める・決まり・開く・外すは 503 E-PAGE-003。行を残さず、ログに名前・印・参照を出さない", async () => {
    const x = await k.world("落ちる");
    const logs: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
    try {
      const fix = await k.t.breakWrites("attachments", { tenant_id: x.tenantId });
      try {
        const r = await k.ask(x.writer, { name: "ひみつの名前.pdf" });
        expect([r.status, await k.codeOf(r)]).toEqual([503, "E-PAGE-003"]);
      } finally {
        await fix();
      }
      expect(await drafts(x.tenantId)).toBe(0);
      const down = () => Promise.reject(new Error("つなげない ひみつの名前"));
      const pool = { connect: down, query: down } as unknown as pg.Pool;
      const args = {
        ctx: ctxOf(x.writer),
        id: randomUUID(),
        c: { req: { param: () => randomUUID() } },
      } as unknown as HookArgs;
      const objects = { signUrl: () => Promise.reject(new Error("置き場")) };
      const file = { appPool: pool, objects, baseUrl: "http://x.test" };
      for (const h of [
        createGetAttachmentRules(pool),
        createGetAttachmentFile(file, "member"),
        createGetAttachmentFile(file, "guest"),
        createRemoveTicketAttachment(pool),
      ])
        expect(await h(args)).toMatchObject({ status: 503, body: { code: "E-PAGE-003" } });
      const f = await k.upload(x.writer, { name: "ひみつの名前.pdf" });
      const broken = createGetAttachmentFile({ appPool: k.t.f.pool, objects, baseUrl: "http://x.test" }, "member");
      expect((await broken({ ...args, id: f.id })).status).toBe(503);
    } finally {
      spy.mockRestore();
    }
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toMatch(/ひみつの名前|tenants\//);
  });

  it("K2066-AP-013 片付け：消した物・期限の過ぎた下書き・上げ途中で終わった物を置き場から消し、行に印を付ける。使っている物・同じ実体を指す行（複製）が残る物・ほかの会社の物は残す。消せなかった物は次の回に残る", async () => {
    const x = await k.world("片付け");
    const keep = await k.upload(x.writer);
    const dead = await k.upload(x.writer);
    const late = await k.upload(x.writer);
    const shared = await k.upload(x.writer);
    const copy = await k.seed(x.writer, { ref: await k.ref(shared.id) });
    const refs = {
      keep: await k.ref(keep.id),
      dead: await k.ref(dead.id),
      late: await k.ref(late.id),
      shared: await k.ref(shared.id),
    };
    await resetWorkIdle(); // 上げ先を求めた時の片付けが終わってから準備する
    await k.t.f.admin.query("update attachments set deleted_at = now() where id = any($1::uuid[])", [
      [dead.id, shared.id],
    ]);
    await k.t.f.admin.query("update attachments set upload_expires_at = now() - interval '1 minute' where id = $1", [
      late.id,
    ]);
    const failing = {
      appPool: k.t.f.pool,
      objects: { delete: async () => ({ status: "failed", reason: "", handoff: "" }) as const },
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await sweepAttachments(failing, ctxOf(x.writer));
    spy.mockRestore();
    expect((await k.row(dead.id))["storage_ref"]).toBe(refs.dead);
    await sweepAttachments({ appPool: k.t.f.pool, objects: k.t.objects }, ctxOf(w.writer));
    expect(await k.inStore(x, refs.dead)).not.toBeNull();
    await sweepAttachments({ appPool: k.t.f.pool, objects: k.t.objects }, ctxOf(x.writer));
    expect(await k.inStore(x, refs.dead)).toBeNull();
    expect(await k.inStore(x, refs.late)).toBeNull();
    expect(await k.inStore(x, refs.keep)).not.toBeNull();
    expect(await k.inStore(x, refs.shared)).not.toBeNull();
    for (const id of [dead.id, late.id]) {
      const r = await k.row(id);
      expect(r["storage_ref"]).toBeNull();
      expect(r["deleted_at"]).toBeTruthy();
    }
    expect((await k.row(copy))["storage_ref"]).toBe(refs.shared);
    expect((await open(x.writer, keep.id)).status).toBe(200);
  });

  it("K2066-AP-014 行の守り：業務の接続では、ほかの人のまだ付けていない物の行が読めない（本人は読める）。決まりの表は自分の会社の行だけが読め、書けない（42501）", async () => {
    const x = await k.world("守り");
    const f = await k.upload(x.writer);
    const seen = (p: Person) =>
      withTenant(
        k.t.f.pool,
        ctxOf(p),
        async (cl) => (await cl.query("select id from attachments where id = $1", [f.id])).rowCount,
      );
    expect(await seen(x.writer)).toBe(1);
    expect(await seen(x.mate)).toBe(0);
    expect(await seen(w.writer)).toBe(0);
    await k.rules(x.tenantId, { max_files: 3 });
    const rows = await withTenant(k.t.f.pool, ctxOf(x.writer), async (cl) =>
      (await cl.query<{ tenant_id: string }>("select tenant_id from attachment_settings")).rows.map((r) => r.tenant_id),
    );
    expect(rows).toEqual([x.tenantId]);
    await expect(
      withTenant(k.t.f.pool, ctxOf(x.writer), (cl) => cl.query("update attachment_settings set max_files = 99")),
    ).rejects.toMatchObject({ code: "42501" });
  });
});
