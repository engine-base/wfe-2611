// K-2047「Claude から使う」の下見と試験の見本（12 のまとまり）が、正本（packages/billing/src/mcp-plan.ts）と同じ字かを見る単体の試験。
//   web は @kaname/billing に依存しないので、正本のファイルの字を読んで照らす（K1515-UN-001 と同じ形）。行 ID は 11_tickets/K-2047.md の表と 1 対 1
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MCP_GROUPS_SAMPLE } from "../app/(dev)/dev/mock/f12-ops2/plan-mcp-groups";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("K-2047 まとまりの見本", () => {
  it("K2047-UT-001 見本の鍵の並び・名前・説明が MCP_GROUPS・MCP_GROUP_INFO と同じ・どのまとまりにも中の操作が在り、名前は重ならない", () => {
    const src = readFileSync(join(ROOT, "packages/billing/src/mcp-plan.ts"), "utf8");
    const info = src.slice(src.indexOf("export const MCP_GROUP_INFO"));
    const rows = [...info.matchAll(/^ {2}(\w+): \{\s*label: "([^"]+)",\s*description:\s*"([^"]+)"/gm)];
    expect(rows.map((m) => [m[1], m[2], m[3]])).toEqual(MCP_GROUPS_SAMPLE.map((g) => [g.key, g.label, g.description]));
    expect(rows).toHaveLength(12);
    const names = MCP_GROUPS_SAMPLE.flatMap((g) => {
      expect(g.tools?.length ?? 0, g.key).toBeGreaterThan(0);
      return (g.tools ?? []).map((t) => t.name);
    });
    expect(new Set(names).size).toBe(names.length);
  });
});
