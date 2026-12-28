// K-2020 MCP の道具 get_company_model・save_company_model_template の試験（本物の DB・本物の口の入口・本物の /mcp。土台は K-1538 の org.kit.ts＝K-1516 の mcpWorld）。
//   行 ID（K2020-API-014〜016・027・028）は 11_tickets/K-2020.md の表と 1 対 1。
//   道具は口を 1 回呼ぶだけ（判定を道具の側に持たない）：口が 2xx → isError false・structuredContent＝口の体／
//   2xx でない → isError true・structuredContent { status, code }。
//   土台の会社（h.world()）の人：高本（管理者）・鈴木（営業のメンバー）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { setupOrgTools } from "./org.kit.js";

const h = setupOrgTools({ toolFiles: ["company_model"], hooks: ["company-model"] });
type Obj = Record<string, unknown>;
const NAMES = ["get_company_model", "save_company_model_template"];

async function up() {
  await h.ready();
  h.limits["getCompanyModel"] = 10_000;
  h.limits["saveCompanyModelTemplate"] = 10_000;
  return h.world();
}
const nameOf = async (tenantId: string) =>
  (await h.one<{ name: string }>("select name from tenants where id = $1", [tenantId])).name;
const templateCount = async (tenantId: string) =>
  Number(
    (await h.one<{ n: string }>("select count(*) as n from app.company_model_templates where tenant_id = $1", [tenantId]))
      .n,
  );

describe("K-2020 MCP の道具：会社モデルを見る・いまの定義をテンプレとして保存する", () => {
  it("K2020-API-014 管理者が読む道具を呼ぶ：口を直に呼んだ答えの体と同じ中身を返す。読む道具なので記録 mcp.tool_call は書かない", async () => {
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
    expect((await h.mcpAudits(w.tenantId, "get_company_model")).length).toBe(0); // 記録は書く道具だけ（K1516-API-014）
  });

  it("K2020-API-015 メンバーが読む道具を呼ぶ：isError で { status: 403, code: FORBIDDEN }・会社の名前を返さない", async () => {
    const w = await up();
    const r = await h.tool(w.member, "get_company_model");
    expect(r.isError).toBe(true);
    expect(r.data["status"]).toBe(403);
    expect(r.data["code"]).toBe("FORBIDDEN");
    const name = await nameOf(w.tenantId);
    expect(r.text).not.toContain(name);
    expect(JSON.stringify(r.data)).not.toContain(name);
  });

  it("K2020-API-016 道具の一覧：2 つの道具が 1 つずつ・入力の欄は無い・説明に「管理者だけ」・読む道具だけ読むだけの印", async () => {
    const w = await up();
    const all = await h.tools(w.admin);
    for (const name of NAMES) {
      const list = all.filter((t) => t["name"] === name);
      expect(list.length, name).toBe(1);
      const tool = list[0]!;
      const schema = tool["inputSchema"] as Obj;
      expect(schema["type"]).toBe("object");
      expect(schema["properties"]).toEqual({});
      expect(schema["additionalProperties"]).toBe(false);
      expect(String(tool["description"])).toContain("管理者だけ");
      expect((tool["annotations"] as Obj)["readOnlyHint"]).toBe(name === "get_company_model");
      expect((tool["annotations"] as Obj)["destructiveHint"]).toBe(false);
    }
  });

  it("K2020-API-027 管理者が保存する道具を 2 回呼ぶ：同じ行を返し、表の行は 1 行・記録 mcp.tool_call が 2 行", async () => {
    const w = await up();
    const first = await h.tool(w.admin, "save_company_model_template");
    const second = await h.tool(w.admin, "save_company_model_template");
    expect(first.isError).toBe(false);
    expect(second.isError).toBe(false);
    const a = first.data["data"] as Obj;
    const b = second.data["data"] as Obj;
    expect(Object.keys(a).sort()).toEqual(["id", "is_base", "name", "saved_at", "source", "version_no"]);
    expect(b["id"]).toBe(a["id"]);
    expect(await templateCount(w.tenantId)).toBe(1);
    expect((await h.mcpAudits(w.tenantId, "save_company_model_template")).length).toBe(2);
    const read = await h.api(w.admin, "GET", "/company-model");
    const templates = ((read.body as Obj)["data"] as Obj)["templates"] as Obj[];
    expect(templates.map((t) => t["id"])).toEqual([a["id"]]);
  });

  it("K2020-API-028 メンバーが保存する道具を呼ぶ：isError で { status: 403, code: FORBIDDEN }・行は増えない", async () => {
    const w = await up();
    const r = await h.tool(w.member, "save_company_model_template");
    expect(r.isError).toBe(true);
    expect(r.data["status"]).toBe(403);
    expect(r.data["code"]).toBe("FORBIDDEN");
    expect(await templateCount(w.tenantId)).toBe(0);
  });
});
