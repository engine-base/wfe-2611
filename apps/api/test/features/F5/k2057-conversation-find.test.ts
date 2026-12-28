// K-2057「会話の星と探す」の口の試験（本物の DB・本物の口の入口。土台 talk.harness.ts）。行 ID（K2057-API-0xx）は 11_tickets/K-2057.md の表と 1 対 1。
//   listConversations GET /conversations?q&starred&kinds&limit&cursor：1 行に starred（真偽）が付き、q が在る時は hit（話した中身の当たった所の 1 行か null）も付く。
//   絞る・探す・並べるは DB（app.conversation_find）。自分の会話だけ。q は 100 字まで・starred は true か false。
//   updateConversation PATCH /conversations/:id { starred_at }：星を付け外ししても会話の並び（updated_at）は動かない。
import { describe, expect, it } from "vitest";
import { setupTalk, type Person } from "./talk.harness.js";

const h = setupTalk(["talk-read", "agent"], ["getConversation", "listConversations", "updateConversation"]);

type Row = Record<string, unknown>;
const list = (who: Person | null, qs: Record<string, string> = {}) =>
  h.call(who, "GET", `/conversations?${new URLSearchParams(qs).toString()}`);
const rowsOf = async (who: Person, qs: Record<string, string> = {}): Promise<Row[]> => {
  const r = await list(who, qs);
  expect(r.status, await r.clone().text()).toBe(200);
  return (await h.json(r)).data as Row[];
};
const idsOf = async (who: Person, qs: Record<string, string>) => (await rowsOf(who, qs)).map((x) => x["id"]);
const star = (who: Person | null, id: string, on: boolean) =>
  h.call(who, "PATCH", `/conversations/${id}`, { body: { starred_at: on ? new Date().toISOString() : null } });
const BOTH = "clone,ticket";

describe("K-2057 会話の星", () => {
  it("K2057-API-001 星を付けると一覧と 1 つの会話の starred が true になり、starred=true の一覧に出る。外すと false に戻り、星だけの一覧から消える", async () => {
    const w = await h.world("k2057-001");
    const a = await h.conversation(w, w.me, { title: "請求書の相談", updatedMinAgo: 30 });
    const b = await h.conversation(w, w.me, { title: "提案書の言い回し", updatedMinAgo: 1 });
    expect((await rowsOf(w.me)).map((x) => [x["id"], x["starred"]])).toEqual([
      [b, false],
      [a, false],
    ]);
    expect((await star(w.me, a, true)).status).toBe(200);
    expect((await rowsOf(w.me)).map((x) => [x["id"], x["starred"]])).toEqual([
      [b, false],
      [a, true],
    ]);
    expect(await idsOf(w.me, { starred: "true" })).toEqual([a]);
    const one = (await h.json(await h.call(w.me, "GET", `/conversations/${a}`))).data as { conversation: Row };
    expect(one.conversation["starred"]).toBe(true);
    expect((await star(w.me, a, false)).status).toBe(200);
    expect(await rowsOf(w.me, { starred: "true" })).toEqual([]);
    expect(await idsOf(w.me, { starred: "false" })).toEqual([b, a]);
  });

  it("K2057-API-002 星を付け外ししても updated_at は変わらず、並びも動かない。題を直した時は前と同じに進む", async () => {
    const w = await h.world("k2057-002");
    const old = await h.conversation(w, w.me, { title: "古い会話", updatedMinAgo: 60 });
    const fresh = await h.conversation(w, w.me, { title: "新しい方", updatedMinAgo: 1 });
    const at = async () => (await rowsOf(w.me)).find((x) => x["id"] === old)?.["updated_at"];
    const before = await at();
    await star(w.me, old, true);
    expect(await at()).toBe(before);
    await star(w.me, old, false);
    expect(await at()).toBe(before);
    expect(await idsOf(w.me, {})).toEqual([fresh, old]);
    const r = await h.call(w.me, "PATCH", `/conversations/${old}`, { body: { title: "直した題" } });
    expect(r.status).toBe(200);
    expect(await at()).not.toBe(before);
    expect(await idsOf(w.me, {})).toEqual([old, fresh]);
  });

  it("K2057-API-003 同時に星を付ける：同じ会話へ 5 本同時に送ってもどれも 200 で、星は 1 つ。続けて外すと星は無い", async () => {
    const w = await h.world("k2057-003");
    const c = await h.conversation(w, w.me, { title: "同時" });
    const got = await Promise.all(Array.from({ length: 5 }, () => star(w.me, c, true)));
    expect(got.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await idsOf(w.me, { starred: "true" })).toEqual([c]);
    expect((await star(w.me, c, false)).status).toBe(200);
    expect(await rowsOf(w.me, { starred: "true" })).toEqual([]);
  });

  it("K2057-API-004 守り：同じグループの別の人・別の会社の会話には星を付けられない（404）。その人の会話の星は変わらず、自分の星だけの一覧にも出ない。ログインなしは 401", async () => {
    const w = await h.world("k2057-004");
    const theirs = await h.conversation(w, w.other, { title: "別の人の会話" });
    const foreign = await h.world("k2057-004-別の会社");
    const far = await h.conversation(foreign, foreign.me, { title: "別の会社の会話" });
    for (const id of [theirs, far]) expect((await star(w.me, id, true)).status, id).toBe(404);
    expect(
      await h.count("select count(*) as n from conversations where id = any($1) and starred_at is not null", [
        [theirs, far],
      ]),
    ).toBe(0);
    expect((await star(w.other, theirs, true)).status).toBe(200);
    expect(await rowsOf(w.me, { starred: "true" })).toEqual([]);
    expect((await star(null, theirs, true)).status).toBe(401);
    expect((await list(null, { starred: "true" })).status).toBe(401);
  });
});

describe("K-2057 会話を探す", () => {
  it("K2057-API-005 題と、人と AI の話した中身に当たる。中身に当たれば hit に当たった所のまわりの 1 行、題だけに当たれば hit は null。当たらない会話は出ない。q が無い時は hit の鍵も無い", async () => {
    const w = await h.world("k2057-005");
    const title = await h.conversation(w, w.me, { title: "見積の相談", updatedMinAgo: 1 });
    const mine = await h.conversation(w, w.me, { title: "段取り", updatedMinAgo: 2 });
    await h.message(mine, { who: "me", text: "セイコー様の見積を先に出したい" });
    const ai = await h.conversation(w, w.me, { title: "返信の文面", updatedMinAgo: 3 });
    await h.message(ai, { who: "ai", text: `${"あ".repeat(40)}見積の根拠を足しました` });
    const none = await h.conversation(w, w.me, { title: "旅費の精算", updatedMinAgo: 4 });
    await h.message(none, { who: "me", text: "新幹線の領収書" });
    const rows = await rowsOf(w.me, { q: "見積" });
    expect(rows.map((x) => x["id"])).toEqual([title, mine, ai]);
    expect(rows[0]?.["hit"]).toBeNull();
    expect(rows[1]?.["hit"]).toBe("セイコー様の見積を先に出したい");
    // 前は 12 字だけ付く（長い返事でも当たった所が見える）
    expect(rows[2]?.["hit"]).toBe(`${"あ".repeat(12)}見積の根拠を足しました`);
    for (const x of await rowsOf(w.me)) expect(x).not.toHaveProperty("hit");
  });

  it("K2057-API-006 表記の揺れ：全角と半角・大文字と小文字をそろえて当てる。% と _ と \\ は字として探す（全部に当たらない）", async () => {
    const w = await h.world("k2057-006");
    const abc = await h.conversation(w, w.me, { title: "ＡＢＣ商事への返信", updatedMinAgo: 1 });
    const rate = await h.conversation(w, w.me, { title: "粗利 30% の見直し", updatedMinAgo: 2 });
    const file = await h.conversation(w, w.me, { title: "file_name の決まり", updatedMinAgo: 3 });
    expect(await idsOf(w.me, { q: "abc" })).toEqual([abc]);
    expect(await idsOf(w.me, { q: "ＡＢＣ" })).toEqual([abc]);
    expect(await idsOf(w.me, { q: "%" })).toEqual([rate]);
    expect(await idsOf(w.me, { q: "_" })).toEqual([file]);
    expect(await idsOf(w.me, { q: "\\" })).toEqual([]);
  });

  it("K2057-API-007 探さない物：別の人・別の会社の会話、消した会話、作る画面の会話、知らせ・記憶・止まった印の行、消した行。1 つも当たらなければ空の並び", async () => {
    const w = await h.world("k2057-007");
    const word = "合言葉";
    await h.conversation(w, w.other, { title: word });
    const foreign = await h.world("k2057-007-別の会社");
    await h.conversation(foreign, foreign.me, { title: word });
    await h.conversation(w, w.me, { title: word, deleted: true });
    await h.conversation(w, w.me, { title: word, kind: "draft" });
    const c = await h.conversation(w, w.me, { title: "ほかの話" });
    await h.message(c, { who: "note", text: `${word}の知らせ` });
    await h.message(c, { who: "memo", text: `${word}の記憶` });
    await h.message(c, { who: "stopped", text: `${word}で止まった` });
    await h.message(c, { who: "ai", text: `${word}の消した返事`, deleted: true });
    expect(await rowsOf(w.me, { q: word, kinds: BOTH })).toEqual([]);
    expect((await rowsOf(w.other, { q: word })).length).toBe(1);
  });

  it("K2057-API-008 スレッド：kinds=clone,ticket ではチケットの番号と題でも当たる（1 行の鍵は talk_kind と thread が付いたまま）。消したチケットの題では当たらない。kinds が無ければスレッドは出ない", async () => {
    const w = await h.world("k2057-008");
    const t = await h.ticket(w, { title: "あおば商店 請求書の作成" });
    const thread = await h.conversation(w, w.me, { kind: "ticket", ticket: t.id, title: "スレッドの題" });
    const gone = await h.ticket(w, { title: "あおば商店 消した分", deleted: true });
    await h.conversation(w, w.me, { kind: "ticket", ticket: gone.id, title: "別の題" });
    const rows = await rowsOf(w.me, { q: "あおば商店", kinds: BOTH });
    expect(rows.map((x) => x["id"])).toEqual([thread]);
    expect(rows[0]).toMatchObject({ talk_kind: "ticket", thread: { ticket_id: t.id, number: t.number }, hit: null });
    expect(await idsOf(w.me, { q: t.number, kinds: BOTH })).toEqual([thread]);
    expect(await rowsOf(w.me, { q: "あおば商店" })).toEqual([]);
  });

  it("K2057-API-009 星と言葉を合わせると両方に当たる会話だけ。空・空白だけの q は指定なしと同じ（全部・hit の鍵なし）", async () => {
    const w = await h.world("k2057-009");
    const both = await h.conversation(w, w.me, { title: "見積 A", updatedMinAgo: 1 });
    const word = await h.conversation(w, w.me, { title: "見積 B", updatedMinAgo: 2 });
    const only = await h.conversation(w, w.me, { title: "段取り", updatedMinAgo: 3 });
    await star(w.me, both, true);
    await star(w.me, only, true);
    expect(await idsOf(w.me, { q: "見積", starred: "true" })).toEqual([both]);
    for (const q of ["", "  ", "　"]) {
      const rows = await rowsOf(w.me, { q });
      expect(rows.map((x) => x["id"])).toEqual([both, word, only]);
      expect(rows[0]).not.toHaveProperty("hit");
    }
  });

  it("K2057-API-010 続き：当たる会話 5 つを limit 2 で読むと 2・2・1（重ならず抜けない・間の当たらない会話で数が減らない）。最後の cursor は null", async () => {
    const w = await h.world("k2057-010");
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push(await h.conversation(w, w.me, { title: `見積 ${i}`, updatedMinAgo: i * 2 + 1 }));
      await h.conversation(w, w.me, { title: `ほか ${i}`, updatedMinAgo: i * 2 + 2 });
    }
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 3; i++) {
      const r = await list(w.me, { q: "見積", limit: "2", ...(cursor ? { cursor } : {}) });
      expect(r.status).toBe(200);
      const j = await h.json(r);
      const rows = j.data as Row[];
      sizes.push(rows.length);
      seen.push(...rows.map((x) => String(x["id"])));
      cursor = (j.meta?.["cursor"] as string | null) ?? null;
    }
    expect(sizes).toEqual([2, 2, 1]);
    expect(seen).toEqual(ids);
    expect(cursor).toBeNull();
  });

  it("K2057-API-011 誤った入力：q が 101 字・starred が yes や 1 は 422 で欄の名前が付く。100 字ちょうどの q は 200", async () => {
    const w = await h.world("k2057-011");
    for (const [qs, field] of [
      [{ q: "あ".repeat(101) }, "q"],
      [{ starred: "yes" }, "starred"],
      [{ starred: "1" }, "starred"],
    ] as [Record<string, string>, string][]) {
      const r = await list(w.me, qs);
      expect(r.status, field).toBe(422);
      const details = ((await h.json(r))["details"] ?? []) as { field?: string }[];
      expect(details.map((d) => d.field)).toContain(field);
    }
    expect((await list(w.me, { q: "あ".repeat(100) })).status).toBe(200);
  });

  it("K2057-API-012 失敗：探す関数が落ちたら 503・E-PAGE-003。ログに探した言葉も会話の題も出さない。絞らない一覧は変わらず 200 に戻る", async () => {
    const w = await h.world("k2057-012");
    await h.conversation(w, w.me, { title: "秘密の題 K2057" });
    const sig = "(uuid, int, timestamptz, uuid, text[], boolean, text)";
    await h.f.admin.query(`alter function app.conversation_find${sig} rename to conversation_find_off`);
    try {
      const logs = await h.captureLogs(async () => {
        const r = await list(w.me, { q: "秘密の題" });
        expect(r.status).toBe(503);
        expect((await h.json(r)).code).toBe("E-PAGE-003");
      });
      expect(logs).not.toContain("秘密の題");
    } finally {
      await h.f.admin.query(`alter function app.conversation_find_off${sig} rename to conversation_find`);
    }
    expect((await list(w.me)).status).toBe(200);
  });
});
