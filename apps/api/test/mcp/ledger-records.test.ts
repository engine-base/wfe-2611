// K-2019「MCP の道具（15）：台帳の 1 件」の試験（本物の DB・本物の行の守り・MCP の口 /mcp を JSON-RPC で叩く）。
//   行 ID（K2019-MCP-…）は 11_tickets/K-2019.md の行の表と 1 対 1。道具の本体は apps/api/src/mcp/tools/ledger_records.ts（export const tools）。
//     ※ 設計図の道 apps/api/src/mcp/tools/records.ts は、もう「記録」の道具 6 つ（K-1529）のファイルなので、別の名前にした（連絡の紙 K-2019-renraku.md）。
//   道具は今の口を 1 つ中で呼ぶだけ（K-1516 の形）なので、答えの中身は同じ人が画面の口（/api/v1/records…）で読んだ答えと同じかで見る。
//   土台は K-1516 の mcp.harness.ts の mcpWorld と、K-2019 の ledger-records.harness.ts（会社・人・台帳）。
//   src のモジュール（道具・hooks）は it の中で動的 import で読む（準備で読んで準備ごと落とさない・answer=8f745003d023）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Hook } from "../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../src/hooks/registry.js";
import type { Person } from "../features/fixture.js";
import {
  AI_DRAFT,
  LIST,
  getDraft,
  guestGroup,
  pc,
  submitResult,
  take,
  taskOf,
  ticketCount,
  unplug,
} from "../features/V2/ledger-records-ai.harness.js";
import {
  IMPORT_MAX,
  OPS,
  REC_ADVICE_GONE,
  REC_NO_PC,
  REC_VERSION,
  TEXT,
  W,
  audits,
  dbRow,
  f,
  freshLedger,
  getRecord,
  json,
  listOf,
  num,
  rowOf,
  rowsOf,
  seedRecord,
  setupLedgerRecords,
} from "../features/V2/ledger-records.harness.js";
import { mcpWorld, resultOf, SRC, type Any, type World as McpWorld } from "./mcp.harness.js";

setupLedgerRecords();

const HOOK_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "hooks", "ledger-records.ts");
const NAMES = [
  "list_ledger_records",
  "get_ledger_record",
  "create_ledger_record",
  "update_ledger_record",
  "move_ledger_record_stage",
  "delete_ledger_record",
  "import_ledger_records",
  "request_ledger_import_draft",
  "get_ledger_import_draft",
  "request_ledger_advice",
  "resolve_ledger_advice",
  "link_ledger_record_ticket",
  "unlink_ledger_record_ticket",
  "set_ledger_record_shares",
  "set_ledger_stage_dispatch",
] as const;
/** 道具 → まとまり（プランの可否の鍵）・読むだけか・戻せないか・呼ぶ口 */
const SHAPE: Record<(typeof NAMES)[number], [group: string, readOnly: boolean, destructive: boolean, op: string]> = {
  list_ledger_records: ["view", true, false, "listLedgerRecords"],
  get_ledger_record: ["view", true, false, "getLedgerRecord"],
  create_ledger_record: ["create", false, false, "createLedgerRecord"],
  update_ledger_record: ["update", false, false, "updateLedgerRecord"],
  move_ledger_record_stage: ["update", false, false, "moveLedgerRecordStage"],
  delete_ledger_record: ["update", false, true, "deleteLedgerRecord"],
  import_ledger_records: ["create", false, false, "importLedgerRecords"],
  request_ledger_import_draft: ["create", false, false, "requestLedgerImportDraft"],
  get_ledger_import_draft: ["view", true, false, "getLedgerImportDraft"],
  request_ledger_advice: ["create", false, false, "requestLedgerAdvice"],
  resolve_ledger_advice: ["update", false, false, "resolveLedgerAdvice"],
  link_ledger_record_ticket: ["update", false, false, "linkLedgerRecordTicket"],
  unlink_ledger_record_ticket: ["update", false, true, "unlinkLedgerRecordTicket"],
  set_ledger_record_shares: ["update", false, false, "setLedgerRecordShares"],
  set_ledger_stage_dispatch: ["update", false, false, "setLedgerStageDispatch"],
};
const PLAN_OFF = "いまのプランでは使えません";
/** K-1516 の toResult が 404 を写す決まった文（名前・番号を出さない） */
const NOT_FOUND = "見つかりません（消されたか、見る権限がありません）";

const ledgerTools = async (): Promise<Any[]> =>
  ((await import(join(SRC, "tools", "ledger_records.ts"))) as { tools: Any[] }).tools;
async function hooksOf(): Promise<Record<string, Hook>> {
  const m = (await import(HOOK_FILE)) as { register: HookModule };
  return m.register.make({ appPool: f.pool } as unknown as HookDeps);
}
let world: McpWorld | null = null;
const mcp = async (): Promise<McpWorld> => {
  if (world) return world;
  const tools = await ledgerTools();
  const people = [W.admin, W.manager, W.editor, W.mate, W.mate2, W.other, W.viewer, W.guest, W.outsider];
  const limits = Object.fromEntries(OPS.map((op) => [op, 100_000]));
  world = await mcpWorld(f, W.tenantId, people, { tools: () => [...tools], hooks: await hooksOf(), limits } as Any);
  return world;
};
interface Out {
  isError: boolean;
  text: string;
  structured: Record<string, unknown> | undefined;
}
const call = async (who: Person, name: string, args: Record<string, unknown> = {}): Promise<Out> => {
  const r = resultOf(await (await mcp()).call(name, args, who));
  return {
    isError: r["isError"] === true,
    text: ((r["content"] as { text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join(""),
    structured: r["structuredContent"] as Record<string, unknown> | undefined,
  };
};
const dataOf = (o: Out) => (o.structured?.["data"] ?? null) as Any;
const toolCalls = async (name: string) => (await (await mcp()).audits()).filter((r) => r["target_id"] === name);

describe("K-2019 MCP の道具：台帳の 1 件（apps/api/src/mcp/tools/ledger_records.ts）", () => {
  it("K2019-MCP-001 道具の型：15 ちょうど・まとまり（view／create／update）・カードは出さない（null）・消す道具と外す道具だけ戻せないの印・PC が呼ぶ口の道具は無い・識別子の欄の説明に uuid・tools/list に日本語の題つきで並ぶ", async () => {
    const tools = await ledgerTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...NAMES].sort());
    for (const t of tools) {
      const [group, readOnly, destructive, op] = SHAPE[t.name as (typeof NAMES)[number]];
      expect(t.group, t.name).toBe(group);
      expect(t.readOnly, t.name).toBe(readOnly);
      expect(t.destructive, t.name).toBe(destructive);
      expect(t.operationIds, t.name).toEqual([op]);
      expect(t.card ?? null, t.name).toBeNull();
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
      const props = t.inputSchema.properties as Record<string, { description?: string }>;
      expect(t.operationIds, t.name).not.toContain("submitLedgerAiResult");
      for (const k of ["ledger_id", "record_id", "stage_id", "owner_id", "draft_id", "advice_id", "ticket_id"].filter((x) => x in props))
        expect(props[k]!.description ?? "", `${t.name}.${k}`).toMatch(/uuid/i);
    }
    const required = Object.fromEntries(tools.map((t) => [t.name, [...(t.inputSchema.required ?? [])].sort()]));
    expect(required).toEqual({
      list_ledger_records: ["ledger_id"],
      get_ledger_record: ["record_id"],
      create_ledger_record: ["ledger_id", "title"],
      update_ledger_record: ["record_id", "version"],
      move_ledger_record_stage: ["record_id", "stage_id", "version"],
      delete_ledger_record: ["record_id"],
      import_ledger_records: ["ledger_id", "rows"],
      request_ledger_import_draft: ["columns", "file_name", "ledger_id", "rows"],
      get_ledger_import_draft: ["draft_id"],
      request_ledger_advice: ["ledger_id"],
      resolve_ledger_advice: ["action", "advice_id"],
      link_ledger_record_ticket: ["kind", "record_id", "ticket_id"],
      unlink_ledger_record_ticket: ["record_id", "ticket_id"],
      set_ledger_record_shares: ["record_id", "shares"],
      set_ledger_stage_dispatch: ["items", "stage_id"],
    });
    const listed = resultOf(await (await mcp()).rpc("tools/list", undefined, W.admin))["tools"] as Record<string, Any>[];
    const by = new Map(listed.map((t) => [t["name"] as string, t]));
    for (const n of NAMES) {
      expect(by.get(n), n).toBeDefined();
      expect(by.get(n)!["title"] ?? "", n).toMatch(/[ぁ-んァ-ン一-龥]/);
      expect(by.get(n)!["annotations"]?.readOnlyHint ?? false, n).toBe(SHAPE[n][1]);
      expect(by.get(n)!["annotations"]?.destructiveHint ?? false, n).toBe(SHAPE[n][2]);
    }
  });

  it("K2019-MCP-002 読む道具：list_ledger_records・get_ledger_record の答えは、同じ人が画面の口で読んだ答えと同じ。メンバーには自分の担当だけ・見えない人には決まった文（名前を出さない）", async () => {
    const l = await freshLedger("MCP 読む");
    const id = await seedRecord(l, { title: "田中の件", owner: W.mate, amount: 100 });
    await seedRecord(l, { title: "山田の件", owner: W.mate2, amount: 200 });
    const viaWeb = await json(await listOf(W.admin, l));
    const viaTool = await call(W.admin, "list_ledger_records", { ledger_id: l.id });
    expect(viaTool.isError).toBe(false);
    expect(viaTool.structured).toEqual(viaWeb);
    expect((dataOf(await call(W.mate, "list_ledger_records", { ledger_id: l.id })) as Any[]).map((x) => x.title)).toEqual([
      "田中の件",
    ]);
    // 識別子は前後の空白と大文字をそろえて受ける（K-1516 の checkInput）
    const one = await call(W.admin, "get_ledger_record", { record_id: `  ${id.toUpperCase()} ` });
    expect(one.isError).toBe(false);
    expect(dataOf(one)).toEqual(rowOf(await json(await getRecord(W.admin, id))));
    for (const who of [W.mate2, W.other, W.viewer, W.outsider]) {
      const no = await call(who, "get_ledger_record", { record_id: id });
      expect(no.isError).toBe(true);
      expect(no.text).toContain(NOT_FOUND);
      expect(no.text).not.toContain("田中の件");
    }
    const bad = await call(W.admin, "get_ledger_record", { record_id: id, extra: 1 });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("extra");
  });

  it("K2019-MCP-003 書く道具：足す → 直す → 段階を動かす → 消す が口と同じ結果になる。古い版は口と同じ文で断る。Claude からの印（mcp.tool_call）は通った書き込みごとに 1 行（断られた呼びには付かない）・口の証跡も 1 つずつ", async () => {
    const l = await freshLedger("MCP 書く");
    const made = await call(W.manager, "create_ledger_record", {
      ledger_id: l.id,
      title: "ひかり亭 テーブル注文",
      amount: 480_000,
      data: { [l.field.customer]: "ひかり亭" },
    });
    expect(made.isError).toBe(false);
    const id = String(dataOf(made).id);
    expect(await dbRow(id)).toMatchObject({ title: "ひかり亭 テーブル注文", amount: "480000.0000", version: 1 });
    const edited = await call(W.manager, "update_ledger_record", { record_id: id, version: 1, owner_id: W.mate.id });
    expect(dataOf(edited)).toMatchObject({ version: 2, owner: { id: W.mate.id } });
    const stale = await call(W.manager, "update_ledger_record", { record_id: id, version: 1, title: "古い版" });
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain(TEXT[REC_VERSION]);
    expect(stale.structured).toMatchObject({ status: 409, code: REC_VERSION });
    const moved = await call(W.mate, "move_ledger_record_stage", { record_id: id, version: 2, stage_id: l.stage.talk });
    expect(dataOf(moved)).toMatchObject({ stage_id: l.stage.talk, version: 3 });
    // 担当のメンバーは消せない（口と同じ 403）
    expect((await call(W.mate, "delete_ledger_record", { record_id: id })).isError).toBe(true);
    const gone = await call(W.editor, "delete_ledger_record", { record_id: id });
    expect(gone.isError).toBe(false);
    expect(dataOf(gone)).toEqual({ id });
    expect((await dbRow(id)).deleted).toBe(true);
    for (const [action, n] of [["create", 1], ["update", 1], ["stage", 1], ["delete", 1]] as const)
      expect(await audits(`ledger_records.${action}`, id), action).toHaveLength(n);
    for (const [name, n] of [
      ["create_ledger_record", 1],
      ["update_ledger_record", 1],
      ["move_ledger_record_stage", 1],
      ["delete_ledger_record", 1],
    ] as const) {
      const rows = await toolCalls(name);
      expect(rows, name).toHaveLength(n);
      for (const r of rows) expect(JSON.stringify(r["payload"])).not.toContain("ひかり亭");
    }
  });

  it("K2019-MCP-004 取り込む道具：import_ledger_records は渡した行を最初の段階に足し、数と id を返す。空の rows は口を呼ばずに断り、設定の上限＋1 行は口の断りの文で断る（1 行も入らない）", async () => {
    const l = await freshLedger("MCP 取り込む");
    const ok = await call(W.admin, "import_ledger_records", {
      ledger_id: l.id,
      rows: [{ title: "あおば製作所" }, { title: "北浜ロジスティクス", data: { [l.field.customer]: "北村様" } }],
    });
    expect(ok.isError).toBe(false);
    expect(dataOf(ok)).toMatchObject({ ledger_id: l.id, stage_id: l.stage.lead, count: 2 });
    expect(rowsOf(await json(await listOf(W.admin, l))).map((x) => x["title"])).toEqual(["あおば製作所", "北浜ロジスティクス"]);
    const before = (await toolCalls("import_ledger_records")).length;
    const empty = await call(W.admin, "import_ledger_records", { ledger_id: l.id, rows: [] });
    expect(empty.isError).toBe(true);
    expect(empty.text).toContain("rows");
    const over = await call(W.admin, "import_ledger_records", {
      ledger_id: l.id,
      rows: Array.from({ length: IMPORT_MAX + 1 }, () => ({ title: "x" })),
    });
    expect(over.isError).toBe(true);
    expect((await toolCalls("import_ledger_records")).length).toBe(before);
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l.id])).toBe(2);
    expect((await call(W.mate, "import_ledger_records", { ledger_id: l.id, rows: [{ title: "x" }] })).isError).toBe(true);
  });

  it("K2019-MCP-005 プランの可否：まとまり view を閉じると読む道具 2 つ、create を閉じると足す・取り込む、update を閉じると直す・動かす・消すが「いまのプランでは使えません」で断られ、口は呼ばれない", async () => {
    const l = await freshLedger("MCP プラン");
    const id = await seedRecord(l, { title: "件" });
    const w = await mcp();
    const args: Record<string, Record<string, unknown>> = {
      list_ledger_records: { ledger_id: l.id },
      get_ledger_record: { record_id: id },
      create_ledger_record: { ledger_id: l.id, title: "閉じている間" },
      import_ledger_records: { ledger_id: l.id, rows: [{ title: "閉じている間" }] },
      update_ledger_record: { record_id: id, version: 1, title: "閉じている間" },
      move_ledger_record_stage: { record_id: id, version: 1, stage_id: l.stage.won },
      delete_ledger_record: { record_id: id },
      request_ledger_import_draft: { ledger_id: l.id, ...LIST },
      get_ledger_import_draft: { draft_id: id },
      request_ledger_advice: { ledger_id: l.id },
      resolve_ledger_advice: { advice_id: id, action: "deal" },
      link_ledger_record_ticket: { record_id: id, ticket_id: id, kind: "child" },
      unlink_ledger_record_ticket: { record_id: id, ticket_id: id },
      set_ledger_record_shares: { record_id: id, shares: [] },
      set_ledger_stage_dispatch: { stage_id: l.stage.won, items: [] },
    };
    for (const group of ["view", "create", "update"]) {
      w.plan.closed.add(group);
      try {
        for (const n of NAMES.filter((x) => SHAPE[x][0] === group)) {
          const r = await call(W.admin, n, args[n]!);
          expect(r.isError, n).toBe(true);
          expect(r.text, n).toContain(PLAN_OFF);
        }
      } finally {
        w.plan.closed.delete(group);
      }
    }
    expect(await dbRow(id)).toMatchObject({ title: "件", version: 1, deleted: false });
    expect(await num("select count(*) as n from ledger_records where definition_id = $1", [l.id])).toBe(1);
  });

  it("K2019-MCP-006 下書きの道具：request_ledger_import_draft → PC が結果を返す → get_ledger_import_draft → import_ledger_records（draft_id つき）。答えは口と同じで、入った後の下書きは used。PC がつながっていなければ E-REC-030 の文", async () => {
    const l = await freshLedger("MCP 下書き");
    await unplug(W.admin);
    const noPc = await call(W.admin, "request_ledger_import_draft", { ledger_id: l.id, ...LIST });
    expect(noPc.isError).toBe(true);
    expect(noPc.text).toContain(TEXT[REC_NO_PC]!);
    const by = await pc(W.admin);
    const asked = await call(W.admin, "request_ledger_import_draft", { ledger_id: l.id, ...LIST });
    expect(asked.isError).toBe(false);
    const draft = String(dataOf(asked)["id"]);
    expect(dataOf(asked)).toMatchObject({ state: "pending", line_count: 8 });
    const job = String((await taskOf(l, "import_draft")).job_id);
    await take(job, by);
    expect((await submitResult(job, { result: AI_DRAFT }, by.headers)).status).toBe(200);
    const read = await call(W.admin, "get_ledger_import_draft", { draft_id: draft });
    expect(dataOf(read)).toEqual(rowOf(await json(await getDraft(W.admin, draft))));
    expect(dataOf(read)).toMatchObject({ state: "ready" });
    const rows = (dataOf(read)["rows"] as { title: string }[]).map((x) => ({ title: x.title }));
    const done = await call(W.admin, "import_ledger_records", { ledger_id: l.id, rows, draft_id: draft });
    expect(dataOf(done)).toMatchObject({ count: 6 });
    expect(dataOf(await call(W.admin, "get_ledger_import_draft", { draft_id: draft }))).toMatchObject({ state: "used" });
    await unplug(W.admin);
  });

  it("K2019-MCP-007 案の道具：request_ledger_advice → PC が案を返す → list_ledger_records の meta.advice → resolve_ledger_advice（deal）でチケットが 1 つ出来る。記録は通った書き込みごとに 1 行・もう一度片付けると E-REC-034 の文", async () => {
    const l = await freshLedger("MCP 案");
    const stuck = await seedRecord(l, { title: "止まっている件", owner: W.mate, daysInStage: 10 });
    const by = await pc(W.admin);
    const before = (await toolCalls("resolve_ledger_advice")).length;
    const asked = await call(W.admin, "request_ledger_advice", { ledger_id: l.id });
    expect(dataOf(asked)).toEqual({ state: "pending" });
    const t = await taskOf(l, "advice");
    await take(String(t.job_id), by);
    const result = { record_id: stuck, text: "案の文", ask: "次の一手", title: "再提案を送る", assignee_id: W.mate.id };
    expect((await submitResult(String(t.job_id), { result }, by.headers)).status).toBe(200);
    const list = await call(W.admin, "list_ledger_records", { ledger_id: l.id });
    expect((list.structured?.["meta"] as Any)["advice"]).toEqual({ id: t.id, record_id: stuck, text: "案の文" });
    const tickets = await ticketCount();
    const done = await call(W.admin, "resolve_ledger_advice", { advice_id: t.id, action: "deal" });
    expect(done.isError).toBe(false);
    expect(dataOf(done)).toMatchObject({ id: t.id, action: "deal", ticket: { title: "再提案を送る" } });
    expect(await ticketCount()).toBe(tickets + 1);
    const again = await call(W.admin, "resolve_ledger_advice", { advice_id: t.id, action: "deal" });
    expect(again.isError).toBe(true);
    expect(again.text).toContain(TEXT[REC_ADVICE_GONE]!);
    expect((await toolCalls("resolve_ledger_advice")).length).toBe(before + 1);
    await unplug(W.admin);
  });

  it("K2019-MCP-008 付ける・渡す・配るものの道具：set_ledger_stage_dispatch → move_ledger_record_stage（dispatch_ids）→ unlink・link_ledger_record_ticket → set_ledger_record_shares。結果は口と同じで、メンバーが渡す道具を呼ぶと断られ行は変わらない", async () => {
    const l = await freshLedger("MCP 配る");
    const id = await seedRecord(l, { title: "件", stage: "offer", owner: W.mate });
    const set = await call(W.admin, "set_ledger_stage_dispatch", { stage_id: l.stage.won, items: [{ title: "着手金の請求書", assignee_id: W.mate.id }] });
    expect(set.isError).toBe(false);
    const item = String((dataOf(set)["items"] as Any[])[0]["id"]);
    expect(((dataOf(await call(W.admin, "get_ledger_record", { record_id: id }))["next"] as Any)["dispatch"] as Any[])[0]["id"]).toBe(item);
    const moved = await call(W.admin, "move_ledger_record_stage", { record_id: id, version: 1, stage_id: l.stage.won, dispatch_ids: [item] });
    expect(moved.isError).toBe(false);
    const ticket = String(((moved.structured?.["meta"] as Any)["dispatched"] as Any[])[0]["id"]);
    expect((dataOf(moved)["tickets"] as Any[]).map((x) => x["ticket_id"])).toEqual([ticket]);
    const off = await call(W.admin, "unlink_ledger_record_ticket", { record_id: id, ticket_id: ticket });
    expect(dataOf(off)["tickets"]).toEqual([]);
    const on = await call(W.admin, "link_ledger_record_ticket", { record_id: id, ticket_id: ticket, kind: "related" });
    expect((dataOf(on)["tickets"] as Any[])[0]).toMatchObject({ ticket_id: ticket, kind: "related" });
    const g = await guestGroup("取引先");
    const shared = await call(W.admin, "set_ledger_record_shares", { record_id: id, shares: [{ guest_group_id: g, field_ids: [l.field.proposed] }] });
    expect((dataOf(shared)["shares"] as Any[])[0]).toMatchObject({ guest_group_id: g, field_ids: [l.field.proposed] });
    const no = await call(W.mate, "set_ledger_record_shares", { record_id: id, shares: [] });
    expect(no.isError).toBe(true);
    expect(await num("select count(*) as n from ledger_record_guest_shares where record_id = $1 and deleted_at is null", [id])).toBe(1);
  });
});
