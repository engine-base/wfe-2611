// K-1966「期限の時刻」の口の試験（本物の DB・updateTicket の期限の組）。土台は K-483 と同じ due.harness.ts。
//   行 ID（K1966-API-…）は 11_tickets/K-1966.md の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import {
  boss,
  detail,
  doneTicket,
  due,
  f,
  fields,
  json,
  jst,
  one,
  patch,
  setupDue,
  ticket,
  viewer,
  type J,
  type Ticket,
} from "./due.harness.js";

setupDue();

const now = (t: Ticket) =>
  one<{ due_on: string | null; due_time: string | null }>(
    "select due_on::text as due_on, due_time from tickets where id = $1",
    [t.id],
  );
type Change = { field: string; from: string | null; to: string | null; note?: string };
const changes = async (t: Ticket) =>
  (
    await f.admin.query<{ changes: Change[]; body: string }>(
      "select changes, body from ticket_messages where ticket_id = $1 and kind = 'change' order by created_at desc, id desc",
      [t.id],
    )
  ).rows;

describe("K-1966 期限の時刻", () => {
  it("K1966-API-001 正常 × 期限の日は同じで時刻だけ 18:00 → 200・詳細と一覧に due_time・やり取りの 1 行に時刻と理由", async () => {
    const t = await ticket({ due: jst(3) });
    const r = await patch(boss, t.id, { ...due(jst(3), "夕方までに"), due_time: "18:00" });
    expect(r.status, await r.clone().text()).toBe(200);
    const d = (await json(r)).data!;
    expect(d["changed"]).toBe(true);
    expect((d["ticket"] as J)["due_time"]).toBe("18:00");
    expect(((await json(await detail(boss, t.id))).data!["ticket"] as J)["due_time"]).toBe("18:00");
    const list = (await (await f.req("GET", "/tickets?view=all&limit=100", { headers: boss.auth })).json()) as {
      data: { id: string; due_time: string | null }[];
    };
    expect(list.data.find((x) => x.id === t.id)!.due_time).toBe("18:00");
    const [line] = await changes(t);
    expect(line!.changes.map((c) => [c.field, c.from, c.to, c.note])).toEqual([
      ["due_time", null, "18:00", "夕方までに"],
    ]);
    expect(line!.body).toContain("理由：夕方までに");
  });

  it("K1966-API-002 状態 × 時刻を送らずに日だけ変える → 時刻は残る。同じ日・同じ時刻 → changed false で行が増えない", async () => {
    const t = await ticket({ due: jst(3) });
    await patch(boss, t.id, { ...due(jst(3)), due_time: "09:30" });
    await patch(boss, t.id, due(jst(5)));
    expect(await now(t)).toEqual({ due_on: jst(5), due_time: "09:30" });
    const n = (await changes(t)).length;
    const same = await json(await patch(boss, t.id, { ...due(jst(5)), due_time: "09:30" }));
    expect(same.data!["changed"]).toBe(false);
    expect((await changes(t)).length).toBe(n);
  });

  it("K1966-API-003 状態 × 時刻を null → 時刻だけ消える。期限をなくす → 時刻も消える", async () => {
    const t = await ticket({ due: jst(3) });
    await patch(boss, t.id, { ...due(jst(3)), due_time: "18:00" });
    await patch(boss, t.id, { ...due(jst(3)), due_time: null });
    expect(await now(t)).toEqual({ due_on: jst(3), due_time: null });
    await patch(boss, t.id, { ...due(jst(3)), due_time: "18:00" });
    await patch(boss, t.id, due(null));
    expect(await now(t)).toEqual({ due_on: null, due_time: null });
  });

  it("K1966-API-004 入力・境目 × 24:00・9:30・18:60・18:00:00・空・数、期限なしで時刻だけ、理由なし → 422 で変わらない。00:00 と 23:59 は通る", async () => {
    const t = await ticket({ due: jst(3) });
    for (const v of ["24:00", "9:30", "18:60", "18:00:00", "", 18]) {
      const r = await patch(boss, t.id, { ...due(jst(3)), due_time: v });
      expect(r.status, String(v)).toBe(422);
      expect(fields((await r.json()) as J), String(v)).toContain("due_time");
    }
    expect((await patch(boss, t.id, { due_time: "18:00" })).status).toBe(422);
    expect((await patch(boss, t.id, { due_on: jst(3), due_time: "18:00" })).status).toBe(422);
    expect((await now(t)).due_time).toBeNull();
    for (const v of ["00:00", "23:59"]) {
      expect((await patch(boss, t.id, { ...due(jst(3)), due_time: v })).status, v).toBe(200);
    }
  });

  it("K1966-API-005 利用者の状態・状態 × 見るだけの人 403・完了 409。過ぎた期限でも時刻だけなら変えられる", async () => {
    const t = await ticket({ due: jst(-2) });
    expect((await patch(viewer, t.id, { ...due(jst(-2)), due_time: "18:00" })).status).toBe(403);
    expect((await patch(boss, t.id, { ...due(jst(-2)), due_time: "18:00" })).status).toBe(200);
    const done = await doneTicket({ due: jst(1) });
    expect((await patch(boss, done.id, { ...due(jst(1)), due_time: "18:00" })).status).toBe(409);
  });
});
