// K-2066「ファイルを付ける」の単体の試験の 2：チケットに付ける（やり取り・本文・作る）・外す・見える範囲・移す・複製・ゲスト（口・本物の DB）。
//   名前の頭の行 ID（K2066-AP-…）は 11_tickets/K-2066.md の行の表と 1 対 1。土台は attachments.kit.ts（ゲストは F11/portal-world.ts も使う）。
//   上げた物を付ける所は、前からの口の attachment_ids。断りは { code, message }：404 E-ATT-007・410 E-ATT-006・422 E-ATT-005
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { jstDay } from "../../jst-clock.js";
import * as portal from "../F11/portal-world.js";
import type { Person } from "../fixture.js";
import { startAttachmentKit, type FileView, type Kit, type World } from "./attachments.kit.js";

type Row = Record<string, unknown>;
type Doc = { type: "doc"; content: Row[] };
let k: Kit;
let w: World;

const PNG = { name: "画面.png", mime: "image/png" };
const para = (text: string): Row => ({ type: "paragraph", content: [{ type: "text", text }] });
const image = (id: string): Row => ({ type: "image", attrs: { caption: "画面の写し", attachment_id: id } });
const doc = (...content: Row[]): Doc => ({ type: "doc", content });
const shown = (f: FileView, isImage = false) => ({ ...f, is_image: isImage });
const open = (who: Person | null, id: string) => k.t.call(who, "GET", `/attachments/${id}/file`);
const status = async (who: Person | null, id: string) => (await open(who, id)).status;
const post = (who: Person, ticket: string, ids: unknown, body = "見てください") =>
  k.t.call(who, "POST", `/tickets/${ticket}/messages`, { body, attachment_ids: ids });
const posted = async (who: Person, ticket: string, ids: string[]) =>
  k.data<{ id: string; message: { attachments: FileView[] } }>(await post(who, ticket, ids), 201);
const detail = async (who: Person, ticket: string) =>
  k.data<Row & { attachments: FileView[] }>(await k.t.call(who, "GET", `/tickets/${ticket}`));
const setBody = (who: Person, ticket: string, version: number, d: Doc, ids?: unknown) =>
  k.t.call(who, "PATCH", `/tickets/${ticket}/body`, {
    version,
    doc: d,
    ...(ids === undefined ? {} : { attachment_ids: ids }),
  });
const remove = (who: Person | null, ticket: string, id: string) =>
  k.t.call(who, "DELETE", `/tickets/${ticket}/attachments/${id}`);
const kindOf = async (x: World) =>
  String(
    (
      await k.q("select id from ticket_kinds where tenant_id = $1 and name = 'タスク' and deleted_at is null", [
        x.tenantId,
      ])
    )[0]!["id"],
  );
const create = async (x: World, extra: Row = {}, who = x.writer) =>
  k.t.call(who, "POST", "/tickets", {
    scope_id: x.dev,
    kind_id: await kindOf(x),
    title: "請求書を送る",
    assignee_member_id: who.id,
    due_on: jstDay(5),
    body: { doc: doc(para("月末に送る")) },
    ...extra,
  });
const created = async (x: World, extra: Row = {}) => String((await k.data(await create(x, extra), 201))["id"]);
const bodyText = async (ticket: string) =>
  JSON.stringify(
    (await k.q("select body from ticket_sections where ticket_id = $1 and section_key = 'body'", [ticket]))[0]?.[
      "body"
    ],
  );
const sqlTicket = (ticket: string, set: string, p: unknown[] = []) =>
  k.t.f.admin.query(`update tickets set ${set} where id = $1`, [ticket, ...p]);
const code = async (r: Response) => [r.status, await k.codeOf(r)];

beforeAll(async () => {
  k = await startAttachmentKit("k2066b", [
    "tickets",
    "ticket-body",
    "ticket-message-post",
    "ticket-message-edit",
    "ticket-timeline",
    "ticket-delete",
    "portal-read",
  ]);
  for (const op of ["createTicket", "getTicket", "updateTicketBody", "createTicketMessage", "removeTicketAttachment"])
    k.t.f.limits[op] = 10_000;
  w = await k.world("付ける");
}, 120_000);
afterAll(async () => {
  await k?.t.close();
});

describe("K-2066 やり取りに付ける（createTicketMessage）", () => {
  it("K2066-AP-021 上げた 2 つを付けて書く：201・items の message.attachments に上げた順で出る（絵は is_image が true）。行は書き込みの物になり、チケットのグループに入り、期限が消える。証跡 1 つ。一覧の口でも同じ並び。閲覧だけの人も付けられる", async () => {
    const t = await k.ticket(w);
    const a = await k.upload(w.writer);
    const b = await k.upload(w.writer, PNG);
    const item = await posted(w.writer, t, [b.id, a.id, a.id]);
    expect(item.message.attachments).toEqual([shown(a), shown(b, true)]);
    expect(await k.row(a.id)).toMatchObject({
      owner_type: "ticket_message",
      owner_id: item.id,
      scope_id: w.dev,
      upload_expires_at: null,
    });
    const list = await k.data<unknown>(await k.t.call(w.mate, "GET", `/tickets/${t}/timeline`));
    expect(JSON.stringify(list)).toContain(a.id);
    expect(JSON.stringify(list)).not.toContain("tenants/");
    expect(
      await k.t.n("select count(*) as n from audit_events where action = 'attachment.attach' and target_id = $1", [
        item.id,
      ]),
    ).toBe(1);
    expect((await posted(w.viewer, t, [(await k.upload(w.viewer)).id])).message.attachments).toHaveLength(1);
    expect((await posted(w.writer, t, [])).message.attachments).toEqual([]);
    // やり取りに付けた物は、本文の並びには出ない
    expect((await detail(w.writer, t)).attachments).toEqual([]);
  });

  it("K2066-AP-022 断り：ほかの人の物・無い物・上げ途中・もう付けた物は 404 E-ATT-007、期限切れは 410 E-ATT-006、数の上限を超えると 422 E-ATT-005（ちょうどは 201）、形の誤りは 422（欄 attachment_ids）、見えないチケットは 404。どれも書き込みを残さず、良い物は付けないまま残る", async () => {
    const x = await k.world("やり取りの断り");
    await k.rules(x.tenantId, { max_files: 2 });
    const t = await k.ticket(x);
    const good = await k.upload(x.writer);
    const used = await k.upload(x.writer);
    await posted(x.writer, t, [used.id]);
    await k.data(await k.ask(x.writer), 201);
    const half = String(
      (
        await k.q(
          "select id from attachments where tenant_id = $1 and storage_ref is null and upload_ref is not null",
          [x.tenantId],
        )
      )[0]!["id"],
    );
    const count = () => k.t.n("select count(*) as n from ticket_messages where ticket_id = $1", [t]);
    const before = await count();
    for (const bad of [(await k.upload(x.mate)).id, randomUUID(), half, used.id]) {
      const r = await post(x.writer, t, [good.id, bad]);
      expect(await code(r)).toEqual([404, "E-ATT-007"]);
      expect(await r.json()).toMatchObject({ message: expect.any(String) });
    }
    expect(await code(await post(x.writer, t, [good.id, await k.seed(x.writer, { expired: true })]))).toEqual([
      410,
      "E-ATT-006",
    ]);
    const two = (await k.upload(x.writer)).id;
    const three = (await k.upload(x.writer)).id;
    expect(await code(await post(x.writer, t, [good.id, two, three]))).toEqual([422, "E-ATT-005"]);
    for (const ids of ["x", [1], ["x"], null]) {
      const r = await post(x.writer, t, ids);
      expect(r.status, JSON.stringify(ids)).toBe(422);
      expect(JSON.stringify(await r.json())).toContain("attachment_ids");
    }
    expect((await post(x.stranger, t, [(await k.upload(x.stranger)).id])).status).toBe(404);
    expect(await count()).toBe(before);
    expect(await k.row(good.id)).toMatchObject({ owner_type: "draft", owner_id: null });
    expect((await posted(x.writer, t, [good.id, two])).message.attachments).toHaveLength(2);
  });
});

describe("K-2066 チケットを作る・本文に付ける", () => {
  it("K2066-AP-023 作る時に付ける：201 で、詳細の attachments に出る（本文の画像は送った並びに無くても付く）。断りは 404 E-ATT-007・410 E-ATT-006・422 E-ATT-005・形 422 で、チケットを作らない", async () => {
    const x = await k.world("作る");
    await k.rules(x.tenantId, { max_files: 2 });
    const a = await k.upload(x.writer);
    const img = await k.upload(x.writer, PNG);
    const t = await created(x, { attachment_ids: [a.id], body: { doc: doc(para("写し"), image(img.id)) } });
    expect((await detail(x.writer, t)).attachments).toEqual([shown(a), shown(img, true)]);
    expect((await detail(x.mate, t)).attachments).toHaveLength(2);
    expect((await detail(x.writer, await created(x))).attachments).toEqual([]);
    const count = () => k.t.n("select count(*) as n from tickets where tenant_id = $1", [x.tenantId]);
    const before = await count();
    const other = (await k.upload(x.mate, PNG)).id;
    const three = [(await k.upload(x.writer)).id, (await k.upload(x.writer)).id, (await k.upload(x.writer)).id];
    expect(await code(await create(x, { attachment_ids: [other] }))).toEqual([404, "E-ATT-007"]);
    expect(await code(await create(x, { body: { doc: doc(image(other)) } }))).toEqual([404, "E-ATT-007"]);
    expect(await code(await create(x, { attachment_ids: [await k.seed(x.writer, { expired: true })] }))).toEqual([
      410,
      "E-ATT-006",
    ]);
    expect(await code(await create(x, { attachment_ids: three }))).toEqual([422, "E-ATT-005"]);
    expect((await create(x, { attachment_ids: ["x"] })).status).toBe(422);
    expect(await count()).toBe(before);
  });

  it("K2066-AP-024 本文に足す：送るのは足す分だけで、前の物は残る。本文の画像の id だけでも付く。本文の字が同じ（changed が false）でもファイルは付く。鍵を送らなければ何も変わらない", async () => {
    const t = await k.ticket(w);
    const [a, b, img] = [await k.upload(w.writer), await k.upload(w.writer), await k.upload(w.writer, PNG)];
    const d = doc(para("手順"), image(img.id));
    const first = await k.data(await setBody(w.writer, t, 0, d, [a.id]));
    expect(first).toMatchObject({ changed: true });
    expect((await detail(w.writer, t)).attachments).toEqual([shown(a), shown(img, true)]);
    const v = Number(first["version"]);
    expect(await k.data(await setBody(w.writer, t, v, d, [b.id]))).toMatchObject({ changed: false });
    expect((await detail(w.writer, t)).attachments.map((x) => x.id)).toEqual([a.id, b.id, img.id]);
    await k.data(await setBody(w.writer, t, v, doc(para("画像を外した本文"))));
    expect((await detail(w.writer, t)).attachments).toHaveLength(3);
  });

  it("K2066-AP-025 本文の断り：ほかの人の物・ほかのチケットの画像は 404 E-ATT-007・期限切れは 410・数の超えは 422 E-ATT-005・形は 422。版が古ければ 409 で、本文もファイルも変わらない。前の版に戻せるよう、このチケットに付いた画像は外した後でも本文に書ける", async () => {
    const x = await k.world("本文の断り");
    await k.rules(x.tenantId, { max_files: 1 });
    const t = await k.ticket(x);
    const other = await k.ticket(x);
    const mine = await k.upload(x.writer, PNG);
    await k.data(await setBody(x.writer, other, 0, doc(image(mine.id))));
    const good = await k.upload(x.writer, PNG);
    const v = Number((await k.data(await setBody(x.writer, t, 0, doc(para("元"), image(good.id)))))["version"]);
    const before = await bodyText(t);
    const next = doc(para("新しい"));
    const fresh = await k.upload(x.writer);
    const more = await k.upload(x.writer);
    expect(await code(await setBody(x.writer, t, v, next, [(await k.upload(x.mate)).id]))).toEqual([404, "E-ATT-007"]);
    expect(await code(await setBody(x.writer, t, v, doc(image(mine.id))))).toEqual([404, "E-ATT-007"]);
    expect(await code(await setBody(x.writer, t, v, next, [await k.seed(x.writer, { expired: true })]))).toEqual([
      410,
      "E-ATT-006",
    ]);
    expect(await code(await setBody(x.writer, t, v, next, [fresh.id, more.id]))).toEqual([422, "E-ATT-005"]);
    expect((await setBody(x.writer, t, v, next, "x")).status).toBe(422);
    expect(await code(await setBody(x.writer, t, v + 5, next, [fresh.id]))).toEqual([409, "E-SEC-004"]);
    expect(await bodyText(t)).toBe(before);
    expect(await k.row(fresh.id)).toMatchObject({ owner_type: "draft", owner_id: null });
    expect((await remove(x.writer, t, good.id)).status).toBe(200);
    const v2 = Number((await k.data(await setBody(x.writer, t, v, next)))["version"]);
    expect((await setBody(x.writer, t, v2, doc(para("戻した"), image(good.id)))).status).toBe(200);
  });
});

describe("K-2066 外す（removeTicketAttachment）", () => {
  it("K2066-AP-026 外す：200・答えの鍵は id だけ。詳細から消え、開けなくなり、ほかの物は残る。証跡 1 つ（名前を入れない）", async () => {
    const [a, b] = [await k.upload(w.writer), await k.upload(w.writer)];
    const t = await created(w, { attachment_ids: [a.id, b.id] });
    expect(await status(w.mate, a.id)).toBe(200);
    expect(await k.data(await remove(w.mate, t, a.id))).toEqual({ id: a.id });
    expect((await detail(w.writer, t)).attachments.map((x) => x.id)).toEqual([b.id]);
    expect(await status(w.writer, a.id)).toBe(404);
    expect(await status(w.writer, b.id)).toBe(200);
    const aud = await k.q("select payload from audit_events where action = 'attachment.remove' and target_id = $1", [
      t,
    ]);
    expect(aud).toHaveLength(1);
    expect(JSON.stringify(aud)).not.toContain("見積書");
  });

  it("K2066-AP-027 外す断り：ログインなし 401・閲覧だけの人 403・見えないチケット 404・ほかのチケットの物とやり取りの物と 2 度目は 404・id の形 422・完了したチケットは 409 E-SEC-005。どれも外れない", async () => {
    const a = await k.upload(w.writer);
    const t = await created(w, { attachment_ids: [a.id] });
    const c = await k.upload(w.writer);
    const other = await created(w, { attachment_ids: [c.id] });
    const m = await k.upload(w.writer);
    await posted(w.writer, t, [m.id]);
    expect((await remove(null, t, a.id)).status).toBe(401);
    expect((await remove(w.viewer, t, a.id)).status).toBe(403);
    expect((await remove(w.stranger, t, a.id)).status).toBe(404);
    for (const id of [c.id, m.id, randomUUID()]) expect((await remove(w.writer, t, id)).status).toBe(404);
    expect((await remove(w.writer, t, "x")).status).toBe(422);
    await sqlTicket(t, "completed_at = now(), completed_by = $2", [w.writer.id]);
    expect(await code(await remove(w.writer, t, a.id))).toEqual([409, "E-SEC-005"]);
    for (const id of [a.id, c.id, m.id]) expect((await k.row(id))["deleted_at"]).toBeNull();
    expect((await remove(w.writer, other, c.id)).status).toBe(200);
    expect((await remove(w.writer, other, c.id)).status).toBe(404);
  });
});

describe("K-2066 見える範囲・消した後・移した後", () => {
  it("K2066-AP-028 見える範囲はチケットと同じ：同じグループの人は本文の物もやり取りの物も開ける（閲覧だけの人も）。ほかのグループの人・別の会社の人は 404。チケットを消すと、付けた人も 404 になり、戻すと開ける", async () => {
    const other = await k.world("見える別の会社");
    const a = await k.upload(w.writer);
    const t = await created(w, { attachment_ids: [a.id] });
    const m = await k.upload(w.writer);
    await posted(w.writer, t, [m.id]);
    for (const id of [a.id, m.id]) {
      expect(await status(w.mate, id)).toBe(200);
      expect(await status(w.viewer, id)).toBe(200);
      expect(await status(w.stranger, id)).toBe(404);
      expect(await status(other.writer, id)).toBe(404);
    }
    expect((await k.t.call(w.writer, "DELETE", `/tickets/${t}`)).status).toBe(200);
    for (const id of [a.id, m.id]) expect(await status(w.writer, id)).toBe(404);
    await sqlTicket(t, "deleted_at = null");
    for (const id of [a.id, m.id]) expect(await status(w.mate, id)).toBe(200);
  });

  it("K2066-AP-029 書き込みを消した後：付いた物も一緒に消え、書いた人も 404。ほかの書き込みの物は残る。使っている量も減る", async () => {
    const x = await k.world("書き込みを消す");
    const t = await k.ticket(x);
    const a = await k.upload(x.writer, { body: Buffer.alloc(30, 1) });
    const b = await k.upload(x.writer);
    const item = await posted(x.writer, t, [a.id]);
    await posted(x.writer, t, [b.id]);
    expect((await k.t.call(x.writer, "DELETE", `/ticket_messages/${item.id}`)).status).toBe(200);
    expect(await status(x.writer, a.id)).toBe(404);
    expect((await k.row(a.id))["deleted_at"]).toBeTruthy();
    expect(await status(x.mate, b.id)).toBe(200);
    expect(await k.data(await k.t.call(x.writer, "GET", "/attachments/settings"))).toMatchObject({
      total_bytes_used: b.size,
    });
  });

  it("K2066-AP-030 グループを移した後：本文の物もやり取りの物も移った先のグループの物になり、移った先の人が開け、前のグループの人は 404", async () => {
    const a = await k.upload(w.writer);
    const t = await created(w, { attachment_ids: [a.id] });
    const m = await k.upload(w.writer);
    await posted(w.writer, t, [m.id]);
    await sqlTicket(t, "scope_id = $2, assignee_member_id = $3", [w.sales, w.stranger.id]);
    for (const id of [a.id, m.id]) {
      expect((await k.row(id))["scope_id"]).toBe(w.sales);
      expect(await status(w.stranger, id)).toBe(200);
      expect(await status(w.mate, id)).toBe(404);
    }
  });

  it("K2066-AP-031 同時に付ける：同じ物を 2 つのチケットに同時に付けると、通るのは 1 つだけ（もう片方は 404 E-ATT-007 で書き込みを残さない）。同じ Idempotency-Key で 2 回送っても書き込みは 1 つ", async () => {
    const [t1, t2] = [await k.ticket(w), await k.ticket(w)];
    const a = await k.upload(w.writer);
    const got = await Promise.all([post(w.writer, t1, [a.id]), post(w.writer, t2, [a.id])]);
    expect(got.map((r) => r.status).sort()).toEqual([201, 404]);
    const count = (...ids: string[]) =>
      k.t.n("select count(*) as n from ticket_messages where ticket_id = any($1::uuid[]) and kind = 'post'", [ids]);
    expect(await count(t1, t2)).toBe(1);
    const t3 = await k.ticket(w);
    const b = await k.upload(w.writer);
    const headers = { ...w.writer.auth, "idempotency-key": randomUUID() };
    const send = () =>
      k.t.f.req("POST", `/tickets/${t3}/messages`, { headers, body: { body: "見てください", attachment_ids: [b.id] } });
    const one = await k.data(await send(), 201);
    expect((await k.data(await send(), 201))["id"]).toBe(one["id"]);
    expect(await count(t3)).toBe(1);
  });
});

describe("K-2066 複製（createTicket の duplicate_of）", () => {
  it("K2066-AP-032 copy に attachments：付いた物が新しい行で写り（同じ実体・合計の量は増えない）、元で外しても写しは開ける。選ばなければ写らない。本文の画像は本文を写すといつも写り、本文の中の id が新しい行を指す（子も同じ）。同じ名前を 2 つ送ると 422", async () => {
    const x = await k.world("複製");
    const a = await k.upload(x.writer);
    const img = await k.upload(x.writer, PNG);
    const src = await created(x, { attachment_ids: [a.id], body: { doc: doc(para("元"), image(img.id)) } });
    const kidImg = await k.upload(x.writer, PNG);
    const kid = await created(x, { title: "子", parent_ticket_id: src, body: { doc: doc(image(kidImg.id)) } });
    const used = async () =>
      (await k.data(await k.t.call(x.writer, "GET", "/attachments/settings")))["total_bytes_used"];
    const before = await used();

    const all = await created(x, { duplicate_of: src, copy: ["body", "children", "attachments"] });
    const files = (await detail(x.writer, all)).attachments;
    expect(files.map((f) => f.name)).toEqual([a.name, img.name]);
    for (const f of files) expect([a.id, img.id]).not.toContain(f.id);
    expect(await k.ref(files[0]!.id)).toBe(await k.ref(a.id));
    const text = await bodyText(all);
    expect(text).toContain(files[1]!.id);
    expect(text).not.toContain(img.id);
    const copiedKid = String(
      (await k.q("select id from tickets where parent_ticket_id = $1 and deleted_at is null", [all]))[0]!["id"],
    );
    const kidFiles = (await detail(x.writer, copiedKid)).attachments;
    expect(kidFiles).toHaveLength(1);
    expect(await bodyText(copiedKid)).toContain(kidFiles[0]!.id);
    expect(await bodyText(kid)).toContain(kidImg.id);
    expect(await used()).toBe(before);
    expect((await remove(x.writer, src, a.id)).status).toBe(200);
    expect(await status(x.mate, files[0]!.id)).toBe(200);
    expect(await used()).toBe(before);

    const bodyOnly = await created(x, { duplicate_of: src, copy: ["body"] });
    expect((await detail(x.writer, bodyOnly)).attachments.map((f) => f.name)).toEqual([img.name]);
    const none = await created(x, { duplicate_of: src, copy: [] });
    expect((await detail(x.writer, none)).attachments).toEqual([]);
    const extra = await k.upload(x.writer);
    const plus = await created(x, { duplicate_of: src, copy: ["attachments"], attachment_ids: [extra.id] });
    expect((await detail(x.writer, plus)).attachments.map((f) => f.id)).toContain(extra.id);
    expect((await create(x, { duplicate_of: src, copy: ["attachments", "attachments"] })).status).toBe(422);
  });
});

describe("K-2066 ゲスト（getPortalAttachmentFile）", () => {
  it("K2066-AP-033 見せているチケットの、見せた後の書き込みの物だけ：やり取りに attachments が出て 200 で開ける。見せていない書き込み・本文の物・見せるのをやめた後・消した書き込み・ほかのゲストのグループの人は 404。ログインなし 401・社内の役 403", async () => {
    const f = k.t.f;
    const p = await portal.world(f, "K2066");
    const g = await portal.guest(f, p, "山田", p.gA);
    const outsider = await portal.guest(f, p, "鈴木", p.gB);
    const t = await portal.ticket(f, p);
    await portal.share(f, p, t, p.gA);
    const put = async (visible: boolean) => {
      const file = await k.upload(p.boss);
      const item = await posted(p.boss, t, [file.id]);
      await f.admin.query("update ticket_messages set guest_visible = $2 where id = $1", [item.id, visible]);
      return { file, message: item.id };
    };
    const seen = await put(true);
    const hidden = await put(false);
    const inBody = await k.upload(p.boss);
    const at = Number(
      (await k.q("select version from ticket_sections where ticket_id = $1 and section_key = 'body'", [t]))[0]![
        "version"
      ],
    );
    await k.data(await setBody(p.boss, t, at, doc(para("本文")), [inBody.id]));
    const file = (headers: Record<string, string>, id: string) =>
      f.req("GET", `/portal/attachments/${id}/file`, { headers });
    const asG = (x: Person) => portal.asG(f, x);

    const view = await k.data<{ messages: { id: string; attachments: FileView[] }[] }>(
      await f.req("GET", `/portal/tickets/${t}`, { headers: asG(g) }),
    );
    expect(view.messages.find((m) => m.id === seen.message)!.attachments).toEqual([shown(seen.file)]);
    expect(JSON.stringify(view)).not.toContain(hidden.file.id);
    expect(JSON.stringify(view)).not.toContain(inBody.id);
    const d = await k.data(await file(asG(g), seen.file.id));
    expect(Object.keys(d).sort()).toEqual(["expires_at", "mime", "name", "url"]);
    for (const id of [hidden.file.id, inBody.id, randomUUID()]) expect((await file(asG(g), id)).status).toBe(404);
    expect((await file(asG(outsider), seen.file.id)).status).toBe(404);
    expect((await file({}, seen.file.id)).status).toBe(401);
    expect((await file(portal.asM(f, p.boss), seen.file.id)).status).toBe(403);
    // 社内の口はゲストに開かない
    expect((await f.req("GET", `/attachments/${seen.file.id}/file`, { headers: asG(g) })).status).toBe(403);
    await f.admin.query("update ticket_guest_shares set deleted_at = now() where ticket_id = $1", [t]);
    expect((await file(asG(g), seen.file.id)).status).toBe(404);
    await f.admin.query("update ticket_guest_shares set deleted_at = null where ticket_id = $1", [t]);
    expect((await file(asG(g), seen.file.id)).status).toBe(200);
    await f.admin.query("update ticket_messages set deleted_at = now(), deleted_by = $2 where id = $1", [
      seen.message,
      p.boss.id,
    ]);
    expect((await file(asG(g), seen.file.id)).status).toBe(404);
  });
});
