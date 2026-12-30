// K-2066「ファイルを付ける」の単体の試験の 6：守り。会話の仕事に付ける物の持ち主・はじめの設定の会話の口の上限・受けた後の上げ先（口・本物の DB・試験だけの置き場）。
//   名前の頭の行 ID（K2066-AP-07x）は 11_tickets/K-2066.md の行の表と 1 対 1。土台は attachments.kit.ts。DPA の上げ先は F12/dpa-template.test.ts（K2066-AP-078）。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { agentRoutes } from "../../../src/auth/agent.js";
import { resetWorkIdle } from "../../../src/features/F1/password-reset/index.js";
import { sweepAttachments } from "../../../src/features/F4/attachments/sweep.js";
import { localPut, type UploadDeps } from "../../../src/uploads/done-core.js";
import type { Person } from "../fixture.js";
import { API_BASE } from "../F12/inquiry.harness.js";
import { GB, startAttachmentKit, UPLOADS, type Begun, type Kit, type World } from "./attachments.kit.js";

let k: Kit;
/** 試験の間に関門 C4 の put が置いた参照（断った時に消したかを見る） */
const refs: string[] = [];
beforeAll(async () => {
  k = await startAttachmentKit("k2066g", ["inquiry-upload", "knowledge-upload"]);
  const o = k.t.objects;
  const put = o.put.bind(o);
  vi.spyOn(o, "put").mockImplementation(async (...a: Parameters<typeof put>) => {
    const r = await put(...a);
    if (r.status === "done") refs.push(r.value.ref);
    return r;
  });
}, 120_000);
afterAll(async () => {
  await k?.t.close();
});

const ctxOf = (p: Person) => ({ tenantId: p.tenantId, userId: p.id, role: "member" as const });
/** はじめの設定の会話が使う口（POST /api/auth-ext/agent/attachments）で置く */
const attach = (who: Person | null, body: string | Uint8Array<ArrayBuffer>, name = "台帳.csv"): Promise<Response> => {
  const fd = new FormData();
  fd.append("file", new File([body], name, { type: "text/csv" }));
  const app = agentRoutes({
    appPool: k.t.f.pool,
    resolve: async () => (who ? { ctx: ctxOf(who) } : null),
    objects: k.t.objects,
    baseUrl: API_BASE,
  });
  return Promise.resolve(app.request("http://localhost/agent/attachments", { method: "POST", body: fd }));
};
const attached = async (who: Person, body = "日付,金額") =>
  (await k.data<{ id: string }>(await attach(who, body), 201)).id;
/** POST /agent/say が呼ぶ関数で言う。作られた仕事と、人の言葉の行に付いた物の id */
async function say(who: Person, conv: string, ids: string[]): Promise<{ job: string[]; said: string[]; msg: string }> {
  const id = (
    await k.t.f.pool.query<{ id: string | null }>(
      "select app.agent_enqueue($1, $2, 'これを読んで', null, $3::jsonb) as id",
      [who.id, conv, JSON.stringify({ attachment_ids: ids })],
    )
  ).rows[0]!.id;
  expect(id).toBeTruthy();
  const [r] = await k.q<{ job: string[]; msg: string; atts: { id: string }[] }>(
    `select j.attachment_ids as job, m.id as msg, m.attachments as atts
       from bridge_jobs j join messages m on m.job_id = j.id and m.kind = 'human' where j.id = $1`,
    [id],
  );
  return { job: [...r!.job].sort(), said: r!.atts.map((x) => x.id).sort(), msg: r!.msg };
}
const bind = (who: Person, type: "ticket", owner: string, id: string) =>
  withTenant(k.t.f.pool, ctxOf(who), (cl) =>
    cl.query("select app.attachments_bind($1::uuid[], $2, $3)", [[id], type, owner]),
  );
const rowsOf = (w: World) => k.t.n("select count(*) as n from attachments where tenant_id = $1", [w.tenantId]);
/** この会社で置いた物のうち、今も置き場に在る数 */
async function placed(w: World): Promise<number> {
  const mine = refs.filter((r) => r.startsWith(`tenants/${w.tenantId}/`));
  return (await Promise.all(mine.map((r) => k.inStore(w, r)))).filter(Boolean).length;
}

describe("K-2066 会話の仕事に付ける物（app.agent_enqueue）", () => {
  it("K2066-AP-071 付いている物は取らない：チケットの本文・やり取り・前の言葉に付いた物、ほかの人の物、期限切れ、消した物の id を混ぜても、仕事にも言葉にも付かず、付いた先と行は変わらない", async () => {
    const w = await k.world("取らない");
    await k.pc(w.writer);
    const conv = await k.talk(w, w.writer);
    const ticket = await k.ticket(w, { assignee: w.writer });
    const onTicket = await k.upload(w.writer);
    const good = await k.upload(w.writer);
    await resetWorkIdle(); // 上げた時の片付けが、この後に置く期限切れの行に触らないように待つ
    await bind(w.writer, "ticket", ticket, onTicket.id);
    const moved = async (type: string) => {
      const id = await k.seed(w.writer);
      await k.t.f.admin.query(
        "update attachments set owner_type = $2, owner_id = gen_random_uuid(), upload_expires_at = null where id = $1",
        [id, type],
      );
      return id;
    };
    const gone = await k.seed(w.writer);
    await k.t.f.admin.query("update attachments set deleted_at = now() where id = $1", [gone]);
    const ids = [
      onTicket.id,
      await moved("ticket_message"),
      await moved("message"),
      await k.seed(w.mate),
      await k.seed(w.writer, { expired: true }),
      gone,
    ];
    const before = await Promise.all(ids.map((id) => k.row(id)));
    const r = await say(w.writer, conv, [...ids, good.id]);
    expect(r.job).toEqual([good.id]);
    expect(r.said).toEqual([good.id]);
    expect(await Promise.all(ids.map((id) => k.row(id)))).toEqual(before);
    expect(await k.row(onTicket.id)).toMatchObject({ owner_type: "ticket", owner_id: ticket });
  });

  it("K2066-AP-072 まだ付けていない物は今までどおり付く：新しい口で上げた物・はじめの設定の口で置いた物・前の形（message で持ち主なし）の 3 つとも仕事と言葉に付き、期限が消える。2 度目の言葉には付かない", async () => {
    const w = await k.world("付く");
    await k.pc(w.writer);
    const conv = await k.talk(w, w.writer);
    const old = await k.seed(w.writer);
    await k.t.f.admin.query("update attachments set owner_type = 'message', upload_expires_at = null where id = $1", [
      old,
    ]);
    const ids = [(await k.upload(w.writer)).id, await attached(w.writer), old].sort();
    const r = await say(w.writer, conv, ids);
    expect([r.job, r.said]).toEqual([ids, ids]);
    for (const id of ids)
      expect(await k.row(id)).toMatchObject({ owner_type: "message", owner_id: r.msg, upload_expires_at: null });
    expect((await say(w.writer, conv, ids)).job).toEqual([]);
    expect(await k.row(ids[0]!)).toMatchObject({ owner_id: r.msg });
  });
});

describe("K-2066 はじめの設定の会話の口（POST /api/auth-ext/agent/attachments）", () => {
  it("K2066-AP-073 新しい口と同じ断り：空 E-ATT-003・断る拡張子と中身が実行形式 E-ATT-002・大きすぎ E-ATT-001（上限の値つき）は 422、合計の超えは 409 E-ATT-004。訳の文が付き、行も実体も残らない。ちょうどは 201・ログインなしは 401", async () => {
    const w = await k.world("設定の口");
    await k.rules(w.tenantId, { max_bytes: 10, blocked_extensions: ["exe"] });
    const refused = async (r: Response) => {
      const j = (await r.json()) as { code: string; message: string; detail?: unknown };
      expect(j.message).toEqual(expect.any(String));
      return [r.status, j.code, j.detail];
    };
    expect(await refused(await attach(w.writer, ""))).toEqual([422, "E-ATT-003", undefined]);
    expect(await refused(await attach(w.writer, "abc", "見積.EXE.csv"))).toEqual([422, "E-ATT-002", undefined]);
    expect(await refused(await attach(w.writer, new Uint8Array([0x4d, 0x5a, 0x90])))).toEqual([
      422,
      "E-ATT-002",
      undefined,
    ]);
    expect(await refused(await attach(w.writer, "x".repeat(11)))).toEqual([422, "E-ATT-001", { max_bytes: 10 }]);
    expect((await attach(null, "abc")).status).toBe(401);
    expect([await rowsOf(w), await placed(w)]).toEqual([0, 0]);
    await k.plan(w.tenantId, { total: 1 });
    await k.seed(w.mate, { size: GB - 10 });
    await attached(w.writer, "x".repeat(10));
    expect(await refused(await attach(w.writer, "x"))).toEqual([409, "E-ATT-004", undefined]);
    expect([await rowsOf(w), await placed(w)]).toEqual([2, 1]);
  });

  it("K2066-AP-074 競り合い：残り 10 バイトに 8 バイトを同時に 4 つ置くと、通るのは 1 つだけ（ほかは 409）で、断った分の実体は残らない。DB が落ちて行を作れない時は 503 で実体を消す", async () => {
    const w = await k.world("設定の競り合い");
    await k.plan(w.tenantId, { total: 1 });
    await k.seed(w.mate, { size: GB - 10 });
    const got = await Promise.all([w.writer, w.mate, w.writer, w.mate].map((p) => attach(p, "x".repeat(8))));
    expect(got.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect([await rowsOf(w), await placed(w)]).toEqual([2, 1]);

    const x = await k.world("設定で落ちる");
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fix = await k.t.breakWrites("attachments", { tenant_id: x.tenantId });
    try {
      const r = await attach(x.writer, "abc");
      expect([r.status, await k.codeOf(r)]).toEqual([503, "E-PAGE-003"]);
    } finally {
      await fix();
      spy.mockRestore();
    }
    expect([await rowsOf(x), await placed(x)]).toEqual([0, 0]);
  });

  it("K2066-AP-075 送らなかった物の片付け：置いた物は決まった日数の期限つきで会社の量に数え、期限を過ぎると置き場から消えて量から外れる。会話に送った物は残る", async () => {
    const w = await k.world("設定の片付け");
    await k.rules(w.tenantId, { unattached_days: 3 });
    await k.pc(w.writer);
    const [sent, loose] = [await attached(w.writer, "送る物"), await attached(w.writer, "送らない物")];
    await say(w.writer, await k.talk(w, w.writer), [sent]);
    const row = await k.row(loose);
    expect(row).toMatchObject({ owner_type: "draft", owner_id: null });
    expect(Math.round(((row["upload_expires_at"] as Date).getTime() - Date.now()) / 86_400_000)).toBe(3);
    const used = async () =>
      (await k.data(await k.t.call(w.writer, "GET", "/attachments/settings")))["total_bytes_used"];
    const size = (s: string) => Buffer.byteLength(s);
    expect(await used()).toBe(size("送る物") + size("送らない物"));
    const at = { sent: await k.ref(sent), loose: await k.ref(loose) };
    await resetWorkIdle();
    await k.t.f.admin.query("update attachments set upload_expires_at = now() - interval '1 minute' where id = $1", [
      loose,
    ]);
    await sweepAttachments({ appPool: k.t.f.pool, objects: k.t.objects }, ctxOf(w.writer));
    expect(await k.inStore(w, at.loose)).toBeNull();
    expect((await k.row(loose))["deleted_at"]).toBeTruthy();
    expect(await k.inStore(w, at.sent)).not.toBeNull();
    expect(await used()).toBe(size("送る物"));
  });
});

describe("K-2066 受けた後の上げ先（PUT /api/uploads/local）", () => {
  const BODY = Buffer.from("%PDF-1.7 中身");
  const START = {
    attachments: ["/attachments/uploads", { name: "a.pdf", mime: "application/pdf" }],
    inquiry: ["/inquiries/attachments", { name: "a.pdf", content_type: "application/pdf" }],
    knowledge: ["/knowledge_uploads", { shelf: "me", name: "a.pdf", content_type: "application/pdf" }],
  } as const;
  const begin = async (who: Person, kind: keyof typeof START) => {
    const [path, body] = START[kind];
    return k.data<Begun>(await k.t.call(who, "POST", path, { ...body, size: BODY.length }), 201);
  };
  const refOf = (b: Begun) => new URL(b.upload_url).searchParams.get("ref")!;

  it.each(["attachments", "inquiry", "knowledge"] as const)(
    "K2066-AP-076 %s の上げ先：上げ終わる前の置き直しは 200、上げ終わりは 200。受けた後は期限の内でも同じ URL への PUT（1 回の形・分けた形）が 403 で、置き場に何も残らない",
    async (kind) => {
      const w = await k.world(`受けた後 ${kind}`);
      const b = await begin(w.writer, kind);
      expect((await k.put(b, BODY)).status).toBe(200);
      expect((await k.put(b, BODY)).status).toBe(200);
      expect((await k.done(b.done_url)).status).toBe(200);
      expect(await k.inStore(w, refOf(b))).toBeNull();
      const again = await k.put(b, BODY);
      expect([again.status, await k.codeOf(again)]).toEqual([403, "SIGNATURE_INVALID"]);
      expect((await k.put({ ...b, upload_url: `${b.upload_url}&part=1&parts=1` }, BODY)).status).toBe(403);
      expect(await k.inStore(w, refOf(b))).toBeNull();
    },
  );

  it("K2066-AP-077 置いている間に上げ終わりが受けた時も、後から置かれた物は消えて 403。受けた物は読める。上げ先を確かめる DB が落ちている時は 503 で何も置かず、戻れば置ける", async () => {
    const w = await k.world("置く間");
    const o = k.t.objects;
    const put = (d: UploadDeps, b: Begun) =>
      Promise.resolve(
        new Hono()
          .put("/local", (c) => localPut(d, c))
          .request(b.upload_url.slice(UPLOADS.length), {
            method: "PUT",
            headers: { "content-type": "application/pdf" },
            body: new Uint8Array(BODY),
          }),
      );
    const b = await begin(w.writer, "attachments");
    expect((await k.put(b, BODY)).status).toBe(200);
    let id = "";
    const slow = {
      signedPutBytes: (q: Record<string, string | undefined>) => o.signedPutBytes(q),
      acceptSignedPut: async (q: Record<string, string | undefined>, body: Uint8Array, type: string | null) => {
        id = (await k.data<{ attachment: { id: string } }>(await k.done(b.done_url))).attachment.id;
        return o.acceptSignedPut(q, body, type);
      },
      delete: (ctx: Parameters<typeof o.delete>[0], ref: string) => o.delete(ctx, ref),
    } as unknown as UploadDeps["objects"];
    expect((await put({ appPool: k.t.f.pool, objects: slow }, b)).status).toBe(403);
    expect(await k.inStore(w, refOf(b))).toBeNull();
    expect(Buffer.from((await k.inStore(w, await k.ref(id)))!.body).equals(BODY)).toBe(true);

    const c = await begin(w.writer, "attachments");
    const pool = { query: () => Promise.reject(new Error("つなげない")) } as unknown as pg.Pool;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await put({ appPool: pool, objects: o }, c)).status).toBe(503);
    spy.mockRestore();
    expect(await k.inStore(w, refOf(c))).toBeNull();
    expect((await k.put(c, BODY)).status).toBe(200);
    // 行の無い参照（知らない物）は、終わった上げ先と見なさない
    const none = await k.q<{ v: unknown }>("select app.upload_closed($1) as v", [
      `tenants/${w.tenantId}/${randomUUID()}`,
    ]);
    expect(none[0]!.v).toBeNull();
  });
});
