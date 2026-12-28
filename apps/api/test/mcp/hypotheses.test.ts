// K-2054「MCP の道具 13：仮説と施策・自分の目標・ふりかえり」の試験（本物の DB・MCP の口を JSON-RPC で叩く）。行 ID は 11_tickets/K-2054.md の表と 1 対 1。
//   道具は今の口を 1 つ中で呼ぶだけ（K-1516 の形）。答えは、同じ人が画面の口で読んだ答えと同じかで見る
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import type { Person } from "../features/fixture.js";
import { W, f, json } from "../features/V2/ledger-records.harness.js";
import {
  OPS,
  getReview,
  hypRow,
  hypTickets,
  listHyps,
  myProgress,
  seedGoal,
  setupHypotheses,
} from "../features/V2/hypotheses.harness.js";
import { mcpWorld, resultOf, SRC, type Any, type World as McpWorld } from "./mcp.harness.js";

setupHypotheses();

const HOOKS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "hooks");
/** 道具 → まとまり・読むだけか・呼ぶ口・要る欄 */
const SHAPE: Readonly<Record<string, readonly [string, boolean, string, readonly string[]]>> = {
  list_hypotheses: ["view", true, "listHypotheses", []],
  create_hypothesis: ["create", false, "createHypothesis", ["goal_id", "title"]],
  update_hypothesis: ["update", false, "updateHypothesis", ["hypothesis_id", "version"]],
  set_hypothesis_status: ["update", false, "setHypothesisStatus", ["action", "hypothesis_id", "version"]],
  record_hypothesis_result: ["update", false, "recordHypothesisResult", ["hypothesis_id", "verdict", "version"]],
  create_hypothesis_measure: ["create", false, "createHypothesisMeasure", ["hypothesis_id", "title"]],
  update_hypothesis_measure: ["update", false, "updateHypothesisMeasure", ["measure_id", "version"]],
  create_measure_ticket: ["create", false, "createMeasureTicket", ["measure_id", "title"]],
  request_hypothesis_ideas: ["create", false, "requestHypothesisIdeas", []],
  get_my_progress: ["view", true, "getMyProgress", []],
  get_review: ["view", true, "getReview", []],
  request_review_reading: ["create", false, "requestReviewReading", ["key"]],
  set_review_shares: ["update", false, "setReviewShares", ["items", "version"]],
};

const toolsOf = async (): Promise<Any[]> =>
  ((await import(join(SRC, "tools", "hypotheses.ts"))) as { tools: Any[] }).tools;
async function hooksOf(): Promise<Record<string, Hook>> {
  const mods = await Promise.all(
    ["hypotheses", "goal-reviews"].map(async (n) => (await import(join(HOOKS, `${n}.ts`))) as { register: HookModule }),
  );
  return Object.assign({}, ...mods.map((m) => m.register.make({ appPool: f.pool } as unknown as HookDeps)));
}
let world: McpWorld | null = null;
const mcp = async (): Promise<McpWorld> => {
  if (world) return world;
  const tools = await toolsOf();
  const limits = Object.fromEntries(OPS.map((op) => [op, 100_000]));
  const people = [W.admin, W.manager, W.mate, W.viewer];
  world = await mcpWorld(f, W.tenantId, people, { tools: () => [...tools], hooks: await hooksOf(), limits } as Any);
  return world;
};
const call = async (who: Person, name: string, args: Record<string, unknown> = {}) => {
  const r = resultOf(await (await mcp()).call(name, args, who));
  return {
    isError: r["isError"] === true,
    text: ((r["content"] as { text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join(""),
    structured: r["structuredContent"] as Any,
  };
};

describe("K-2054 MCP の道具", () => {
  it("K2054-MCP-001 道具の型：13 ちょうど・まとまり・読むだけの印・呼ぶ口・要る欄・id の説明に uuid・日本語の題", async () => {
    const tools = await toolsOf();
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(SHAPE).sort());
    for (const t of tools) {
      const [group, readOnly, op, required] = SHAPE[t.name as string]!;
      expect([t.group, t.readOnly, t.operationIds], t.name).toEqual([group, readOnly, [op]]);
      expect([...(t.inputSchema.required ?? [])].sort(), t.name).toEqual([...required]);
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      expect(t.title, t.name).toMatch(/[ぁ-んァ-ン一-龥]/);
      const props = t.inputSchema.properties as Record<string, { description?: string }>;
      for (const [k, p] of Object.entries(props))
        if (k.endsWith("_id")) expect(p.description ?? "", `${t.name}.${k}`).toMatch(/uuid/i);
    }
  });

  it("K2054-MCP-002 読む道具：3 つとも、同じ人が画面の口で読んだ答えと同じ。見られない人には断りだけが返る", async () => {
    await seedGoal("道具で読む目標");
    for (const [name, web] of [
      ["list_hypotheses", listHyps],
      ["get_my_progress", myProgress],
      ["get_review", getReview],
    ] as const) {
      const r = await call(W.manager, name);
      expect(r.isError, `${name}：${r.text}`).toBe(false);
      expect(r.structured, name).toEqual(await json(await web(W.manager)));
    }
    for (const name of ["list_hypotheses", "get_review"]) {
      const no = await call(W.mate, name);
      expect(no.isError, name).toBe(true);
      expect(no.text).not.toContain("道具で読む目標");
    }
  });

  it("K2054-MCP-003 書く道具：足す → 採る → 判定を残す が口と同じ結果になる。古い版と、できない役は断られて何も変わらない", async () => {
    const goal = await seedGoal("道具で書く目標");
    const made = await call(W.manager, "create_hypothesis", {
      goal_id: goal,
      title: "道具の仮説",
      baseline: 0,
      target: 10,
    });
    expect(made.isError, made.text).toBe(false);
    const id = String(made.structured.data.id);
    const measured = await call(W.manager, "create_hypothesis_measure", {
      hypothesis_id: id,
      title: "施策",
      steps: ["手順"],
    });
    expect(measured.isError, measured.text).toBe(false);
    const adopted = await call(W.manager, "set_hypothesis_status", { hypothesis_id: id, version: 1, action: "adopt" });
    expect(adopted.isError, adopted.text).toBe(false);
    expect((await hypTickets(id)).map((t) => t.title)).toEqual(["手順"]);
    const old = await call(W.manager, "record_hypothesis_result", { hypothesis_id: id, version: 1, verdict: "worked" });
    expect(old.isError).toBe(true);
    expect(old.text).toContain("ほかの人が先に変えました");
    expect(
      (await call(W.mate, "set_hypothesis_status", { hypothesis_id: id, version: 2, action: "drop" })).isError,
    ).toBe(true);
    expect(await hypRow(id)).toMatchObject({ status: "running", version: 2 });
    const kept = await call(W.manager, "record_hypothesis_result", {
      hypothesis_id: id,
      version: 2,
      verdict: "worked",
      value: 5,
    });
    expect(kept.isError, kept.text).toBe(false);
    expect(kept.structured.data.results[0].effect).toBe(50);
  });
});
