// K-2063 DPA の雛形（PDF）：口 4 本（startOpsDpaUpload・POST /api/v1/ops/disclosure/dpa/uploads／placeOpsDpaTemplate・POST /api/v1/ops/disclosure/dpa／
//   getOpsDpaFile・GET /api/v1/ops/disclosure/dpa/file／getWorkspaceDpa・GET /api/v1/workspace/dpa）と DB の関数（20261230110000_dpa_templates.sql）。
//   本物の DB・本物の口の入口・試験だけの置き場（一時のフォルダ）。上げ先と、期限つき URL の受け口も本物を立てて叩く。
//   行 ID（K2063-AP-…）は 11_tickets/K-2063.md の行の表と 1 対 1。土台は ops-act.harness.ts（K-969）。
//   版・サブプロセッサ・雛形・上げ途中の行・設定の行は共用の DB の物なので、beforeAll で写しを取って消し、afterAll で元に戻す（G-10）。
//   運営の記録は追記専用なので消さず、前の数との差で数える。PDF はその場で作る最小の物（本文に「試験用」）で、本物の雛形は使わない
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { withTenant, type TenantContext } from "@kaname/db/context";
import { createRepository } from "@kaname/db/repository";
import { FILES_MOUNT, ObjectStore, refOf } from "@kaname/storage";
import { localDriver } from "@kaname/storage/local";
import { agentRoutes } from "../../../src/auth/agent.js";
import { register } from "../../../src/hooks/dpa-template.js";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { uploadRoute } from "../../../src/uploads/route.js";
import type { Person } from "../fixture.js";
import { startOpsAct, type OpsAct } from "./ops-act.harness.js";
import { OPS_TENANT } from "./ops-ws.harness.js";

type Row = Record<string, unknown>;
type Ws = Awaited<ReturnType<OpsAct["ws"]>>;
type Call = { r: Response; j: Row & { data?: unknown; code?: unknown; details?: unknown; detail?: unknown } };
interface Begun {
  upload_url: string;
  token: string;
  expires_at: string;
}

const BASE = "http://api.k2063.test";
const UPLOADS = `${BASE}/api/uploads`;
const PATH = "/ops/disclosure";
const START = "/ops/disclosure/dpa/uploads";
const PLACE = "/ops/disclosure/dpa";
const FILE = "/ops/disclosure/dpa/file";
const WS_DPA = "/workspace/dpa";
const PDF_TYPE = "application/pdf";
const NAME = "DPA雛形_試験用.pdf";
const NOTE = "法務の確認済み（試験用）";
const DAY = "2026-12-20";
const NOTICE_LIKE = "開示資料を第%";
const TABLES = ["disclosure_versions", "subprocessors", "dpa_templates", "dpa_uploads"] as const;
const DPA_KEYS = ["checked_note", "checked_on", "file_name", "live", "placed_at", "placed_by_name", "size", "version"];
const WS_KEYS = ["expires_at", "file_name", "released_at", "size", "url", "version"];
const PLACE_FN = "app.ops_dpa_template_place(jsonb, text, text, bigint, text, date, text)";
const HERE = dirname(fileURLToPath(import.meta.url));
const CONTENT = join(HERE, "../../../src/features/F12/ops-disclosure/content.generated.json");
const SECTIONS = (JSON.parse(readFileSync(CONTENT, "utf8")) as { sections: unknown[] }).sections;

/** 最小の PDF。mark を変えると中身が変わる */
const pdf = (mark = "1"): Buffer =>
  Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n% 試験用 ${mark}\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
    "utf8",
  );
const sha = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");

let t: OpsAct;
let ops: Person;
let ops2: Person;
let reader: Person;
let a: Ws;
let b: Ws;
let plain: Person;
let store: ObjectStore;
const driver = localDriver(mkdtempSync(join(tmpdir(), "k2063-obj-")));
let saved: Record<string, unknown[]> = {};
let maxBytes = 0;
let startedAt = "";
let opsNo = 0;

beforeAll(async () => {
  t = await startOpsAct("k2063", ["ops-disclosure"]);
  store = new ObjectStore(await createRepository(t.f.pool), driver, { signingSecret: "k2063-test-files" });
  const deps = { appPool: t.f.pool, objects: store, config: { baseUrl: BASE } } as unknown as HookDeps;
  Object.assign(t.f.hooks, register.make(deps));
  startedAt = (await t.row<{ now: string }>("select now()::text as now"))!.now;
  reader = await t.ops("受付", ["inquiry"]);
  a = await t.ws("雛形 A");
  b = await t.ws("雛形 B");
  plain = await t.member(a, "ふつうの人");
  maxBytes = await t.n("select dpa_max_bytes as n from disclosure_settings where tenant_id = $1", [OPS_TENANT]);
  for (const table of TABLES)
    saved = {
      ...saved,
      [table]: (await t.f.admin.query(`select to_jsonb(x) as j from ${table} x`)).rows.map((r) => r.j),
    };
});
// 書く口の上限に当たらないよう、試験ごとに新しい運営の人で呼ぶ
beforeEach(async () => {
  opsNo += 1;
  ops = await t.ops(`置く高本${opsNo}`, ["notice"]);
  ops2 = await t.ops(`置く佐野${opsNo}`, ["notice"]);
  await reset();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  if (!t) return;
  await reset();
  await t.f.admin.query(
    "delete from notices where tenant_id = $1 and created_at >= $2::timestamptz and title like $3",
    [OPS_TENANT, startedAt, NOTICE_LIKE],
  );
  for (const table of TABLES)
    for (const j of saved[table] ?? [])
      await t.f.admin.query(`insert into ${table} select * from jsonb_populate_record(null::${table}, $1::jsonb)`, [
        JSON.stringify(j),
      ]);
  await t.close();
});

const setMax = (n: number) =>
  t.f.admin.query("update disclosure_settings set dpa_max_bytes = $1 where tenant_id = $2", [n, OPS_TENANT]);
async function reset(): Promise<void> {
  for (const table of TABLES) await t.f.admin.query(`delete from ${table} where tenant_id = $1`, [OPS_TENANT]);
  await setMax(maxBytes);
}
const call = async (who: Person | null, method: string, path: string, body?: unknown): Promise<Call> => {
  const r = await t.act(who, method, path, body);
  return { r, j: (await t.json(r)) as Call["j"] };
};
const data = async (who: Person = ops): Promise<Row> => (await call(who, "GET", PATH)).j.data as Row;
const start = (o: Row = {}, who: Person | null = ops) =>
  call(who, "POST", START, { name: NAME, content_type: PDF_TYPE, size: pdf().length, ...o });
const place = (token: string, o: Row = {}, who: Person | null = ops) =>
  call(who, "POST", PLACE, { token, checked_on: DAY, checked_note: NOTE, ...o });
/** ブラウザが上げ先に直に置く */
const put = (url: string, body: Buffer, type = PDF_TYPE): Promise<Response> =>
  Promise.resolve(
    uploadRoute({ appPool: t.f.pool, objects: store }).request(url.slice(UPLOADS.length), {
      method: "PUT",
      headers: { "content-type": type },
      body: new Uint8Array(body),
    }),
  );
/** 上げ先を求めて、置く（まだ版にしない） */
async function upload(body: Buffer = pdf(), who: Person = ops): Promise<Begun> {
  const s = await start({ size: body.length }, who);
  expect(s.r.status, JSON.stringify(s.j)).toBe(201);
  const begun = s.j.data as Begun;
  expect((await put(begun.upload_url, body)).status).toBe(200);
  return begun;
}
/** 上げて、新しい版にする。答えの data */
async function placed(body: Buffer = pdf(), who: Person = ops): Promise<Row> {
  const p = await place((await upload(body, who)).token, {}, who);
  expect(p.r.status, JSON.stringify(p.j)).toBe(200);
  return p.j.data as Row;
}
const versionsOf = (d: Row): Row[] => d["versions"] as Row[];
const draftOf = (d: Row): Row | undefined => versionsOf(d).find((v) => v["state"] === "draft");
const liveOf = (d: Row): Row => versionsOf(d).find((v) => v["state"] === "live")!;
const dpaOf = (d: Row): Row => d["dpa"] as Row;
async function release(): Promise<Row> {
  const draft = draftOf(await data());
  expect(draft, "出せる差分が在る").toBeTruthy();
  const p = await call(ops, "POST", `${PATH}/versions`, { content_hash: draft!["content_hash"] });
  expect(p.r.status, JSON.stringify(p.j)).toBe(200);
  return p.j.data as Row;
}
const wsDpa = async (who: Person = a.admin): Promise<Row | null> => {
  const { r, j } = await call(who, "GET", WS_DPA);
  expect(r.status, JSON.stringify(j)).toBe(200);
  return (j.data as { dpa: Row | null }).dpa;
};
/** 期限つき URL の受け口（GET /api/auth-ext/files/:ref）を同じ置き場で立てて叩く */
const open = (url: unknown): Promise<Response> => {
  const u = new URL(String(url));
  expect([u.origin, u.pathname.startsWith(`${FILES_MOUNT}/files/`)]).toEqual([BASE, true]);
  const app = agentRoutes({ appPool: t.f.pool, resolve: async () => null, objects: store, baseUrl: BASE });
  return Promise.resolve(app.request(`http://localhost${u.pathname.slice(FILES_MOUNT.length)}${u.search}`));
};
const bytes = async (r: Response): Promise<string> => {
  expect(r.status).toBe(200);
  return sha(Buffer.from(await r.arrayBuffer()));
};
const templates = () => t.n("select count(*) as n from dpa_templates where tenant_id = $1", [OPS_TENANT]);
const uploads = () => t.n("select count(*) as n from dpa_uploads where tenant_id = $1", [OPS_TENANT]);
const audits = (action: string) => t.n("select count(*) as n from ops_audit_events where action = $1", [action]);
const written = async () => [
  await templates(),
  await uploads(),
  await audits("disclosure.dpa_upload"),
  await audits("disclosure.dpa_place"),
];
const uploadRef = async (token: string): Promise<string> =>
  (await t.row<{ r: string }>("select upload_ref as r from dpa_uploads where token_hash = $1", [sha(token)]))!.r;
const code = (x: Call) => [x.r.status, x.j.code];

describe("K-2063 上げ始める", () => {
  it("K2063-AP-001 上げ先を求める：201・no-store・3 欄だけ・上げ先は口の住所の下・期限は 10 分・行が持つのは印の sha256 だけで参照は運営の会社の物・運営の記録に disclosure.dpa_upload が 1 行（payload は size だけ）", async () => {
    const before = await audits("disclosure.dpa_upload");
    const { r, j } = await start();
    expect(r.status, JSON.stringify(j)).toBe(201);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const d = j.data as Begun;
    expect(Object.keys(d).sort()).toEqual(["expires_at", "token", "upload_url"]);
    expect(d.upload_url.startsWith(`${UPLOADS}/local?`)).toBe(true);
    expect(Math.abs(Date.parse(d.expires_at) - Date.now() - 600_000)).toBeLessThan(60_000);
    const row = (await t.row("select * from dpa_uploads where token_hash = $1", [sha(d.token)]))!;
    expect(row).toMatchObject({ tenant_id: OPS_TENANT, member_id: ops.id, file_name: NAME, placed_at: null });
    expect(String(row["upload_ref"]).startsWith(`tenants/${OPS_TENANT}/`)).toBe(true);
    expect(JSON.stringify(row)).not.toContain(d.token);
    expect(await audits("disclosure.dpa_upload")).toBe(before + 1);
    const ev = await t.row<{ payload: Row }>(
      "select payload from ops_audit_events where action = 'disclosure.dpa_upload' and target_id = $1",
      [row["id"]],
    );
    expect(ev!.payload).toEqual({ size: pdf().length });
  });

  it("K2063-AP-002 入口：ログインなしは運営の 3 本が 401・会社の管理者は 403・お知らせを持たない運営の人は上げる・置くが 403 で、開くは 200・何も増えない", async () => {
    await placed();
    const { token } = await upload(pdf("2"));
    const before = await written();
    for (const [who, status] of [
      [null, 401],
      [a.admin, 403],
      [reader, 403],
    ] as const) {
      expect((await start({}, who)).r.status).toBe(status);
      expect((await start({ content_type: "image/png" }, who)).r.status).toBe(status);
      expect((await place(token, {}, who)).r.status).toBe(status);
      expect((await call(who, "GET", FILE)).r.status).toBe(who === reader ? 200 : status);
    }
    expect(await written()).toEqual(before);
  });

  it("K2063-AP-003 PDF と名乗らない：422 E-DISC-008（欄なし）・行も記録も増えない", async () => {
    const before = await written();
    for (const content_type of ["image/png", "application/octet-stream", "application/pdfx"]) {
      const x = await start({ content_type });
      expect(code(x), content_type).toEqual([422, "E-DISC-008"]);
      expect(x.j.details).toBeUndefined();
    }
    expect(await written()).toEqual(before);
  });

  it("K2063-AP-004 大きさの境：設定の上限ちょうどは 201・1 バイト超えると 422 E-DISC-009（detail は max_bytes）・設定の値は読む口の dpa_max_bytes と同じ", async () => {
    await setMax(500);
    expect((await data())["dpa_max_bytes"]).toBe(500);
    expect((await start({ size: 500 })).r.status).toBe(201);
    const before = await written();
    const x = await start({ size: 501 });
    expect(code(x)).toEqual([422, "E-DISC-009"]);
    expect(x.j.detail).toEqual({ max_bytes: 500 });
    expect(await written()).toEqual(before);
  });

  it("K2063-AP-005 体の形：欄が無い・空・長すぎる・大きさが 0 や小数や字・知らない欄は 422 VALIDATION_ERROR・行は増えない", async () => {
    const ok: Row = { name: NAME, content_type: PDF_TYPE, size: 10 };
    const bad: Row[] = [
      { content_type: PDF_TYPE, size: 10 },
      { name: NAME, size: 10 },
      { name: NAME, content_type: PDF_TYPE },
      { ...ok, name: "" },
      { ...ok, name: "あ".repeat(256) },
      { ...ok, size: 0 },
      { ...ok, size: 1.5 },
      { ...ok, size: "大きい" },
      { ...ok, extra: 1 },
    ];
    for (const body of bad)
      expect(code(await call(ops, "POST", START, body)), JSON.stringify(body).slice(0, 60)).toEqual([
        422,
        "VALIDATION_ERROR",
      ]);
    expect(await uploads()).toBe(0);
  });
});

describe("K-2063 置く", () => {
  it("K2063-AP-006 置く：200・dpa は 8 欄で第 1 版・確認の日と中身と置いた人・live false・行の大きさと sha256 は PDF と同じ・上げ先の物は消えて新しい参照に同じ中身・運営の記録に disclosure.dpa_place が 1 行（payload は sha256・size・version）", async () => {
    const before = await audits("disclosure.dpa_place");
    const body = pdf();
    const begun = await upload(body);
    const from = await uploadRef(begun.token);
    const { r, j } = await place(begun.token);
    expect(r.status, JSON.stringify(j)).toBe(200);
    const d = j.data as Row;
    expect(Object.keys(dpaOf(d)).sort()).toEqual(DPA_KEYS);
    expect(dpaOf(d)).toMatchObject({
      version: 1,
      file_name: NAME,
      size: body.length,
      checked_on: DAY,
      checked_note: NOTE,
      live: false,
    });
    expect(String(dpaOf(d)["placed_by_name"])).toContain("置く高本");
    expect(Math.abs(Date.parse(String(dpaOf(d)["placed_at"])) - Date.now())).toBeLessThan(60_000);
    const row = (await t.row("select * from dpa_templates where tenant_id = $1", [OPS_TENANT]))!;
    expect([Number(row["size"]), row["sha256"], row["placed_by"]]).toEqual([body.length, sha(body), ops.id]);
    expect(row["storage_ref"]).not.toBe(from);
    expect(await driver.get(from)).toBeNull();
    expect(sha(Buffer.from((await driver.get(String(row["storage_ref"])))!.body))).toBe(sha(body));
    expect(await audits("disclosure.dpa_place")).toBe(before + 1);
    const ev = await t.row<{ payload: Row }>(
      "select payload from ops_audit_events where action = 'disclosure.dpa_place' and target_id = $1",
      [row["id"]],
    );
    expect(ev!.payload).toEqual({ version: 1, size: body.length, sha256: sha(body) });
    expect(JSON.stringify(j)).not.toContain(String(row["storage_ref"]));
  });

  it("K2066-AP-078 新しい版にした後は、期限の内でも同じ上げ先への PUT が 403 で、置き場に何も残らない。版にする前の置き直しは 200 で、そのまま版にできる", async () => {
    const body = pdf();
    const begun = await upload(body);
    const ref = await uploadRef(begun.token);
    expect((await put(begun.upload_url, body)).status).toBe(200);
    expect((await place(begun.token)).r.status).toBe(200);
    expect(await driver.get(ref)).toBeNull();
    expect((await put(begun.upload_url, body)).status).toBe(403);
    expect(await driver.get(ref)).toBeNull();
    expect(await templates()).toBe(1);
  });

  it("K2063-AP-007 中身が PDF でない（頭が違う・終わりの印が無い・終わりの印が遠い）：422 E-DISC-008・置いた物は消える・版も記録も増えない・同じ印でもう一度は 409", async () => {
    const before = await audits("disclosure.dpa_place");
    const ok = pdf();
    for (const body of [
      Buffer.concat([Buffer.from("x"), ok]),
      Buffer.from("%PDF-1.4\n試験用 終わりの印が無い\n"),
      Buffer.concat([ok, Buffer.alloc(1100, 0x20)]),
    ]) {
      const begun = await upload(body);
      const ref = await uploadRef(begun.token);
      expect(code(await place(begun.token))).toEqual([422, "E-DISC-008"]);
      expect(await driver.get(ref)).toBeNull();
      expect(code(await place(begun.token))).toEqual([409, "E-DISC-010"]);
    }
    expect([await templates(), await audits("disclosure.dpa_place")]).toEqual([0, before]);
  });

  it("K2063-AP-008 上げた後に上限が下がった：422 E-DISC-009（detail は max_bytes）・置いた物は消える・版は増えない", async () => {
    const begun = await upload();
    const ref = await uploadRef(begun.token);
    await setMax(20);
    const x = await place(begun.token);
    expect(code(x)).toEqual([422, "E-DISC-009"]);
    expect(x.j.detail).toEqual({ max_bytes: 20 });
    expect(await driver.get(ref)).toBeNull();
    expect(await templates()).toBe(0);
  });

  it("K2063-AP-009 使えない印：使い回し・期限切れ・ほかの人の印・知らない印・形の違う印・まだ上がっていない は 409 E-DISC-010・版は増えない（ほかの人が試しても本人の印は使える）", async () => {
    const used = await upload();
    expect((await place(used.token)).r.status).toBe(200);
    const expired = await upload(pdf("期限"));
    await t.f.admin.query("update dpa_uploads set expires_at = now() - interval '1 second' where token_hash = $1", [
      sha(expired.token),
    ]);
    const notYet = (await start()).j.data as Begun;
    const mine = await upload(pdf("本人"));
    const before = [await templates(), await audits("disclosure.dpa_place")];
    for (const [label, x] of [
      ["使い回し", await place(used.token)],
      ["期限切れ", await place(expired.token)],
      ["まだ上がっていない", await place(notYet.token)],
      ["ほかの人", await place(mine.token, {}, ops2)],
      ["知らない印", await place("A".repeat(43))],
      ["形が違う", await place("x")],
    ] as const)
      expect(code(x), label).toEqual([409, "E-DISC-010"]);
    expect([await templates(), await audits("disclosure.dpa_place")]).toEqual(before);
    expect((await place(mine.token)).r.status).toBe(200);
  });

  it("K2063-AP-010 名乗りと違う大きさ：上げ先は 403 で受けない・置き場に違う大きさの物が在っても 409 E-DISC-010 で消える・版は増えない", async () => {
    const begun = (await start()).j.data as Begun;
    expect((await put(begun.upload_url, pdf("長い長い印"))).status).toBe(403);
    const ref = await uploadRef(begun.token);
    const other = pdf("長い長い印");
    await driver.put(ref, new Uint8Array(other), { size: other.length, contentType: PDF_TYPE, expiresAt: null });
    expect(code(await place(begun.token))).toEqual([409, "E-DISC-010"]);
    expect(await driver.get(ref)).toBeNull();
    expect(await templates()).toBe(0);
  });

  it("K2063-AP-011 置く時の体の形：確認の日が無い・形が違う・無い日・先の日、中身が無い・空白だけ・201 字、知らない欄は 422 VALIDATION_ERROR・印は使われず、直して置ける", async () => {
    const { token } = await upload();
    const ok: Row = { token, checked_on: DAY, checked_note: NOTE };
    const bad: Row[] = [
      { token, checked_note: NOTE },
      { ...ok, checked_on: "2026/12/20" },
      { ...ok, checked_on: "2027-02-30" },
      { ...ok, checked_on: new Date(Date.now() + 40 * 3600e3).toISOString().slice(0, 10) }, // 先の日
      { token, checked_on: DAY },
      { ...ok, checked_note: "  " },
      { ...ok, checked_note: "あ".repeat(201) },
      { checked_on: DAY, checked_note: NOTE },
      { ...ok, storage_ref: "x" },
    ];
    for (const body of bad)
      expect(code(await call(ops, "POST", PLACE, body)), JSON.stringify(Object.keys(body))).toEqual([
        422,
        "VALIDATION_ERROR",
      ]);
    expect(await templates()).toBe(0);
    expect((await place(token)).r.status).toBe(200);
  });

  it("K2063-AP-012 差し替え：第 2 版になり、前の行も前の PDF も残る・運営が開くと新しい PDF", async () => {
    await placed(pdf("1"));
    const d = await placed(pdf("2"));
    expect(dpaOf(d)["version"]).toBe(2);
    const rows = (
      await t.f.admin.query<{ version: number; storage_ref: string }>(
        "select version, storage_ref from dpa_templates where tenant_id = $1 order by version",
        [OPS_TENANT],
      )
    ).rows;
    expect(rows.map((x) => x.version)).toEqual([1, 2]);
    for (const [i, x] of rows.entries())
      expect(sha(Buffer.from((await driver.get(x.storage_ref))!.body))).toBe(sha(pdf(String(i + 1))));
    const f = await call(ops, "GET", FILE);
    const opened = await open((f.j.data as Row)["url"]);
    // その場で開き、保存すると置いた時の名前になる（K-2066）
    expect(opened.headers.get("content-type")).toBe(PDF_TYPE);
    expect(opened.headers.get("content-disposition")).toMatch(/^inline; /);
    expect(opened.headers.get("content-disposition")).toContain(`filename*=UTF-8''${encodeURIComponent(NAME)}`);
    expect(await bytes(opened)).toBe(sha(pdf("2")));
  });

  it("K2063-AP-013 同時に：2 人が別の物を置くと両方 200 で第 1 版と第 2 版・同じ印の 2 本は 200 と 409 E-DISC-010 が 1 つずつで版は 1 つだけ増える", async () => {
    const [x, y] = [await upload(pdf("x")), await upload(pdf("y"), ops2)];
    const both = await Promise.all([place(x.token), place(y.token, {}, ops2)]);
    expect(both.map((z) => z.r.status)).toEqual([200, 200]);
    const list = await t.f.admin.query<{ version: number }>(
      "select version from dpa_templates where tenant_id = $1 order by version",
      [OPS_TENANT],
    );
    expect(list.rows.map((z) => z.version)).toEqual([1, 2]);
    const same = await upload(pdf("z"));
    const twice = await Promise.all([place(same.token), place(same.token)]);
    expect(twice.map((z) => z.r.status).sort()).toEqual([200, 409]);
    expect(twice.map((z) => z.j.code).filter(Boolean)).toEqual(["E-DISC-010"]);
    expect(await templates()).toBe(3);
  });

  it("K2063-AP-014 置き場が落ちた：上げ先が作れない・読めない・置き直せない はどれも 503 E-PAGE-003・版は増えず、直れば同じ印で置ける", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const boom = () => Promise.reject(new Error("置き場が落ちた"));
    vi.spyOn(store, "presignPut").mockImplementationOnce(boom);
    expect(code(await start())).toEqual([503, "E-PAGE-003"]);
    const { token } = await upload();
    vi.spyOn(store, "get").mockImplementationOnce(boom);
    expect(code(await place(token)), "読めない").toEqual([503, "E-PAGE-003"]);
    vi.spyOn(store, "put").mockImplementationOnce(boom);
    expect(code(await place(token)), "置き直せない").toEqual([503, "E-PAGE-003"]);
    expect(await templates()).toBe(0);
    expect((await place(token)).r.status).toBe(200);
  });

  it("K2063-AP-015 DB が落ちた：版を書く関数が使えないと 503 E-PAGE-003・置き直した物は消え、版も記録も増えず、直れば同じ印で置ける", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { token } = await upload();
    const puts = vi.spyOn(store, "put");
    const before = await audits("disclosure.dpa_place");
    const restore = await t.breakFn(PLACE_FN);
    try {
      expect(code(await place(token))).toEqual([503, "E-PAGE-003"]);
    } finally {
      await restore();
    }
    const out = (await puts.mock.results[0]!.value) as { status: string; value: { ref: string } };
    expect(out.status).toBe("done");
    expect(await driver.get(out.value.ref)).toBeNull();
    expect([await templates(), await audits("disclosure.dpa_place")]).toEqual([0, before]);
    expect((await place(token)).r.status).toBe(200);
  });

  it("K2063-AP-016 漏らさない：断りと失敗のログと答えに、印・ファイルの名前・置き場の参照・PDF の中身が出ない", async () => {
    const lines: unknown[] = [];
    for (const m of ["error", "warn", "log", "info"] as const)
      vi.spyOn(console, m).mockImplementation((...x: unknown[]) => void lines.push(...x));
    const { token } = await upload();
    const ref = await uploadRef(token);
    vi.spyOn(store, "get").mockImplementationOnce(() => Promise.reject(new Error(`${ref} ${NAME}`)));
    const failed = await place(token);
    expect(failed.r.status).toBe(503);
    const restore = await t.breakFn(PLACE_FN);
    let refused: Call;
    try {
      refused = await place(token);
    } finally {
      await restore();
    }
    expect(lines.length).toBeGreaterThan(0);
    const all = `${lines.map(String).join("\n")}\n${JSON.stringify([failed.j, refused.j])}`;
    for (const secret of [token, sha(token), ref, NAME, "%PDF-"]) expect(all).not.toContain(secret);
  });
});

describe("K-2063 版に結ぶ", () => {
  it("K2063-AP-017 雛形が無い間：dpa は null・開く口は 404 NOT_FOUND（欄なし）・中身のハッシュは「設計の節＋サブプロセッサの節」だけのハッシュと同じ（前からの版と 1 文字も変わらない）・出した版の dpa_ref は null", async () => {
    const d = await data();
    expect(d["dpa"]).toBeNull();
    const none = await call(ops, "GET", FILE);
    expect(code(none)).toEqual([404, "NOT_FOUND"]);
    expect(none.j.details).toBeUndefined();
    const old = { sections: [...SECTIONS, { key: "subprocessors", title: "サブプロセッサ", items: [] }] };
    const h = await t.row<{ h: string }>("select encode(sha256(convert_to($1::jsonb::text, 'UTF8')), 'hex') as h", [
      JSON.stringify(old),
    ]);
    expect(draftOf(d)!["content_hash"]).toBe(h!.h);
    const live = liveOf(await release());
    const row = await t.row<{ dpa_ref: unknown }>("select dpa_ref from disclosure_versions where id = $1", [
      live["id"],
    ]);
    expect(row!.dpa_ref).toBeNull();
    expect((await data())["has_diff"]).toBe(false);
  });

  it("K2063-AP-018 置くと差分が出る：公開中の版が在る時、下書きは「DPA の雛形に 第 1 版 を追加」・差し替えの後は「第 2 版 を追加・第 1 版 を外した」・節は最後に 1 つ・出すと live true で差分なし", async () => {
    await release();
    const one = await placed(pdf("1"));
    expect([one["has_diff"], draftOf(one)!["summary"]]).toEqual([true, "DPA の雛形に 第 1 版 を追加"]);
    const out = await release();
    expect([out["has_diff"], dpaOf(out)["live"]]).toEqual([false, true]);
    const db = await t.row<{ last: unknown; same: boolean }>(
      `select v.content->'sections'->-1 as last, v.dpa_ref = d.storage_ref as same
         from disclosure_versions v join dpa_templates d on d.version = 1 and d.tenant_id = v.tenant_id where v.id = $1`,
      [liveOf(out)["id"]],
    );
    expect(db).toEqual({
      last: { key: "dpa", title: "DPA の雛形", items: [{ key: "v1", label: "第 1 版" }] },
      same: true,
    });
    const two = await placed(pdf("2"));
    expect([dpaOf(two)["live"], draftOf(two)!["summary"]]).toEqual([
      false,
      "DPA の雛形に 第 2 版 を追加・DPA の雛形から 第 1 版 を外した",
    ]);
  });

  it("K2063-AP-019 会社に見えるのは出した後だけ：置いただけでは null・出すと 6 欄と同じ PDF・差し替えても出すまでは前の PDF・出すと新しい PDF・別の会社にも同じ物・参照や確認の中身は答えに無い", async () => {
    expect(await wsDpa()).toBeNull();
    await placed(pdf("1"));
    expect(await wsDpa()).toBeNull();
    const live = liveOf(await release());
    const one = (await wsDpa())!;
    expect(Object.keys(one).sort()).toEqual(WS_KEYS);
    expect(one).toMatchObject({ version: 1, file_name: NAME, size: pdf("1").length, released_at: live["released_at"] });
    const res = await open(one["url"]);
    expect(res.headers.get("content-type")).toBe(PDF_TYPE);
    expect(await bytes(res)).toBe(sha(pdf("1")));
    expect(JSON.stringify(one)).not.toContain(NOTE);
    await placed(pdf("2"));
    const still = (await wsDpa())!;
    expect([still["version"], await bytes(await open(still["url"]))]).toEqual([1, sha(pdf("1"))]);
    await release();
    for (const who of [a.admin, b.admin]) {
      const two = (await wsDpa(who))!;
      expect([two["version"], await bytes(await open(two["url"]))]).toEqual([2, sha(pdf("2"))]);
    }
  });

  it("K2063-AP-020 戻す：前の版に戻すと会社には前の雛形が出る・雛形の無い版に戻すと null・運営の今の雛形はそのままで live false", async () => {
    const bare = liveOf(await release());
    await placed(pdf("1"));
    const first = liveOf(await release());
    await placed(pdf("2"));
    await release();
    const back = await call(ops, "POST", `${PATH}/versions/${String(first["id"])}/revert`, {});
    expect(back.r.status, JSON.stringify(back.j)).toBe(200);
    expect(dpaOf(back.j.data as Row)).toMatchObject({ version: 2, live: false });
    const shown = (await wsDpa())!;
    expect([shown["version"], await bytes(await open(shown["url"]))]).toEqual([1, sha(pdf("1"))]);
    expect((await call(ops, "POST", `${PATH}/versions/${String(bare["id"])}/revert`, {})).r.status).toBe(200);
    expect(await wsDpa()).toBeNull();
  });
});

describe("K-2063 開く", () => {
  it("K2063-AP-021 運営が開く：200・no-store・2 欄・お知らせを持たない運営の人も、まだ出していない雛形の同じ PDF を開ける・期限は 10 分で、過ぎた URL と書き換えた URL は 403", async () => {
    await placed();
    const { r, j } = await call(reader, "GET", FILE);
    expect(r.status, JSON.stringify(j)).toBe(200);
    expect(r.headers.get("cache-control") ?? "").toContain("no-store");
    const d = j.data as Row;
    expect(Object.keys(d).sort()).toEqual(["expires_at", "url"]);
    expect(Math.abs(Date.parse(String(d["expires_at"])) - Date.now() - 600_000)).toBeLessThan(60_000);
    expect(await bytes(await open(d["url"]))).toBe(sha(pdf()));
    expect((await open(`${String(d["url"])}x`)).status).toBe(403);
    vi.spyOn(Date, "now").mockReturnValue(Date.parse(String(d["expires_at"])) + 1000);
    expect((await open(d["url"])).status).toBe(403);
  });

  it("K2063-AP-022 会社の設定を読めない人：ログインなしは 401・ふつうの人は 403（data なし・雛形が在るかも言わない）・問い合わせの字で参照を渡しても公開中の物しか出ない", async () => {
    await placed(pdf("1"));
    await release();
    expect((await call(null, "GET", WS_DPA)).r.status).toBe(401);
    const x = await call(plain, "GET", WS_DPA);
    expect(code(x)).toEqual([403, "FORBIDDEN"]);
    expect(x.j.data).toBeUndefined();
    await placed(pdf("2"));
    const hidden = (await t.row<{ r: string }>("select storage_ref as r from dpa_templates where version = 2"))!.r;
    const { j } = await call(a.admin, "GET", `${WS_DPA}?ref=${encodeURIComponent(hidden)}`);
    expect(JSON.stringify(j)).not.toContain(encodeURIComponent(hidden));
  });

  it("K2063-AP-023 開く側の失敗：関数が使えない・URL が作れない・参照の会社が運営でない は 503・URL を返さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await placed();
    await release();
    const both = async (label: string) => {
      for (const [who, path] of [
        [ops, FILE],
        [a.admin, WS_DPA],
      ] as const) {
        const x = await call(who, "GET", path);
        expect([x.r.status, x.j.data], `${label} ${path}`).toEqual([503, undefined]);
      }
    };
    const back = [await t.breakFn("app.ops_dpa_file()"), await t.breakFn("app.workspace_dpa()")];
    try {
      await both("関数");
    } finally {
      for (const f of back) await f();
    }
    const sign = vi.spyOn(store, "signUrl").mockRejectedValue(new Error("置き場が落ちた"));
    await both("署名");
    sign.mockRestore();
    const foreign = refOf(a.tenantId, "00000000-0000-4000-8000-0000000d9a01");
    await t.f.admin.query("update dpa_templates set storage_ref = $1 where tenant_id = $2", [foreign, OPS_TENANT]);
    await t.f.admin.query("update disclosure_versions set dpa_ref = $1 where tenant_id = $2", [foreign, OPS_TENANT]);
    await both("参照の会社");
  });
});

describe("K-2063 守り（DB）", () => {
  it("K2063-AP-024 会社の人の文脈：2 つの表の select は 0 行・insert は 42501・運営の関数 4 つは 42501／お知らせを持たない運営の人は上げる・読む・置くの関数が 42501／記録の字は人の言葉", async () => {
    await placed();
    const state = (ctx: TenantContext, sql: string, params: unknown[]): Promise<string> =>
      withTenant(t.f.pool, ctx, async (cl) => {
        await cl.query("savepoint s");
        try {
          await cl.query(sql, params);
          return "ok";
        } catch (e) {
          await cl.query("rollback to savepoint s");
          return String((e as { code?: unknown }).code);
        }
      });
    const member: TenantContext = { tenantId: a.tenantId, userId: a.admin.id, role: "member", stepUpAt: null };
    const noNotice: TenantContext = { tenantId: null, userId: reader.id, role: "ops", stepUpAt: null };
    for (const table of ["dpa_templates", "dpa_uploads"])
      expect(
        await withTenant(t.f.pool, member, async (cl) =>
          Number((await cl.query(`select count(*) as n from ${table}`)).rows[0].n),
        ),
        table,
      ).toBe(0);
    const h = "0".repeat(64);
    const ref = refOf(OPS_TENANT, "00000000-0000-4000-8000-0000000d9a02");
    expect(
      await state(
        member,
        `insert into dpa_templates (tenant_id, version, storage_ref, file_name, size, sha256, checked_on, checked_note, placed_by)
         values ($1, 99, $2, 'x.pdf', 1, $3, '2026-12-20', 'x', $4)`,
        [OPS_TENANT, ref, h, a.admin.id],
      ),
    ).toBe("42501");
    expect(
      await state(
        member,
        `insert into dpa_uploads (tenant_id, member_id, token_hash, upload_ref, file_name, size, expires_at)
         values ($1, $2, $3, $4, 'x.pdf', 1, now())`,
        [OPS_TENANT, a.admin.id, h, ref],
      ),
    ).toBe("42501");
    const writes: [string, unknown[]][] = [
      ["select app.ops_dpa_upload_start($1, $2, $3)", ["x.pdf", 1, h]],
      ["select app.ops_dpa_upload_peek($1)", [h]],
      [
        "select app.ops_dpa_template_place($1::jsonb, $2, $3, $4, $5, $6::date, $7)",
        [JSON.stringify({ sections: [] }), h, ref, 1, h, DAY, "x"],
      ],
    ];
    for (const [sql, params] of writes) {
      expect(await state(member, sql, params), sql).toBe("42501");
      expect(await state(noNotice, sql, params), sql).toBe("42501");
    }
    expect(await state(member, "select app.ops_dpa_file()", [])).toBe("42501");
    const labels = await t.row(
      "select app.ops_audit_action_label('disclosure.dpa_upload') as u, app.ops_audit_action_label('disclosure.dpa_place') as p",
    );
    expect(labels).toEqual({ u: "DPA の雛形のアップロードを始めた", p: "DPA の雛形を置いた" });
  });
});
