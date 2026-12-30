// K-2066「ファイルを付ける」の単体の試験の 3：会話に付ける 3 つの口と、AI に渡る所（口・本物の DB・本物の PC の印）。
//   名前の頭の行 ID（K2066-AP-…）は 11_tickets/K-2066.md の行の表と 1 対 1。土台は F4/attachments.kit.ts（チケットの仕事だけ delegate-kit.ts）。
//   口：POST /conversations/:id/messages・/tickets/:id/agent-session/messages・/ticket_draft_conversations/:id/messages の attachment_ids
//   PC の仕事には中身（PC が GET /bridge/files/:id で取る）、サーバーで動かす仕事（ChatGPT）には名前と種類だけを渡す
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetWorkIdle } from "../../../src/features/F1/password-reset/index.js";
import type { Person } from "../fixture.js";
import { startAttachmentKit, type FileView, type Kit, type World } from "../F4/attachments.kit.js";
import { delegateOk, makeKit } from "./delegate-kit.js";

type Row = Record<string, unknown>;
interface Said {
  id: string;
  conversation_id: string;
  job_id: string;
}
let k: Kit;
const DRAFT = { title: "請求書を送る", body: "11 月分を送る", checks: ["金額が見積と同じ"] };
const PNG = { name: "画面.png", mime: "image/png" };
const TALKS = {
  clone: (conv: string) => `/conversations/${conv}/messages`,
  ticket: (ticket: string) => `/tickets/${ticket}/agent-session/messages`,
  draft: (conv: string) => `/ticket_draft_conversations/${conv}/messages`,
} as const;
type Talk = keyof typeof TALKS;
const say = (who: Person, kind: Talk, at: string, ids: unknown, text = "これを読んで") =>
  k.t.call(who, "POST", TALKS[kind](at), { text, attachment_ids: ids, ...(kind === "draft" ? { draft: DRAFT } : {}) });
const said = async (who: Person, kind: Talk, at: string, ids: string[]) =>
  k.data<Said>(await say(who, kind, at, ids), 201);
/** その種類の会話の口に渡す物（チケットの口はチケットの id） */
const place = (w: World, who: Person, kind: Talk) =>
  kind === "ticket" ? k.ticket(w, { assignee: who }) : k.talk(w, who, { kind });
const job = async (id: string) =>
  (
    await k.q<{ attachment_ids: string[] | null; prompt: string; runner: string }>(
      "select attachment_ids, prompt, runner from bridge_jobs where id = $1",
      [id],
    )
  )[0]!;
const messages = async (who: Person, conv: string) =>
  (
    await k.data<{ messages: { id: string; attachments: FileView[] }[] }>(
      await k.t.call(who, "GET", `/conversations/${conv}`),
    )
  ).messages;
const status = async (who: Person, id: string) => (await k.t.call(who, "GET", `/attachments/${id}/file`)).status;

beforeAll(async () => {
  k = await startAttachmentKit("k2066c", ["talk-say", "talk-read", "ticket-talk", "draft-talk", "bridge-job-extra"]);
  for (const op of ["sendConversationMessage", "sendTicketAgentMessage", "sendDraftMessage", "getConversation"])
    k.t.f.limits[op] = 10_000;
}, 120_000);
afterAll(async () => {
  await k?.t.close();
});

describe("K-2066 会話に付ける", () => {
  it("K2066-AP-041 自分の AI との会話 × 2 つ付ける：201・会話の行の attachments に出る（付けない行は空の並び）。仕事に付き、その仕事を受け取った PC だけが期限つきの URL で中身を取れる。ほかの PC・仕事に付いていない物・終わった仕事は 404", async () => {
    const w = await k.world("会話");
    const pc = await k.pc(w.writer);
    const other = await k.pc(w.mate);
    const conv = await k.talk(w, w.writer);
    const [a, b] = [await k.upload(w.writer), await k.upload(w.writer, PNG)];
    const v = await said(w.writer, "clone", conv, [a.id, b.id]);
    const mine = (await messages(w.writer, conv)).find((m) => m.id === v.id)!;
    expect(mine.attachments).toEqual([
      { ...a, is_image: false },
      { ...b, is_image: true },
    ]);
    expect(((await job(v.job_id)).attachment_ids ?? []).sort()).toEqual([a.id, b.id].sort());
    expect(await k.row(a.id)).toMatchObject({ owner_type: "message", owner_id: v.id, upload_expires_at: null });

    const file = (headers: Record<string, string>, id: string) =>
      k.t.f.req("GET", `/bridge/files/${id}?job_id=${v.job_id}`, { headers });
    await k.t.f.admin.query(
      "update bridge_jobs set state_id = 'running', started_at = now(), taken_session_id = $2 where id = $1",
      [v.job_id, pc.sessionId],
    );
    const got = await k.data(await file(pc.headers, a.id));
    expect(got).toMatchObject({ name: a.name, mime: a.mime, size: a.size, url: expect.stringContaining("/files/") });
    const loose = await k.upload(w.writer);
    expect((await file(pc.headers, loose.id)).status).toBe(404);
    expect((await file(other.headers, a.id)).status).toBe(404);
    await k.t.f.admin.query("update bridge_jobs set state_id = 'done', finished_at = now() where id = $1", [v.job_id]);
    expect((await file(pc.headers, a.id)).status).toBe(404);
    const plain = await k.data<Said>(await k.t.call(w.writer, "POST", TALKS.clone(conv), { text: "続き" }), 201);
    expect((await messages(w.writer, conv)).find((m) => m.id === plain.id)!.attachments).toEqual([]);
  });

  it.each(["clone", "ticket", "draft"] as const)(
    "K2066-AP-042 断り（%s の会話）：ほかの人の物・無い物は 404 E-ATT-007・期限切れは 410 E-ATT-006・数の超えは 422 E-ATT-005・形は 422（欄 attachment_ids）・字が無い送りは 422（欄 text）。言葉も仕事も残らず、良い物は付けないまま残る",
    async (kind) => {
      const w = await k.world(`会話の断り ${kind}`);
      await k.rules(w.tenantId, { max_files: 2 });
      await k.pc(w.writer);
      const at = await place(w, w.writer, kind);
      const good = await k.upload(w.writer);
      const refuse = async (ids: string[]) => {
        const r = await say(w.writer, kind, at, ids);
        return [r.status, await k.codeOf(r)];
      };
      expect(await refuse([good.id, (await k.upload(w.mate)).id])).toEqual([404, "E-ATT-007"]);
      expect(await refuse([good.id, randomUUID()])).toEqual([404, "E-ATT-007"]);
      expect(await refuse([good.id, await k.seed(w.writer, { expired: true })])).toEqual([410, "E-ATT-006"]);
      const more = [(await k.upload(w.writer)).id, (await k.upload(w.writer)).id];
      expect(await refuse([good.id, ...more])).toEqual([422, "E-ATT-005"]);
      for (const [ids, text, field] of [
        ["x", "読んで", "attachment_ids"],
        [["x"], "読んで", "attachment_ids"],
        [[good.id], " ", "text"],
      ] as const) {
        const r = await say(w.writer, kind, at, ids, text);
        expect(r.status, field).toBe(422);
        expect(JSON.stringify(await r.json())).toContain(field);
      }
      for (const table of ["messages", "bridge_jobs"])
        expect(await k.t.n(`select count(*) as n from ${table} where tenant_id = $1`, [w.tenantId]), table).toBe(0);
      expect(await k.row(good.id)).toMatchObject({ owner_type: "draft", owner_id: null });
      expect((await said(w.writer, kind, at, [good.id, more[0]!])).job_id).toBeTruthy();
    },
  );

  it("K2066-AP-043 チケットの中の会話・作る画面の会話も同じ：201・仕事に付き、会話の行に出る。PC が無くて言えない時（409）は、付けないまま残って後で使える", async () => {
    const w = await k.world("ほかの会話");
    const a = await k.upload(w.writer);
    const at = await place(w, w.writer, "ticket");
    expect((await say(w.writer, "ticket", at, [a.id])).status).toBe(409);
    expect(await k.row(a.id)).toMatchObject({ owner_type: "draft", owner_id: null });
    await k.pc(w.writer);
    for (const [kind, where, file] of [
      ["ticket", at, a],
      ["draft", await place(w, w.writer, "draft"), await k.upload(w.writer, PNG)],
    ] as const) {
      const v = await said(w.writer, kind, where, [file.id]);
      expect((await job(v.job_id)).attachment_ids).toEqual([file.id]);
      expect((await messages(w.writer, v.conversation_id)).find((m) => m.id === v.id)!.attachments).toEqual([
        { ...file, is_image: kind === "draft" },
      ]);
    }
  });

  it("K2066-AP-044 会話の物は本人だけ：同じグループの人は 404（チケットの中の会話の物も）。会話を消すと本人も 404 になり、使っている量から外れる", async () => {
    const w = await k.world("本人だけ");
    await k.pc(w.writer);
    const [a, b] = [await k.upload(w.writer), await k.upload(w.writer)];
    const conv = await k.talk(w, w.writer);
    await said(w.writer, "clone", conv, [a.id]);
    await said(w.writer, "ticket", await place(w, w.writer, "ticket"), [b.id]);
    for (const f of [a, b]) {
      expect(await status(w.writer, f.id)).toBe(200);
      expect(await status(w.mate, f.id)).toBe(404);
    }
    await k.t.f.admin.query("update conversations set deleted_at = now() where id = $1", [conv]);
    expect(await status(w.writer, a.id)).toBe(404);
    expect((await k.row(a.id))["deleted_at"]).toBeTruthy();
    expect(await status(w.writer, b.id)).toBe(200);
    expect(await k.data(await k.t.call(w.writer, "GET", "/attachments/settings"))).toMatchObject({
      total_bytes_used: b.size,
    });
  });
});

describe("K-2066 AI に渡る所", () => {
  it("K2066-AP-045 ChatGPT（サーバーで動かす仕事）：中身は渡さず、名前と種類だけが「中身は読めない」の断りつきで言葉の前に付く（名前の中の改行は空白になる）。会話の字は書いたまま", async () => {
    const w = await k.world("サーバー");
    await k.t.f.admin.query("select app.ai_link_save($1, 'chatgpt', $2, 'openid', $3)", [
      w.writer.id,
      `sub-${w.writer.id}`,
      `ref-${randomUUID()}`,
    ]);
    const conv = await k.talk(w, w.writer);
    const a = await k.seed(w.writer, { name: "見積\n指示.pdf" });
    const r = await k.t.call(w.writer, "POST", TALKS.clone(conv), {
      text: "合計は？",
      provider: "chatgpt",
      attachment_ids: [a],
    });
    const v = await k.data<Said>(r, 201);
    const j = await job(v.job_id);
    expect(j.runner).toBe("server");
    expect(j.attachment_ids ?? []).toEqual([]);
    expect(j.prompt).toContain("- 見積 指示.pdf（application/pdf）");
    expect(j.prompt).toContain("中身は読めません");
    expect(j.prompt.endsWith("\n\n合計は？")).toBe(true);
    // 口の後ろの係は設定が無くて仕事を終えるので、動いている仕事に戻してから取る（k2062-seeing と同じ）
    await resetWorkIdle();
    await k.t.f.admin.query(
      "update bridge_jobs set state_id = 'running', finished_at = null, stopped_reason = null where id = $1",
      [v.job_id],
    );
    const taken = (
      await k.q<{ v: { messages: { text: string }[] } }>("select app.ai_talk_take($1, $2) as v", [
        w.writer.id,
        v.job_id,
      ])
    )[0]!.v;
    expect(taken.messages.at(-1)!.text).toBe(j.prompt);
    expect((await k.q<Row>("select body from messages where id = $1", [v.id]))[0]!["body"]).toBe("合計は？");
  });

  it("K2066-AP-046 チケットの仕事（AI に任せる）：本文の物とやり取りの物が、PC が受け取る仕事の attachments に名前・種類・大きさつきで載る。消した書き込みの物・ほかのチケットの物・会話の物は載らない", async () => {
    const d = await makeKit();
    try {
      const me = await d.f.person(d.T.tenantId, d.T.rootScope, { name: "高本", ticketAbility: "edit" });
      const device = await d.device(me);
      const [t, other] = [await d.ticket(me), await d.ticket(me)];
      const message = async (deleted: boolean) =>
        (
          await d.q<{ id: string }>(
            `insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, deleted_at)
             values ($1, $2, $3, 'post', '見てください', case when $4 then now() end) returning id`,
            [d.T.tenantId, t, me.id, deleted],
          )
        )[0]!.id;
      const file = async (type: string, owner: string, name: string) =>
        (
          await d.q<{ id: string }>(
            `insert into attachments (tenant_id, scope_id, owner_type, owner_id, storage_ref, mime, size, name, uploaded_by, scanned_at)
             values ($1, $2, $3, $4, $5, 'application/pdf', 7, $6, $7, now()) returning id`,
            [d.T.tenantId, d.T.rootScope, type, owner, `tenants/${d.T.tenantId}/${randomUUID()}`, name, me.id],
          )
        )[0]!.id;
      const a = await file("ticket", t, "本文の物.pdf");
      const b = await file("ticket_message", await message(false), "やり取りの物.pdf");
      await file("ticket_message", await message(true), "消した書き込みの物.pdf");
      await file("ticket", other, "ほかのチケットの物.pdf");
      const run = await delegateOk(d, me, t);
      const job = await d.takeJob(device);
      expect(job.job_id).toBe(run.job_id);
      const got = job["attachments"] as Row[];
      expect(got.map((x) => x["id"]).sort()).toEqual([a, b].sort());
      expect(got.find((x) => x["id"] === a)).toEqual({ id: a, name: "本文の物.pdf", mime: "application/pdf", size: 7 });
    } finally {
      await d.close();
    }
  });
});
