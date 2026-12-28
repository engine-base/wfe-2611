// K-1967「続く」のつながりと、続く物の期限を一緒に動かす口の試験（本物の DB・updateTicket の期限の組・つながりの口）。土台は K-483 と同じ due.harness.ts。
//   行 ID（K1967-API-…）は 11_tickets/K-1967.md の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import {
  boss,
  doneTicket,
  due,
  f,
  fields,
  json,
  jst,
  lines,
  patch,
  row,
  setupDue,
  ticket,
  writer,
  type J,
  type Ticket,
} from "./due.harness.js";

setupDue();

let ready: Promise<void> | null = null;
const links = async (method: "GET" | "POST", t: Ticket, body?: unknown): Promise<Response> => {
  await (ready ??= (async () => {
    const m = (await import("../../../src/features/F4/ticket-links/hooks.js")) as {
      createTicketLinkHooks: (p: typeof f.pool) => Record<string, Hook>;
    };
    Object.assign(f.hooks, m.createTicketLinkHooks(f.pool));
  })());
  return f.req(method, `/tickets/${t.id}/links`, { headers: boss.auth, ...(body ? { body } : {}) });
};
/** later は first のあとに続く */
const follow = async (later: Ticket, first: Ticket): Promise<J> => {
  const r = await links("POST", later, { other_ticket_id: first.id, kind: "follows" });
  expect(r.status, await r.clone().text()).toBe(201);
  return json(r);
};
const move = (t: Ticket, day: string, more: J = {}) => patch(boss, t.id, { ...due(day, "先方の都合"), ...more });
const dueOf = async (t: Ticket) => (await row(t.id)).due_on;

describe("K-1967 続く物も一緒に動かす", () => {
  it("K1967-API-001 正常 × B が A に続く → つながりは B の側 after・A の側 before。輪（A が B に続く）は 409 E-LNK-003", async () => {
    const a = await ticket();
    const b = await ticket();
    const made = (await follow(b, a)).data as J;
    expect([made["kind"], made["side"]]).toEqual(["follows", "after"]);
    const seen = (await (await links("GET", a)).json()) as { data: { kind: string; side: string }[] };
    expect(seen.data.map((l) => [l.kind, l.side])).toEqual([["follows", "before"]]);
    const loop = await links("POST", a, { other_ticket_id: b.id, kind: "follows" });
    expect(loop.status).toBe(409);
    expect((await json(loop))["code"]).toBe("E-LNK-003");
  });

  it("K1967-API-002 正常 × A ← B ← C を A だけ 3 日後ろへ・一緒に動かす → B と C も 3 日後ろ（B の開始日も）・followers_moved 2・それぞれのやり取りに理由が残る", async () => {
    const a = await ticket({ due: jst(2) });
    const b = await ticket({ due: jst(4), start: jst(3) });
    const c = await ticket({ due: jst(6) });
    await follow(b, a);
    await follow(c, b);
    const r = await move(a, jst(5), { move_followers: true });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data!["followers_moved"]).toBe(2);
    expect([await dueOf(a), await dueOf(b), await dueOf(c)]).toEqual([jst(5), jst(7), jst(9)]);
    expect((await row(b.id)).start_on).toBe(jst(6));
    for (const t of [b, c]) expect((await lines(t.id)).at(-1)!.body).toContain("理由：先方の都合");
  });

  it("K1967-API-003 状態 × 印を付けない・偽 → 続く物は動かず followers_moved も無い。完了・期限なしの続く物は動かず、その先も動かない", async () => {
    const a = await ticket({ due: jst(2) });
    const b = await ticket({ due: jst(4) });
    await follow(b, a);
    for (const more of [{}, { move_followers: false }]) {
      const r = await move(a, jst("move_followers" in more ? 4 : 3), more);
      expect(r.status).toBe(200);
      expect(Object.keys((await json(r)).data!)).not.toContain("followers_moved");
      expect(await dueOf(b)).toBe(jst(4));
    }
    const done = await doneTicket({ due: jst(4) });
    const none = await ticket({ due: null });
    const far = await ticket({ due: jst(8) });
    await follow(done, a);
    await follow(none, a);
    await follow(far, none);
    const r = await move(a, jst(6), { move_followers: true });
    expect((await json(r)).data!["followers_moved"]).toBe(1);
    expect([await dueOf(b), await dueOf(done), await dueOf(none), await dueOf(far)]).toEqual([
      jst(6),
      jst(4),
      null,
      jst(8),
    ]);
  });

  it("K1967-API-004 状態 × 続く物が親の期限を過ぎる・今日より前になる → 409 E-DUE-009・元のチケットも含めて何も変わらない", async () => {
    const parent = await ticket({ due: jst(5) });
    const a = await ticket({ due: jst(3) });
    const b = await ticket({ due: jst(5), parent: parent.id });
    await follow(b, a);
    const over = await move(a, jst(4), { move_followers: true });
    expect(over.status).toBe(409);
    expect((await json(over))["code"]).toBe("E-DUE-009");
    expect([await dueOf(a), await dueOf(b)]).toEqual([jst(3), jst(5)]);
    expect(await lines(a.id)).toHaveLength(0);
    const late = await ticket({ due: jst(1) });
    await follow(late, a);
    const past = await move(a, jst(1), { move_followers: true });
    expect((await json(past))["code"]).toBe("E-DUE-009");
    expect([await dueOf(a), await dueOf(late)]).toEqual([jst(3), jst(1)]);
  });

  it("K1967-API-005 境目 × 続く物どうしが親子でも、後ろへも前へも一緒に動く", async () => {
    const a = await ticket({ due: jst(4) });
    const parent = await ticket({ due: jst(6) });
    const child = await ticket({ due: jst(6), parent: parent.id });
    await follow(parent, a);
    await follow(child, a);
    expect((await move(a, jst(7), { move_followers: true })).status).toBe(200);
    expect([await dueOf(parent), await dueOf(child)]).toEqual([jst(9), jst(9)]);
    expect((await move(a, jst(4), { move_followers: true })).status).toBe(200);
    expect([await dueOf(parent), await dueOf(child)]).toEqual([jst(6), jst(6)]);
  });

  it("K1967-API-006 入力 × 期限なしで印だけ・真偽でない → 422。同時 × 続く先と後を同時に動かしても行き詰まらない", async () => {
    const a = await ticket({ due: jst(3) });
    const b = await ticket({ due: jst(5) });
    await follow(b, a);
    const alone = await patch(boss, a.id, { move_followers: true });
    expect(alone.status).toBe(422);
    const word = await move(a, jst(4), { move_followers: "true" });
    expect(word.status).toBe(422);
    expect(fields(await json(word))).toContain("move_followers");
    const both = await Promise.all([
      move(a, jst(4), { move_followers: true }),
      patch(writer, b.id, { ...due(jst(9)), move_followers: true }),
    ]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await dueOf(a)).toBe(jst(4));
  });
});
