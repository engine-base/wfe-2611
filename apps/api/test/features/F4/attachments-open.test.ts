// K-2066「付けたファイルを開く・保存する」の試験：期限つき URL の受け口（GET /api/auth-ext/files/:ref）と、成果物を保存する口（GET /api/auth-ext/agent/artifacts/:id/download）。
//   名前の頭の行 ID（K2066-AP-05…）は 11_tickets/K-2066.md の行の表と 1 対 1。返し方の決まりだけの試験は packages/storage/test/served.test.ts。
//   本物の DB・本物の受け口。置き場は試験の偽の S3（期限つき URL の署名を計算し直して確かめ、頼まれた種類と名前で返す）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepository } from "@kaname/db/repository";
import {
  FILES_MOUNT,
  INLINE_MAX_BYTES,
  ObjectStore,
  refOf,
  s3Client,
  s3Presigner,
  type ObjectMeta,
  type StorageDriver,
} from "@kaname/storage";
import { agentRoutes } from "../../../src/auth/agent.js";
import { lineOf } from "../../../src/features/F10/audit/lines.js";
import { FAKE_S3, startFakeS3, type FakeS3 } from "../../fake-s3.js";
import { API_BASE } from "../F12/inquiry.harness.js";
import type { Person } from "../fixture.js";
import { startAttachmentKit, type Kit, type World } from "./attachments.kit.js";

const BUCKET = "kaname-test";
const HTML = Buffer.from("<!doctype html><script>document.title='x'</script>");
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const PDF = Buffer.from("%PDF-1.7\n%%EOF\n");
const big = (head: Buffer): Buffer => Buffer.concat([head, Buffer.alloc(INLINE_MAX_BYTES + 1 - head.length, 7)]);
let k: Kit;
let w: World;
let s3: FakeS3;
let store: ObjectStore;

beforeAll(async () => {
  k = await startAttachmentKit("k2066o");
  w = await k.world("開く");
  s3 = await startFakeS3();
  const metas = new Map<string, ObjectMeta>();
  const at = (key: string) => `${BUCKET}/${key}`;
  const driver: StorageDriver = {
    put: async (key, body, meta) => {
      s3.objects.set(at(key), { body: Buffer.from(body) });
      metas.set(key, meta);
    },
    get: async (key) => {
      const o = s3.objects.get(at(key));
      return o ? { body: new Uint8Array(o.body), meta: metas.get(key)! } : null;
    },
    head: async (key) => metas.get(key) ?? null,
    delete: async (key) => metas.delete(key) && s3.objects.delete(at(key)),
  };
  const client = s3Client({ endpoint: s3.endpoint, bucket: BUCKET, ...FAKE_S3 });
  store = new ObjectStore(await createRepository(k.t.f.pool), driver, {
    signingSecret: "k2066-open",
    externalSigner: s3Presigner(client, s3.endpoint, BUCKET),
  });
}, 120_000);
afterAll(async () => {
  await k?.t.close();
  await s3?.close();
});

const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });
const app = (who: Person | null = null) =>
  agentRoutes({
    appPool: k.t.f.pool,
    resolve: async () => (who ? { ctx: ctxOf(who) } : null),
    objects: store,
    baseUrl: API_BASE,
  });
/** 物を置いて、参照を持つ行を作らせ、期限つき URL の道を返す */
async function placed(body: Buffer, type: string, row: (ref: string) => Promise<unknown>): Promise<string> {
  const ref = refOf(w.tenantId, randomUUID());
  expect((await store.put(ctxOf(w.writer), ref, body, { contentType: type, retentionDays: null })).status).toBe("done");
  await row(ref);
  const s = await store.signUrl(ctxOf(w.writer), ref, 600);
  if (s.status !== "done") throw new Error(s.reason);
  return s.value.url;
}
const attached = (owner: string, name: string | null, mime: string) => (ref: string) =>
  k.q(
    `insert into attachments (tenant_id, scope_id, owner_type, owner_id, storage_ref, mime, size, name, uploaded_by, scanned_at)
     values ($1, $2, $3, gen_random_uuid(), $4, $5, 5, $6, $7, now())`,
    [w.tenantId, w.dev, owner, ref, mime, name, w.writer.id],
  );
async function artifact(ref: string, title: string, format: string, size: number): Promise<string> {
  const id = randomUUID();
  await k.q(
    `insert into artifacts (id, tenant_id, scope_id, format_id, storage_ref, title, owner_member_id, current_version)
     values ($1, $2, $3, $4, $5, $6, $7, 1)`,
    [id, w.tenantId, w.dev, format, ref, title, w.writer.id],
  );
  await k.q(
    `insert into artifact_versions (tenant_id, scope_id, artifact_id, version, storage_ref, size_bytes, owner_member_id)
     values ($1, $2, $3, 1, $4, $5, $6)`,
    [w.tenantId, w.dev, id, ref, size, w.writer.id],
  );
  return id;
}
const open = (path: string) => Promise.resolve(app().request(`http://localhost${path}`));
const nameOf = (disposition: string | null) =>
  decodeURIComponent(/filename\*=UTF-8''([^;]+)$/.exec(disposition ?? "")?.[1] ?? "");
/** 答えの形：番号・種類・その場か保存か・名前。守りの頭（nosniff）はどの答えにも在る */
async function shape(r: Response, body: Buffer) {
  expect(Buffer.from(await r.arrayBuffer()).equals(body), "中身は置いた物と同じ").toBe(true);
  const d = r.headers.get("content-disposition");
  return [r.status, r.headers.get("content-type"), d?.split(";")[0], nameOf(d)];
}

describe("K-2066 期限つき URL の受け口", () => {
  it("K2066-AP-051 顔・ロゴ・請求書・成果物・問い合わせ・ナレッジ・チケットの絵と PDF は、今までどおりその場で開く種類で返る。名前は元の名前（成果物は題名と版・請求書は月・顔とロゴは id）。全部に nosniff が付く", async () => {
    const sql = (text: string, id: string) => (ref: string) => k.q(text, [ref, id]);
    const invoice = (ref: string) =>
      k.q(
        `insert into invoices (tenant_id, period_start, period_end, amount, issued_at, due_on, status_id, pdf_ref)
         values ($1, '2026-11-01', '2026-11-30', 16500, now(), '2026-12-31', 'issued', $2)`,
        [w.tenantId, ref],
      );
    const png = "image/png";
    const pdf = "application/pdf";
    const cases: [string, Buffer, string, (ref: string) => Promise<unknown>, string | RegExp][] = [
      ["顔", PNG, png, sql("update members set avatar_ref = $1 where id = $2", w.writer.id), /^[0-9a-f-]{36}\.png$/],
      ["ロゴ", PNG, png, sql("update tenants set logo_ref = $1 where id = $2", w.tenantId), /^[0-9a-f-]{36}\.png$/],
      ["請求書", PDF, pdf, invoice, "請求書_2026-11.pdf"],
      ["成果物の絵", PNG, png, (r) => artifact(r, "売上の図", "png", PNG.length), "売上の図_v1.png"],
      ["成果物の PDF", PDF, pdf, (r) => artifact(r, "報告", "pdf", PDF.length), "報告_v1.pdf"],
      ["問い合わせ", PNG, png, attached("inquiry", "画面の写し.png", png), "画面の写し.png"],
      ["ナレッジ", PDF, pdf, attached("knowledge", "手引き.pdf", pdf), "手引き.pdf"],
      ["チケット", PDF, pdf, attached("ticket", "見積書（最終）.pdf", pdf), "見積書（最終）.pdf"],
    ];
    for (const [what, body, type, row, name] of cases) {
      const r = await open(await placed(body, type, row));
      expect(r.headers.get("x-content-type-options"), what).toBe("nosniff");
      const got = await shape(r, body);
      expect(got.slice(0, 3), what).toEqual([200, type, "inline"]);
      if (typeof name === "string") expect(got[3], what).toBe(name);
      else expect(got[3], what).toMatch(name);
    }
  });

  it("K2066-AP-052 html・svg・xml・js・字と、PNG や PDF と名乗る html は、どの置き方でも保存になり、html の種類では返らない。sandbox と nosniff が付く", async () => {
    const octet = "application/octet-stream";
    for (const [name, type, back] of [
      ["議事録.html", "text/html", octet],
      ["図.svg", "image/svg+xml", "image/svg+xml"],
      ["表.xml", "application/xml", octet],
      ["道具.js", "text/javascript", octet],
      ["メモ.txt", "text/plain", octet],
      ["にせ物.png", "image/png", octet],
      ["にせ物.pdf", "application/pdf", octet],
    ] as const) {
      const r = await open(await placed(HTML, type, attached("ticket", name, type)));
      expect(r.headers.get("content-security-policy"), name).toMatch(/default-src 'none'.*; sandbox$/);
      expect(r.headers.get("x-content-type-options"), name).toBe("nosniff");
      expect(await shape(r, HTML)).toEqual([200, back, "attachment", name]);
    }
    const page = await placed(HTML, "text/html; charset=utf-8", (ref) => artifact(ref, "試作", "html", HTML.length));
    expect(await shape(await open(page), HTML)).toEqual([200, octet, "attachment", "試作_v1.html"]);
  });

  it("K2066-AP-053 大きい物は 302 の先でも同じ：PDF は元の名前でその場、html は octet-stream で保存。送り先の署名が合い、中身も同じ", async () => {
    for (const [name, type, head, back, how] of [
      ["設計書（清書）.pdf", "application/pdf", PDF, "application/pdf", "inline"],
      ["大きい.html", "text/html", HTML, "application/octet-stream", "attachment"],
    ] as const) {
      const body = big(head);
      const r = await open(await placed(body, type, attached("ticket_message", name, type)));
      expect(r.status).toBe(302);
      const to = await fetch(r.headers.get("location")!);
      expect(to.status, s3.denied.join()).toBe(200);
      expect(await shape(to, body)).toEqual([200, back, how, name]);
    }
  });

  it("K2066-AP-054 dl=1 を足すと、開ける種類も同じ名前で保存になる（体で返す時も 302 の先も）。署名の要る事は変わらない", async () => {
    for (const body of [PDF, big(PDF)]) {
      const path = await placed(body, "application/pdf", attached("ticket", "控え.pdf", "application/pdf"));
      const r = await open(`${path}&dl=1`);
      const got = r.status === 302 ? await fetch(r.headers.get("location")!) : r;
      expect(await shape(got, body)).toEqual([200, "application/pdf", "attachment", "控え.pdf"]);
      const bent = await open(`${path.replace(/sig=.+$/, "sig=x")}&dl=1`);
      expect([bent.status, bent.headers.get("location")]).toEqual([403, null]);
    }
  });
});

describe("K-2066 成果物を保存する口", () => {
  const save = (who: Person | null, id: string) =>
    Promise.resolve(app(who).request(`http://localhost/agent/artifacts/${id}/download`));
  const put = async (body: Buffer, type: string, title: string, format: string) => {
    let id = "";
    await placed(body, type, async (ref) => (id = await artifact(ref, title, format, body.length)));
    return id;
  };

  it("K2066-AP-055 小さい物は 200 で体・大きい物は 302 で置き場へ。どちらも題名と版の名前で保存になり、中身は同じ。名前に使えない字は _ にする", async () => {
    const small = await put(Buffer.from("# 方針\n"), "text/markdown; charset=utf-8", "見積/方針", "md");
    const r = await save(w.writer, small);
    expect(await shape(r, Buffer.from("# 方針\n"))).toEqual([
      200,
      "application/octet-stream",
      "attachment",
      "見積_方針_v1.md",
    ]);
    const body = big(PDF);
    const large = await save(w.writer, await put(body, "application/pdf", "年間の報告", "pdf"));
    expect(large.status).toBe(302);
    const to = new URL(large.headers.get("location")!);
    expect(to.origin).toBe(new URL(s3.endpoint).origin);
    expect(Number(to.searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(300);
    expect(await shape(await fetch(to), body)).toEqual([200, "application/pdf", "attachment", "年間の報告_v1.pdf"]);
  });

  it("K2066-AP-056 大きい成果物でも、ログインなしは 401・ほかの人は 404・置き場に実体が無ければ 502 で、送り先を出さない", async () => {
    const id = await put(big(PDF), "application/pdf", "社外秘", "pdf");
    const lost = await artifact(refOf(w.tenantId, randomUUID()), "消えた物", "pdf", 5);
    for (const [who, target, status] of [
      [null, id, 401],
      [w.mate, id, 404],
      [w.writer, lost, 502],
    ] as const) {
      const r = await save(who, target);
      expect([r.status, r.headers.get("location")]).toEqual([status, null]);
    }
  });
});

describe("K-2066 記録の画面の字", () => {
  it("K2066-AP-057 上げた・付けた・外したの行が、決まった字で出る（知らない操作の字にならない）。番号はチケットの本文の時だけ・数は 2 つ以上の時だけ", () => {
    const ids = (n: number) => ({ attachment_ids: Array.from({ length: n }, () => randomUUID()) });
    const line = (action: string, target_label: string | null, payload: Record<string, unknown> = {}) =>
      lineOf({ action, target_label, payload });
    expect(line("attachment.put", null, { size: 5, mime: "application/pdf" })).toBe("ファイルを上げた");
    expect(line("attachment.attach", "DV-1", ids(1))).toBe("チケット DV-1 の本文にファイルを付けた");
    expect(line("attachment.attach", "DV-1", ids(3))).toBe("チケット DV-1 の本文にファイルを 3 つ付けた");
    expect(line("attachment.attach", null, ids(2))).toBe("ファイルを 2 つ付けた");
    expect(line("attachment.remove", "DV-1", ids(1))).toBe("チケット DV-1 の本文からファイルを外した");
    expect(line("attachment.remove", null)).toBe("チケットの本文からファイルを外した");
  });
});
