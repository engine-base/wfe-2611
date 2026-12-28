// K-2031「本線に入れた画面と下絵の違いの直し」のうち、会話（スレッド）の口の試験（本物の DB。土台 talk.harness.ts）。
//   行 ID（K2031-API-04x）は 11_tickets/K-2031.md の表と 1 対 1。正の絵は下絵 v2-clone-thread（会話の一覧に、ふつうの会話とスレッドが同じ並びで出る・行の印）。
//   listConversations GET /conversations?kinds=clone,ticket
//     kinds が無い → 今までどおり（clone だけ・1 行の鍵は id・title・updated_at・last_text・starred の 5 つ。starred は K-2057 が足した）
//     kinds が在る → 1 行の鍵は 7 つ（上の 5 つ＋talk_kind・thread）。thread は clone なら null、ticket なら { ticket_id, number, title, mark }
//     mark は done（チケットが終わり）＞ approval（承認待ち）＞ working（AI が作業中）＞ waiting_answer（最後の行が AI の吹き出し）＞ null
//   承認待ちの行が出来た時、そのチケットのスレッドに知らせの行「承認待ちへ ・ HH:MM」が 1 つ入る（DB の引き金）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupTalk, type Person } from "./talk.harness.js";

const h = setupTalk(["talk-read"], ["listConversations", "listConversationMessages"]);

type Row = Record<string, unknown>;
const list = (who: Person | null, qs = "") => h.call(who, "GET", `/conversations${qs}`);
const msgs = (who: Person | null, id: string) => h.call(who, "GET", `/conversations/${id}/messages`);
const data = async <T>(r: Response): Promise<T> => {
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as T;
};
const BOTH = "?kinds=clone,ticket";
const KEYS5 = ["id", "last_text", "starred", "title", "updated_at"];
const KEYS7 = ["id", "last_text", "starred", "talk_kind", "thread", "title", "updated_at"];
const THREAD_KEYS = ["mark", "number", "ticket_id", "title"];
const markOf = (rows: Row[], id: string): unknown =>
  (rows.find((x) => x["id"] === id)?.["thread"] as Row | null)?.["mark"];

describe("K-2031 会話の一覧にスレッドを並べる（listConversations の kinds）", () => {
  it("K2031-API-040 kinds=clone,ticket：ふつうの会話とスレッドが新しい順の 1 つの並び・1 行の鍵は 7 つ・スレッドの thread は ticket_id・number・title・mark の 4 つ・ふつうの会話の thread は null。kinds が無ければ今までどおり 5 つの鍵で clone だけ", async () => {
    const w = await h.world("k2031-040");
    const t = await h.ticket(w, { title: "あおば商店 請求書の作成" });
    const talk = await h.conversation(w, w.me, { title: "来週の段取りの相談", updatedMinAgo: 1 });
    const thread = await h.conversation(w, w.me, { kind: "ticket", ticket: t.id, updatedMinAgo: 5 });
    const old = await h.conversation(w, w.me, { title: "提案書の言い回し", updatedMinAgo: 30 });
    await h.conversation(w, w.me, { kind: "draft" });
    const rows = await data<Row[]>(await list(w.me, BOTH));
    expect(rows.map((x) => x["id"])).toEqual([talk, thread, old]);
    for (const x of rows) expect(Object.keys(x).sort()).toEqual(KEYS7);
    expect(rows[0]).toMatchObject({ talk_kind: "clone", thread: null });
    expect(rows[1]?.["talk_kind"]).toBe("ticket");
    const th = rows[1]?.["thread"] as Row;
    expect(Object.keys(th).sort()).toEqual(THREAD_KEYS);
    expect(th).toMatchObject({ ticket_id: t.id, number: t.number, title: "あおば商店 請求書の作成" });
    const plain = await data<Row[]>(await list(w.me));
    expect(plain.map((x) => x["id"])).toEqual([talk, old]);
    for (const x of plain) expect(Object.keys(x).sort()).toEqual(KEYS5);
    const only = await data<Row[]>(await list(w.me, "?kinds=ticket"));
    expect(only.map((x) => x["id"])).toEqual([thread]);
  });

  it("K2031-API-041 行の印：チケットが終わり → done／承認待ちの行が在る → approval／AI の仕事が動いている → working／最後の行が AI の吹き出し → waiting_answer／最後の行が自分の吹き出し・行が無い → null。重なった時は done・approval・working・waiting_answer の順に先の物", async () => {
    const w = await h.world("k2031-041");
    const mk = async (o: { completed?: boolean } = {}) => {
      const t = await h.ticket(w, o);
      return { t, c: await h.conversation(w, w.me, { kind: "ticket", ticket: t.id }) };
    };
    const done = await mk({ completed: true });
    await h.message(done.c, { who: "ai", text: "終わりました" });
    const approval = await mk();
    await h.message(approval.c, { who: "ai", text: "承認待ちに上げます" });
    await h.approval(w, approval.t.id);
    await h.job(w, w.me, approval.c, { state: "running" });
    const working = await mk();
    await h.message(working.c, { who: "ai", text: "下書きしました" });
    await h.job(w, w.me, working.c, { state: "running" });
    const asking = await mk();
    await h.message(asking.c, { who: "me", text: "質問には答えて。", minAgo: 2 });
    await h.message(asking.c, {
      who: "ai",
      text: "値引きに応じるかどうかは、私では決められません。どうしますか？",
      minAgo: 1,
    });
    const mine = await mk();
    await h.message(mine.c, { who: "ai", text: "下書きしました", minAgo: 2 });
    await h.message(mine.c, { who: "me", text: "税込に直して", minAgo: 1 });
    const empty = await mk();
    const rows = await data<Row[]>(await list(w.me, BOTH));
    expect(markOf(rows, done.c)).toBe("done");
    expect(markOf(rows, approval.c)).toBe("approval");
    expect(markOf(rows, working.c)).toBe("working");
    expect(markOf(rows, asking.c)).toBe("waiting_answer");
    expect(markOf(rows, mine.c)).toBeNull();
    expect(markOf(rows, empty.c)).toBeNull();
  });

  it("K2031-API-042 守り：出るのは自分が持ち主のスレッドだけ（同じグループの別の人・別の会社・消した会話は出ない）。チケットが消してある・見られなくなったスレッドは、行は出るが thread の number と title は null（題は会話の題のまま）", async () => {
    const w = await h.world("k2031-042");
    const t = await h.ticket(w);
    const mine = await h.conversation(w, w.me, { kind: "ticket", ticket: t.id });
    await h.conversation(w, w.other, { kind: "ticket", ticket: t.id });
    const goneT = await h.ticket(w, { deleted: true });
    const lost = await h.conversation(w, w.me, {
      kind: "ticket",
      ticket: goneT.id,
      title: "消したチケットの会話",
      updatedMinAgo: 3,
    });
    const delT = await h.ticket(w);
    await h.conversation(w, w.me, { kind: "ticket", ticket: delT.id, deleted: true });
    const foreign = await h.world("k2031-042-別の会社");
    const ft = await h.ticket(foreign);
    await h.conversation(foreign, foreign.me, { kind: "ticket", ticket: ft.id });
    const rows = await data<Row[]>(await list(w.me, BOTH));
    expect(rows.map((x) => x["id"])).toEqual([mine, lost]);
    expect(rows[1]).toMatchObject({ title: "消したチケットの会話" });
    expect(rows[1]?.["thread"]).toMatchObject({ ticket_id: goneT.id, number: null, title: null, mark: null });
    expect(await data<Row[]>(await list(w.outsider, BOTH))).toEqual([]);
    expect((await list(null, BOTH)).status).toBe(401);
  });

  it("K2031-API-043 入力：kinds が知らない字・draft・空・同じ字 2 つは 422（欄 kinds）。limit と cursor は kinds と一緒に使え、2・2・1 で重ならず抜けない", async () => {
    const w = await h.world("k2031-043");
    for (const bad of ["?kinds=", "?kinds=draft", "?kinds=clone,memo", "?kinds=clone,clone"]) {
      const r = await list(w.me, bad);
      expect(r.status, bad).toBe(422);
      expect(((await h.json(r))["details"] as { field: string }[])[0]?.field, bad).toBe("kinds");
    }
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      if (i % 2 === 0) {
        const t = await h.ticket(w);
        ids.push(await h.conversation(w, w.me, { kind: "ticket", ticket: t.id, updatedMinAgo: i + 1 }));
      } else ids.push(await h.conversation(w, w.me, { title: `会話 ${i}`, updatedMinAgo: i + 1 }));
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 3; i++) {
      const r = await list(w.me, `${BOTH}&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      expect(r.status).toBe(200);
      const j = await h.json(r);
      seen.push(...(j.data as Row[]).map((x) => String(x["id"])));
      cursor = (j.meta?.["cursor"] as string | null) ?? null;
    }
    expect(seen).toEqual(ids);
    expect(cursor).toBeNull();
  });

  it("K2031-API-044 承認待ちの知らせ：チケットに承認待ちの行が出来ると、そのチケットのスレッド（持ち主ごと）に who note の行「承認待ちへ ・ HH:MM」が 1 つずつ入る。スレッドが無いチケット・ふつうの会話には入らない。同じ承認待ちの行で 2 つは入らない", async () => {
    const w = await h.world("k2031-044");
    const t = await h.ticket(w);
    const mine = await h.conversation(w, w.me, { kind: "ticket", ticket: t.id });
    const theirs = await h.conversation(w, w.other, { kind: "ticket", ticket: t.id });
    const talk = await h.conversation(w, w.me, { title: "ふつうの会話" });
    const bare = await h.ticket(w);
    const before = await h.count("select count(*) as n from messages where tenant_id = $1", [w.tenantId]);
    const approvalId = await h.approval(w, t.id);
    await h.approval(w, bare.id);
    const notes = async (who: Person, conv: string) =>
      (await data<Row[]>(await msgs(who, conv))).filter((m) => m["who"] === "note").map((m) => String(m["text"]));
    for (const [who, conv] of [
      [w.me, mine],
      [w.other, theirs],
    ] as const) {
      const got = await notes(who, conv);
      expect(got.length).toBe(1);
      expect(got[0]).toMatch(/^承認待ちへ ・ \d{2}:\d{2}$/);
    }
    expect(await notes(w.me, talk)).toEqual([]);
    expect(await h.count("select count(*) as n from messages where tenant_id = $1", [w.tenantId])).toBe(before + 2);
    // 同じ承認待ちの行を直しても（決める・戻す）、知らせは増えない
    await h.f.admin.query("update approvals set updated_at = now() where id = $1", [approvalId]);
    expect((await notes(w.me, mine)).length).toBe(1);
  });

  it("K2031-API-045 失敗：DB の関数が落ちたら 503・E-PAGE-003（kinds 付きでも同じ）・ログに会話の字を出さない", async () => {
    const w = await h.world("k2031-045");
    const t = await h.ticket(w, { title: "秘密の題 K2031" });
    await h.conversation(w, w.me, { kind: "ticket", ticket: t.id });
    await h.f.admin.query(
      "alter function app.conversation_list_kinds(uuid, int, timestamptz, uuid, text[]) rename to conversation_list_kinds_off",
    );
    try {
      const logs = await h.captureLogs(async () => {
        const r = await list(w.me, BOTH);
        expect(r.status).toBe(503);
        expect((await h.json(r)).code).toBe("E-PAGE-003");
      });
      expect(logs).not.toContain("秘密の題 K2031");
    } finally {
      await h.f.admin.query(
        "alter function app.conversation_list_kinds_off(uuid, int, timestamptz, uuid, text[]) rename to conversation_list_kinds",
      );
    }
    expect((await list(w.me)).status).toBe(200);
  });
});
