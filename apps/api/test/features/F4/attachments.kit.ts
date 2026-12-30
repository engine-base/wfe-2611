// K-2066「ファイルを付ける」の試験の道具：問い合わせの土台（F12/inquiry.harness.ts＝本物の DB・本物の口・試験だけの置き場）に、
//   上げる（求める → 置く → 上げ終わり）・会社の決まりの行・プランの行・チケットと会話の行を足す。
//   大きい数の境は、会社の決まりの行を小さくして確かめる（全体の既定の行は変えない＝同じ DB のほかの試験を巻き込まない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { pairMemberForTest } from "../../bridge_pair.js";
import { jstDay } from "../../jst-clock.js";
import type { HookDeps } from "../../../src/hooks/registry.js";
import { API_BASE, startInquiries, type Inquiries, type Json } from "../F12/inquiry.harness.js";
import { afterClose, type Person } from "../fixture.js";

export const UPLOADS = `${API_BASE}/api/uploads`;
export const MB = 1024 * 1024;
export const GB = 1024 * MB;
export interface Begun {
  upload_url: string;
  done_url: string;
  expires_at: string;
  max_bytes: number;
}
export interface FileView {
  id: string;
  name: string;
  mime: string;
  size: number;
  is_image?: boolean;
}
export interface World {
  tenantId: string;
  root: string;
  /** グループ「開発」。writer・mate・viewer の席 */
  dev: string;
  /** グループ「営業」。stranger の席 */
  sales: string;
  writer: Person;
  mate: Person;
  viewer: Person;
  stranger: Person;
  /** 先方の権限の人（役 client） */
  guest: Person;
}
export interface Ask {
  name?: string;
  mime?: string;
  size?: number;
  scope_id?: string | null;
}
type Rules = { max_bytes?: number; max_files?: number; unattached_days?: number; blocked_extensions?: string[] };
export interface Kit {
  t: Inquiries;
  world: (label: string) => Promise<World>;
  q: <T = Record<string, unknown>>(sql: string, p?: unknown[]) => Promise<T[]>;
  data: <T = Record<string, unknown>>(r: Response, status?: number) => Promise<T>;
  codeOf: (r: Response) => Promise<unknown>;
  ask: (who: Person | null, o?: Ask & Record<string, unknown>) => Promise<Response>;
  put: (b: Begun, body: Buffer, mime?: string) => Promise<Response>;
  done: (url: string) => Promise<Response>;
  /** 求める → 置く → 上げ終わり。答えの attachment */
  upload: (who: Person, o?: { name?: string; mime?: string; body?: Buffer; scope_id?: string }) => Promise<FileView>;
  /** 上げ終わった物の行を DB に直に置く（大きい量・期限切れの準備。実体は置かない） */
  seed: (who: Person, o?: { size?: number; name?: string; expired?: boolean; ref?: string }) => Promise<string>;
  row: (id: string) => Promise<Record<string, unknown>>;
  rules: (tenantId: string, o: Rules) => Promise<void>;
  /** 会社を、上限の行を持つ試験だけのプランに結ぶ（null は行なし） */
  plan: (tenantId: string, o: { max?: number | null; total?: number | null }) => Promise<void>;
  ticket: (w: World, o?: { scope?: string; assignee?: Person; stage?: string }) => Promise<string>;
  talk: (w: World, owner: Person, o?: { kind?: "clone" | "draft" }) => Promise<string>;
  pc: (p: Person) => Promise<{ sessionId: string; headers: Record<string, string> }>;
  ref: (id: string) => Promise<string>;
  inStore: (w: World, ref: string) => Promise<{ body: Uint8Array; mime: string } | null>;
}

export async function startAttachmentKit(prefix: string, hookFiles: readonly string[] = []): Promise<Kit> {
  const t = await startInquiries(prefix, ["attachments", ...hookFiles]);
  const a = t.f.admin;
  for (const op of ["startAttachmentUpload", "getAttachmentRules", "getAttachmentFile", "getPortalAttachmentFile"])
    t.f.limits[op] = 10_000;
  const plans: string[] = [];
  afterClose(async () => {
    if (!plans.length) return;
    await a.query("delete from subscriptions where plan_id = any($1::uuid[])", [plans]);
    await a.query("delete from plan_versions where plan_id = any($1::uuid[])", [plans]);
    await a.query("delete from plans where id = any($1::uuid[])", [plans]);
  });
  const q: Kit["q"] = async <T>(sql: string, p: unknown[] = []) => (await a.query(sql, p)).rows as T[];
  const one = async (sql: string, p: unknown[]): Promise<string> => (await q<{ id: string }>(sql, p))[0]!.id;
  let app: Hono | null = null;
  const route = async (): Promise<Hono> => {
    if (app) return app;
    const { uploadRoute } = await import("../../../src/uploads/route.js");
    app = uploadRoute({ appPool: t.f.pool, objects: t.objects } as unknown as HookDeps);
    return app;
  };
  const data: Kit["data"] = async <T>(r: Response, status = 200) => {
    if (r.status !== status) throw new Error(`${status} のはずが ${r.status}：${await r.clone().text()}`);
    return ((await r.json()) as Json).data as T;
  };
  const ask: Kit["ask"] = (who, o = {}) =>
    t.call(who, "POST", "/attachments/uploads", { name: "見積書.pdf", mime: "application/pdf", size: 5, ...o });
  const put: Kit["put"] = async (b, body, mime = "application/pdf") =>
    (await route()).request(b.upload_url.slice(UPLOADS.length), {
      method: "PUT",
      headers: { "content-type": mime },
      body: new Uint8Array(body),
    });
  const done: Kit["done"] = async (url) => (await route()).request(url.slice(UPLOADS.length), { method: "POST" });
  const upload: Kit["upload"] = async (who, o = {}) => {
    const { body = Buffer.from("hello"), mime = "application/pdf", ...rest } = o;
    const b = await data<Begun>(await ask(who, { ...rest, mime, size: body.length }), 201);
    const p = await put(b, body, mime);
    if (p.status !== 200) throw new Error(`置けなかった（${p.status}）`);
    return (await data<{ attachment: FileView }>(await done(b.done_url))).attachment;
  };
  const world: Kit["world"] = async (label) => {
    const c = await t.f.company(`${t.run} ${label}`, "AT");
    const scope = (name: string, head: string) =>
      one("insert into scopes (tenant_id, parent_id, name, ticket_prefix) values ($1, $2, $3, $4) returning id", [
        c.tenantId,
        c.rootScope,
        name,
        head,
      ]);
    const dev = await scope("開発", "DV");
    const sales = await scope("営業", "SL");
    const person = (name: string, at: string, ticketAbility: "edit" | "view") =>
      t.f.person(c.tenantId, at, { name, ticketAbility });
    return {
      tenantId: c.tenantId,
      root: c.rootScope,
      dev,
      sales,
      writer: await person("佐藤", dev, "edit"),
      mate: await person("田中", dev, "edit"),
      viewer: await person("鈴木", dev, "view"),
      stranger: await person("伊藤", sales, "edit"),
      guest: await t.f.person(c.tenantId, c.rootScope, { name: "先方の人", role: "client" }),
    };
  };
  const seed: Kit["seed"] = async (who, o = {}) => {
    const id = randomUUID();
    await a.query(
      `insert into attachments (id, tenant_id, scope_id, owner_type, storage_ref, mime, size, name, uploaded_by, scanned_at, upload_expires_at)
       select $1, $2, m.scope_id, 'draft', $3, 'application/pdf', $4, $5, $6, now(), now() + make_interval(days => $7) from members m where m.id = $6`,
      [
        id,
        who.tenantId,
        o.ref ?? `tenants/${who.tenantId}/${randomUUID()}`,
        o.size ?? 5,
        o.name ?? "置いた物.pdf",
        who.id,
        o.expired ? -1 : 7,
      ],
    );
    return id;
  };
  const rules: Kit["rules"] = async (tenantId, o) => {
    await a.query("delete from attachment_settings where tenant_id = $1", [tenantId]);
    await a.query(
      `insert into attachment_settings (tenant_id, max_bytes, ceiling_bytes, max_files, unattached_days, blocked_extensions)
       select $1, coalesce($2::int, s.max_bytes), s.ceiling_bytes, coalesce($3::int, s.max_files), coalesce($4::int, s.unattached_days), coalesce($5::text[], s.blocked_extensions)
         from attachment_settings s where s.tenant_id is null`,
      [tenantId, o.max_bytes ?? null, o.max_files ?? null, o.unattached_days ?? null, o.blocked_extensions ?? null],
    );
  };
  const plan: Kit["plan"] = async (tenantId, o) => {
    const key = `k2066-${randomUUID().slice(0, 8)}`;
    const id = await one("insert into plans (key, name, price_monthly) values ($1, $2, 0) returning id", [
      key,
      `試験のプラン ${key}`,
    ]);
    plans.push(id);
    const quotas = [
      { key: "attachment_max", label: "1 つのファイルの大きさ", amount: o.max, unit: "MB" },
      { key: "attachment_total", label: "ファイルの合計の量", amount: o.total, unit: "GB" },
    ].filter((x) => typeof x.amount === "number");
    await a.query("insert into plan_versions (plan_id, version, quotas) values ($1, 1, $2::jsonb)", [
      id,
      JSON.stringify(quotas),
    ]);
    await a.query("update subscriptions set ended_at = now() where tenant_id = $1 and ended_at is null", [tenantId]);
    await a.query("insert into subscriptions (tenant_id, plan_id, started_at) values ($1, $2, now())", [tenantId, id]);
  };
  const ticket: Kit["ticket"] = (w, o = {}) =>
    one(
      `insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, created_by, due_on)
       select $1, $2, '', k.id, s.id, $3, $4::uuid, $4::uuid, $5
         from ticket_kinds k join ticket_stages s on s.tenant_id = k.tenant_id and s.key = $6 and s.deleted_at is null
        where k.tenant_id = $1 and k.name = 'タスク' and k.deleted_at is null returning id`,
      [
        w.tenantId,
        o.scope ?? w.dev,
        `請求書を送る ${randomUUID().slice(0, 8)}`,
        (o.assignee ?? w.mate).id,
        jstDay(3),
        o.stage ?? "doing",
      ],
    );
  const talk: Kit["talk"] = (w, owner, o = {}) =>
    one(
      `insert into conversations (tenant_id, scope_id, owner_member_id, title_auto, talk_kind, created_by)
       values ($1, $2, $3, true, $4, $3) returning id`,
      [w.tenantId, w.dev, owner.id, o.kind ?? "clone"],
    );
  const pc: Kit["pc"] = async (p) => {
    const x = await pairMemberForTest(a, p.id, "試験の PC");
    await a.query("update sessions set last_seen_at = now(), alive_at = now() where id = $1", [x.sid]);
    return { sessionId: x.sid, headers: { "x-bridge-session": x.token } };
  };
  const row: Kit["row"] = async (id) => (await q("select * from attachments where id = $1", [id]))[0]!;
  return {
    t,
    world,
    q,
    data,
    codeOf: async (r) => ((await r.clone().json()) as Json)["code"],
    ask,
    put,
    done,
    upload,
    seed,
    row,
    rules,
    plan,
    ticket,
    talk,
    pc,
    ref: async (id) => String((await row(id))["storage_ref"]),
    inStore: async (w, ref) => {
      const g = await t.objects.get({ tenantId: w.tenantId, userId: w.writer.id, role: "member" }, ref);
      return g.status === "done" ? { body: g.value.body, mime: g.value.meta.contentType } : null;
    },
  };
}
