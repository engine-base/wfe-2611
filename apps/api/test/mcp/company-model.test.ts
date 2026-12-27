// K-2020 MCP の道具 get_company_model の試験（本物の DB・本物の口の入口・本物の /mcp。土台は K-1538 の org.kit.ts＝K-1516 の mcpWorld）。
//   行 ID（K2020-API-014〜016）は 11_tickets/K-2020.md の表と 1 対 1。
//   道具は口 getCompanyModel を 1 回呼ぶだけ（判定を道具の側に持たない）：口が 2xx → isError false・structuredContent＝口の体／
//   2xx でない → isError true・structuredContent { status, code }。
//   土台の会社（h.world()）の人：高本（管理者）・鈴木（営業のメンバー）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupOrgTools } from "./org.kit.js";

const h = setupOrgTools({ toolFiles: ["company-model"], hooks: ["company-model"] });
type Obj = Record<string, unknown>;

async function up() {
  await h.ready();
  h.limits["getCompanyModel"] = 10_000;
  return h.world();
}
const nameOf = async (tenantId: string) =>
  (await h.one<{ name: string }>("select name from tenants where id = $1", [tenantId])).name;

describe("K-2020 MCP の道具：会社モデルを見る（get_company_model）", () => {
  it("K2020-API-014 管理者が呼ぶ：口を直に呼んだ答えの体と同じ中身を返し、記録 mcp.tool_call が 1 行", async () => {
    const w = await up();
    await h.f.admin.query(
      "insert into ledger_definitions (tenant_id, scope_id, version, name) values ($1, $2, 1, '案件')",
      [w.tenantId, w.eg],
    );
    const direct = await h.api(w.admin, "GET", "/company-model");
    expect(direct.status).toBe(200);
    const r = await h.tool(w.admin, "get_company_model");
    expect(r.isError).toBe(false);
    expect(r.data).toEqual(direct.body);
    const data = r.data["data"] as Obj;
    expect((data["workspace"] as Obj)["name"]).toBe(await nameOf(w.tenantId));
    expect(((data["parts"] as Obj)["ledger"] as Obj)["count"]).toBe(1);
    expect((await h.mcpAudits(w.tenantId, "get_company_model")).length).toBe(1);
  });

  it("K2020-API-015 メンバーが呼ぶ：isError で { status: 403, code: FORBIDDEN }・会社の名前を返さない", async () => {
    const w = await up();
    const r = await h.tool(w.member, "get_company_model");
    expect(r.isError).toBe(true);
    expect(r.data["status"]).toBe(403);
    expect(r.data["code"]).toBe("FORBIDDEN");
    const name = await nameOf(w.tenantId);
    expect(r.text).not.toContain(name);
    expect(JSON.stringify(r.data)).not.toContain(name);
  });

  it("K2020-API-016 道具の一覧：get_company_model が 1 つ・入力の欄は無い・説明に「管理者だけ」", async () => {
    const w = await up();
    const list = (await h.tools(w.admin)).filter((t) => t["name"] === "get_company_model");
    expect(list.length).toBe(1);
    const tool = list[0]!;
    const schema = tool["inputSchema"] as Obj;
    expect(schema["type"]).toBe("object");
    expect(schema["properties"]).toEqual({});
    expect(schema["additionalProperties"]).toBe(false);
    expect(String(tool["description"])).toContain("管理者だけ");
  });
});
