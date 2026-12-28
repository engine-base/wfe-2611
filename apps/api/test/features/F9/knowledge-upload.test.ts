// K-2034「ナレッジのアップロード」の口の試験（本物の Postgres・本物の口の入口・試験だけの置き場）。行 ID は 11_tickets/K-2034.md の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HookArgs } from "../../../src/contract/deps.js";
import { createSubmitKnowledgeUploadResult } from "../../../src/features/F9/knowledge-upload/result.js";
import { createGetKnowledgeUploadRules } from "../../../src/features/F9/knowledge-upload/rules.js";
import type { World } from "../F12/inquiry.harness.js";
import { startKit, UPLOADS, type Begun, type Kit } from "./knowledge-upload.kit.js";

let k: Kit;
let w: World;

beforeAll(async () => {
  k = await startKit("k2034");
  w = await k.t.world("山口商事");
});
afterAll(async () => {
  await k.t.f.admin.query("delete from knowledge_upload_settings where tenant_id = $1", [w.tenantId]);
  await k.t.close();
});

const MB = 1024 * 1024;
const code = async (r: Response) => (await k.t.json(r))["code"];
const pagesOf = (id: string) => k.t.n("select count(*) as n from knowledge_pages where owner_member_id = $1", [id]);
const RESULT = {
  title: "請求書の送り方",
  desc: "送る前に確かめること",
  body: "## 目的\n\n- 宛名を確かめる\n- 金額を確かめる",
};
const running = async (page: string, who = w.asker) => {
  const job = await k.jobOf(page);
  const by = await k.pc(who);
  await k.take(job.id, by);
  return { job, by };
};

describe("K-2034 上げる決まり", () => {
  it("K2034-API-001 答えは 4 欄。会社の行が全体の既定より先。PC がつながっている人だけ ai_live が真", async () => {
    const other = await k.t.world("別の会社");
    const read = async (p = other.asker) => k.data(await k.t.call(p, "GET", "/knowledge_uploads/rules"));
    const a = await read();
    expect(Object.keys(a).sort()).toEqual(["ai_live", "blocked_extensions", "max_bytes", "max_files"]);
    expect(Number(a["max_bytes"])).toBeGreaterThan(0);
    expect(a["ai_live"]).toBe(false);
    expect(a["blocked_extensions"]).toContain("exe");
    await k.t.f.admin.query(
      "insert into knowledge_upload_settings (tenant_id, max_bytes, max_files, blocked_extensions) values ($1, 100, 2, array['zzz'])",
      [other.tenantId],
    );
    await k.pc(other.asker);
    expect(await read()).toEqual({ max_bytes: 100, max_files: 2, blocked_extensions: ["zzz"], ai_live: true });
    expect((await read(w.asker))["max_bytes"]).toBe(a["max_bytes"]);
    await k.t.f.admin.query("delete from knowledge_upload_settings where tenant_id = $1", [other.tenantId]);
  });
});

describe("K-2034 上げ先を求める", () => {
  it("K2034-API-002 201 で 4 欄。印は hash だけで残り、ページも仕事もまだできない", async () => {
    const before = await pagesOf(w.asker.id);
    const r = await k.start(w.asker);
    expect(r.status).toBe(201);
    const d = await k.data(r);
    expect(Object.keys(d).sort()).toEqual(["done_url", "expires_at", "id", "upload_url"]);
    const token = /\/knowledge\/([A-Za-z0-9_-]{43})\/done$/.exec(String(d["done_url"]))![1]!;
    const row = await k.t.row<Record<string, unknown>>("select * from knowledge_uploads where id = $1", [d["id"]]);
    expect(row).toMatchObject({ state: "open", page_id: null, job_id: null, member_id: w.asker.id });
    expect(row!["token_hash"]).toBe(createHash("sha256").update(token).digest("hex"));
    expect(await pagesOf(w.asker.id)).toBe(before);
  });

  it("K2034-API-007 断り：大きさ・拡張子・同時の数・書けない棚・見えないフォルダ・形。どれも行を増やさない", async () => {
    const v = await k.t.world("断りの会社");
    await k.t.f.admin.query(
      "insert into knowledge_upload_settings (tenant_id, max_bytes, max_files, blocked_extensions) values ($1, 1000, 1, array['exe'])",
      [v.tenantId],
    );
    const rows = () => k.t.n("select count(*) as n from knowledge_uploads where tenant_id = $1", [v.tenantId]);
    const refuse = async (o: Record<string, unknown>, status: number, id?: string) => {
      const r = await k.start(v.asker, o);
      expect(r.status, JSON.stringify(o)).toBe(status);
      if (id) expect(await code(r), JSON.stringify(o)).toBe(id);
    };
    await refuse({ size: 1001 }, 422, "E-KNW-130");
    await refuse({ name: "道具.pdf.EXE" }, 422, "E-KNW-131");
    await refuse({ size: 0 }, 422);
    await refuse({ name: "   " }, 422);
    await refuse({ shelf: "group" }, 422);
    await refuse({ shelf: "company" }, 403);
    await refuse({ shelf: "group", group_id: randomUUID() }, 404);
    await refuse({ folder_id: randomUUID() }, 404);
    await refuse({ owner: "x" }, 422);
    expect((await k.start(null)).status).toBe(401);
    expect(await rows()).toBe(0);
    expect((await k.start(v.asker, { size: 1000 })).status).toBe(201);
    await refuse({}, 409, "E-KNW-133");
    expect(await rows()).toBe(1);
    await k.t.f.admin.query("delete from knowledge_upload_settings where tenant_id = $1", [v.tenantId]);
  });
});

describe("K-2034 上げ終わり", () => {
  it("K2034-API-003 下書きのページ（題名は拡張子を外した名前・本文は空）・仕事・資料が 1 つずつ。PC が無ければ queued・つながれば reading", async () => {
    const id = await k.upload(w.asker, "請求書の手順.txt");
    const p = await k.page(w.asker, id);
    expect(p).toMatchObject({ title: "請求書の手順", desc: "", state: "draft" });
    expect(p["draft"]).toMatchObject({ doc: { type: "doc", content: [] } });
    expect(p["upload"]).toEqual({ file_name: "請求書の手順.txt", status: "queued" });
    const job = await k.jobOf(id);
    expect(job).toMatchObject({ kind: "knowledge_file", state_id: "queued" });
    expect(job.attachment_ids).toHaveLength(1);
    const a = await k.t.row<Record<string, unknown>>("select * from attachments where id = $1", [
      job.attachment_ids[0],
    ]);
    expect(a).toMatchObject({ owner_type: "knowledge_upload", uploaded_by: w.asker.id, name: "請求書の手順.txt" });
    const by = await k.pc(w.asker);
    expect((await k.page(w.asker, id))["upload"]).toEqual({ file_name: "請求書の手順.txt", status: "reading" });
    await k.t.f.admin.query("update sessions set revoked_at = now() where id = $1", [by.sessionId]);
  });

  it("K2034-API-008 実行形式の頭は 415・大きさ違いは 400・2 回目と知らない印は 404。断った物からページはできない", async () => {
    const before = await pagesOf(w.asker.id);
    const begin = async (size: number) =>
      (await k.data(await k.start(w.asker, { name: "資料.pdf", size }))) as unknown as Begun;
    const exe = await begin(4);
    expect((await k.put(exe, Buffer.from([0x4d, 0x5a, 0, 0]))).status).toBe(200);
    const r = await k.done(exe.done_url);
    expect(r.status).toBe(415);
    expect(((await r.json()) as { code: string }).code).toBe("E-KNW-131");
    const none = await begin(4);
    const m = await k.done(none.done_url); // 置いていない
    expect(m.status).toBe(400);
    expect(((await m.json()) as { code: string }).code).toBe("E-KNW-132");
    expect((await k.done(`${UPLOADS}/knowledge/${"a".repeat(43)}/done`)).status).toBe(404);
    expect(await pagesOf(w.asker.id)).toBe(before);
    const good = await begin(4);
    await k.put(good, Buffer.from("abcd"));
    expect((await k.done(good.done_url)).status).toBe(200);
    expect((await k.done(good.done_url)).status).toBe(404);
    expect(await pagesOf(w.asker.id)).toBe(before + 1);
  });
});

describe("K-2034 PC が返す", () => {
  it("K2034-API-004 案が題名・説明・本文（見出しと並びの木）に入って ready。ファイルは置き場から消え、証跡に字は残らない", async () => {
    const id = await k.upload(w.asker);
    const { job, by } = await running(id);
    const ref = (await k.t.row<{ storage_ref: string }>("select storage_ref from attachments where id = $1", [
      job.attachment_ids[0],
    ]))!.storage_ref;
    const r = await k.submit(job.id, { result: RESULT }, by);
    expect(r.status).toBe(200);
    expect(await k.data(r)).toEqual({ state: "ready" });
    const p = await k.page(w.asker, id);
    expect(p).toMatchObject({ title: RESULT.title, desc: RESULT.desc, state: "draft" });
    expect(p["upload"]).toMatchObject({ status: "ready" });
    const doc = (p["draft"] as { doc: { content: { type: string }[] } }).doc;
    expect(doc.content[0]!.type).toBe("heading");
    expect(JSON.stringify(doc)).toContain("宛名を確かめる");
    const ctx = { tenantId: w.tenantId, userId: w.asker.id, role: "member" as const, stepUpAt: null };
    expect((await k.t.objects.get(ctx, ref)).status).not.toBe("done");
    expect((await k.jobOf(id)).state_id).toBe("done");
    const audit = await k.t.row<{ payload: unknown }>(
      "select payload from audit_events where tenant_id = $1 and action = 'knowledge_upload.result' order by occurred_at desc limit 1",
      [w.tenantId],
    );
    expect(JSON.stringify(audit)).not.toContain("請求書");
  });

  it("K2034-API-005 人が先に題名を直していたら案は捨てる（discarded）。人の字が残り、読んだ案の印も出ない", async () => {
    const id = await k.upload(w.asker);
    const { job, by } = await running(id);
    const saved = await k.t.call(w.asker, "PATCH", `/knowledge_pages/${id}/draft`, { title: "自分で付けた題" });
    expect(saved.status).toBe(200);
    const r = await k.submit(job.id, { result: RESULT }, by);
    expect(await k.data(r)).toEqual({ state: "discarded" });
    const p = await k.page(w.asker, id);
    expect(p["title"]).toBe("自分で付けた題");
    expect(p["upload"]).toBeUndefined();
  });

  it("K2034-API-006 読めない・形式が合わない・仕事が止まった：下書きは空のまま残り、status が替わる", async () => {
    for (const [body, state] of [
      [{ failed: "字が読み取れませんでした" }, "failed"],
      [{ mismatch: true }, "mismatch"],
    ] as const) {
      const id = await k.upload(w.asker);
      const { job, by } = await running(id);
      const r = await k.submit(job.id, body, by);
      expect(await k.data(r)).toEqual({ state });
      const p = await k.page(w.asker, id);
      expect(p).toMatchObject({ title: "請求書の手順", desc: "", state: "draft" });
      expect(p["upload"]).toMatchObject({ status: state });
    }
    // 結果を返さないまま仕事が終わった（止めた・古い Bridge がふつうの仕事として終えた）
    for (const end of ["stopped", "done"]) {
      const id = await k.upload(w.asker);
      const { job } = await running(id);
      await k.t.f.admin.query("update bridge_jobs set state_id = $2, finished_at = now() where id = $1", [job.id, end]);
      expect((await k.page(w.asker, id))["upload"], end).toMatchObject({ status: "failed" });
    }
  });

  it("K2034-API-009 ほかの人の PC・取っていない仕事・知らない仕事は 404。3 つの欄のちょうど 1 つでなければ 422。印なしは 401", async () => {
    const id = await k.upload(w.asker);
    const { job, by } = await running(id);
    const other = await k.pc(w.admin);
    expect((await k.submit(job.id, { result: RESULT }, other)).status).toBe(404);
    expect((await k.submit(randomUUID(), { result: RESULT }, by)).status).toBe(404);
    expect((await k.submit(job.id, { result: RESULT }, null)).status).toBe(401);
    for (const body of [
      {},
      { result: RESULT, failed: "x" },
      { failed: "" },
      { mismatch: false },
      { result: { title: 1 } },
      { x: 1 },
    ])
      expect((await k.submit(job.id, body, by)).status, JSON.stringify(body)).toBe(422);
    expect((await k.page(w.asker, id))["title"]).toBe("請求書の手順");
    expect((await k.submit(job.id, { result: RESULT }, by)).status).toBe(200);
    expect((await k.submit(job.id, { result: RESULT }, by)).status).toBe(404);
  });

  it("K2034-API-010 ふつうに作ったページと、書き終えたページの答えに upload の鍵が無い", async () => {
    const r = await k.t.call(w.asker, "POST", "/knowledge_pages", { shelf: "me", title: "自分で書く" });
    expect("upload" in (await k.page(w.asker, String((await k.data(r))["id"])))).toBe(false);
    const id = await k.upload(w.asker);
    await k.t.f.admin.query("update knowledge_pages set state = 'published', current_version = 1 where id = $1", [id]);
    expect("upload" in (await k.page(w.asker, id))).toBe(false);
  });

  it("K2034-API-011 DB が落ちると、求める口は 503 E-PAGE-003 で行を残さない。決まりを読む口と PC が結果を返す口も 503 E-PAGE-003", async () => {
    const fix = await k.t.breakWrites("knowledge_uploads", { tenant_id: w.tenantId });
    try {
      const r = await k.start(w.asker, { size: 3 * MB });
      expect(r.status).toBe(503);
      expect(await code(r)).toBe("E-PAGE-003");
    } finally {
      await fix();
    }
    // 残りの 2 つは、つなげない DB を渡して振る舞いを直に呼ぶ
    const down = () => Promise.reject(new Error("つなげない"));
    const pool = { connect: down, query: down } as unknown as pg.Pool;
    const ctx = { tenantId: w.tenantId, userId: w.asker.id, role: "member", sessionId: randomUUID() };
    const c = { req: { json: () => Promise.resolve({ failed: "読めませんでした" }) } };
    const args = { ctx, id: randomUUID(), c } as unknown as HookArgs;
    const objects = { delete: () => Promise.reject(new Error("置き場には触らない")) };
    for (const r of [
      await createGetKnowledgeUploadRules(pool)(args),
      await createSubmitKnowledgeUploadResult({ appPool: pool, objects })(args),
    ]) {
      expect(r.status).toBe(503);
      expect(r.body).toMatchObject({ code: "E-PAGE-003" });
    }
  });
});
