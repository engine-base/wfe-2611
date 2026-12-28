// K-2055「条件のまとまり」を MCP の道具 list_tickets でも使えることの試験（道具と本物の DB）。行 ID（K2055-MCP-…）は 11_tickets/K-2055.md の表と 1 対 1。
import { describe, expect, it } from "vitest";
import { mkTicket, world } from "../features/F4/change-log.harness.js";
import { fx, ready, run, sc, setDue, setupKit, tool, type Json } from "./k1526.kit.js";

setupKit();

describe("K-2055 list_tickets の groups", () => {
  it("K2055-MCP-001 groups を付けると、どれか 1 つに当てはまる物だけが返る（口は 1 回）。形の外は断る", async () => {
    await ready();
    const w = await world(fx(), "K2055-MCP");
    const mine = await mkTicket(fx(), w, { title: "自分の物" });
    const due = await mkTicket(fx(), w, { title: "期限の物", assignee: w.sato.id });
    await mkTicket(fx(), w, { title: "ほかの物", assignee: w.sato.id });
    await setDue(due.id, "2030-01-15");
    const seen: string[] = [];
    const groups = `any,assignee_id:${w.boss.id},due_on:2030-01-01_2030-01-31`;
    const r = await run(tool("list_tickets"), w.boss, { view: "all", groups }, seen);
    expect(r.isError ?? false).toBe(false);
    expect(seen).toEqual(["listTickets"]);
    expect((sc(r)["data"] as Json[]).map((x) => x["id"]).sort()).toEqual([mine.id, due.id].sort());
    const bad = await run(tool("list_tickets"), w.boss, { view: "all", groups: "or,done:false" });
    expect(bad.isError).toBe(true);
  });
});
