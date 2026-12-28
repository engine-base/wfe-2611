// K-2034「ナレッジのアップロード」の試験の道具：問い合わせの土台（inquiry.harness.ts＝本物の DB・本物の口・試験だけの置き場）に、
//   上げ終わりの受け口・PC（Bridge）の印・仕事を取った形を足す。自分のAI は呼ばない（答えは試験が PC として返す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Hono } from "hono";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { API_BASE, startInquiries, type Inquiries, type Json } from "../F12/inquiry.harness.js";
import type { Person } from "../fixture.js";

export const UPLOADS = `${API_BASE}/api/uploads`;
export interface Begun {
  id: string;
  upload_url: string;
  done_url: string;
  expires_at: string;
}
export interface Pc {
  sessionId: string;
  headers: Record<string, string>;
}
export interface Kit {
  t: Inquiries;
  data: (r: Response) => Promise<Json>;
  start: (who: Person | null, o?: Json) => Promise<Response>;
  put: (b: Begun, body: Buffer, type?: string) => Promise<Response>;
  done: (url: string) => Promise<Response>;
  /** 求める → 置く → 上げ終わり。できたページの id */
  upload: (who: Person, name?: string, body?: Buffer) => Promise<string>;
  page: (who: Person, id: string) => Promise<Json>;
  jobOf: (
    page: string,
  ) => Promise<{ id: string; kind: string; state_id: string; attachment_ids: string[]; prompt: string }>;
  pc: (p: Person) => Promise<Pc>;
  take: (job: string, by: Pc) => Promise<void>;
  submit: (job: string, body: unknown, by: Pc | null) => Promise<Response>;
}

export async function startKit(prefix: string): Promise<Kit> {
  const t = await startInquiries(prefix, ["knowledge-upload", "f9-knowledge-page-read", "f9-knowledge-draft"]);
  let app: Hono | null = null;
  const route = async (): Promise<Hono> => {
    if (app) return app;
    const m = (await import("../../../src/uploads/route.js")) as {
      uploadRoute: (d: Pick<HookDeps, "appPool" | "objects">) => Hono;
    };
    app = m.uploadRoute({ appPool: t.f.pool, objects: t.objects });
    return app;
  };
  const data = async (r: Response): Promise<Json> => ((await t.json(r)).data ?? {}) as Json;
  const start: Kit["start"] = (who, o = {}) =>
    t.call(who, "POST", "/knowledge_uploads", {
      shelf: "me",
      name: "請求書の手順.txt",
      content_type: "text/plain",
      size: 5,
      ...o,
    });
  const put: Kit["put"] = async (b, body, type = "text/plain") =>
    (await route()).request(b.upload_url.slice(UPLOADS.length), {
      method: "PUT",
      headers: { "content-type": type },
      body: new Uint8Array(body),
    });
  const done: Kit["done"] = async (url) => (await route()).request(url.slice(UPLOADS.length), { method: "POST" });
  const upload: Kit["upload"] = async (who, name = "請求書の手順.txt", body = Buffer.from("hello")) => {
    const r = await start(who, { name, size: body.length });
    if (r.status !== 201) throw new Error(`上げ先を求められなかった（${r.status}）`);
    const b = (await data(r)) as unknown as Begun;
    const p = await put(b, body);
    if (p.status !== 200) throw new Error(`置けなかった（${p.status}）`);
    const d = await done(b.done_url);
    if (d.status !== 200) throw new Error(`上げ終わりを受けなかった（${d.status}）`);
    return String((await data(d))["id"]);
  };
  return {
    t,
    data,
    start,
    put,
    done,
    upload,
    page: async (who, id) => data(await t.call(who, "GET", `/knowledge_pages/${id}`)),
    jobOf: async (page) =>
      (await t.row(
        "select j.id, j.kind, j.state_id, j.attachment_ids, j.prompt from bridge_jobs j join knowledge_uploads u on u.job_id = j.id where u.page_id = $1",
        [page],
      ))!,
    pc: async (p) => {
      const token = `kpc_${randomBytes(32).toString("base64url")}`;
      const sessionId = (await t.row<{ id: string }>(
        `insert into sessions (tenant_id, member_id, kind_id, auth_session_id, device_token_hash, alive_at, last_seen_at)
         values ($1, $2, 'bridge', $3, $4, now(), now()) returning id`,
        [p.tenantId, p.id, `pc-${randomUUID()}`, createHash("sha256").update(token).digest("hex")],
      ))!.id;
      return { sessionId, headers: { "x-bridge-session": token } };
    },
    take: async (job, by) => {
      await t.f.admin.query(
        "update bridge_jobs set state_id = 'running', taken_session_id = $2, started_at = now() where id = $1",
        [job, by.sessionId],
      );
    },
    submit: (job, body, by) =>
      t.f.req("POST", `/bridge/jobs/${job}/knowledge-result`, { body, headers: by?.headers ?? {} }),
  };
}
