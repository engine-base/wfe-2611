// K-2034「Bridge がナレッジのファイルの仕事（kind knowledge_file）を取り、ファイルを読む道具だけの AI に 1 回だけ読ませ、結果の口へ返す」の単体の試験
//   （実際の startLoop を、偽の Kaname（node:http）と偽の CLI（fake-claude.mjs）で通す。組み立ては ledger-ai.test.ts と同じ）。
//   偽の CLI は「答え:」＋指示文の 1 行目を返し、「- 」で始まる行（渡したファイルの場所）を後ろに [道|道] で付ける。1 行目が SILENT なら返事なし。
//   行 ID は 11_tickets/K-2034.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { knowledgeFileBody } from "../src/knowledge-file";
import { startLoop } from "../src/loop";
import { officeText } from "../src/office-text";
import { buildArgs, forgetClaude, type Job } from "../src/runner";

interface Hit {
  path: string;
  body: Record<string, unknown>;
}
let server: Server;
let base = "";
let hits: Hit[] = [];
let queue: Record<string, unknown>[] = [];
let sid = "";
let fileStatus = 200;
const RESULT = /\/knowledge-result$/;
const JOB_ID = (n: number) => `0000000${n}-0000-4000-8000-00000000203${n}`;
const FILE_ID = "0193c5a0-0000-4000-8000-0000000020aa";
const ANSWER = { title: "請求書の送り方", desc: "送る前に確かめること", body: "## 目的\n\n確かめる" };

beforeAll(async () => {
  process.env["KANAME_CLAUDE_BIN"] = join(__dirname, "fake-claude.mjs");
  forgetClaude();
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const send = (data: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(status < 300 ? { data } : { error: "x", code: "E" }));
      };
      const path = (req.url ?? "")
        .replace(/^\/api\/auth-ext/, "")
        .replace(/^\/api\/v1/, "")
        .replace(/^\/api/, "");
      if (path === "/file") {
        res.writeHead(fileStatus);
        return res.end("手順の中身");
      }
      hits.push({ path, body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {} });
      if (path === "/bridge/jobs/take") {
        const job = req.headers["x-bridge-session"] === sid ? (queue.shift() ?? null) : null;
        return send({ job, forbidden_domains: [], next_ms: 50, outdated: false }, 201);
      }
      if (path.startsWith("/bridge/files/"))
        return send({ url: `${base}/file`, name: "手順.txt", mime: "text/plain", size: 15 });
      if (RESULT.test(path)) return send({ state: "ready" });
      return send({ ok: true, stop: false, steers: [], answer: null });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
afterAll(() => {
  server.close();
  delete process.env["KANAME_CLAUDE_BIN"];
  forgetClaude();
});

const job = (n: number, first: string): Record<string, unknown> => ({
  job_id: JOB_ID(n),
  prompt: first,
  agent_session_id: null,
  conversation_id: null,
  kind: "knowledge_file",
  attachments: [{ id: FILE_ID, name: "手順.txt", mime: "text/plain", size: 15 }],
});
const reports = () => hits.filter((h) => RESULT.test(h.path));
async function run(list: Record<string, unknown>[]): Promise<void> {
  hits = [];
  queue = [...list];
  sid = crypto.randomUUID();
  const mine = sid;
  const stop = startLoop({
    apiBase: base,
    sessionId: () => mine,
    health: async () => ({}),
    onChange: () => undefined,
    onGone: () => undefined,
  });
  const t0 = Date.now();
  while (reports().length < list.length && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
  stop();
}

/** 中身が 1 つの zip（Word の形）を作る */
function zip(files: Record<string, string>): Buffer {
  const heads: Buffer[] = [];
  const parts: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name);
    const raw = Buffer.from(text);
    const z = deflateRawSync(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc32(raw), 14);
    h.writeUInt32LE(z.length, 18);
    h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc32(raw), 16);
    c.writeUInt32LE(z.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(at, 42);
    parts.push(h, n, z);
    heads.push(c, n);
    at += 30 + n.length + z.length;
  }
  const dir = Buffer.concat(heads);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

describe("K-2034 Bridge がナレッジのファイルを読む", { timeout: 20_000 }, () => {
  it("K2034-BR-001 資料を取りに行き、結果の口に { result } を 1 回。会話の口には送らず、終わったら置いたファイルを消す", async () => {
    await run([job(1, JSON.stringify(ANSWER))]);
    expect(reports()).toEqual([{ path: `/bridge/jobs/${JOB_ID(1)}/knowledge-result`, body: { result: ANSWER } }]);
    expect(hits.some((h) => h.path.startsWith(`/bridge/files/${FILE_ID}`))).toBe(true);
    expect(hits.map((h) => h.path).filter((p) => /\/(finish|entries|partial|progress|ask|steers)$/.test(p))).toEqual(
      [],
    );
    expect(existsSync(join(tmpdir(), `kaname-${JOB_ID(1)}`))).toBe(false);
  });

  it("K2034-BR-002 起こす引数：道具は Read だけ・MCP とスキルと本人の設定を外す・見せるフォルダはその置き場だけ・全部許可を渡さない", () => {
    const args = buildArgs(
      { ...job(2, "x"), tools: ["Read"], permission_mode: null, tool_token: "t", browser: "chrome" } as unknown as Job,
      ["/tmp/kaname-x"],
    );
    expect(args[args.indexOf("--tools") + 1]).toBe("Read");
    for (const a of ["--strict-mcp-config", "--disable-slash-commands", "--safe-mode"]) expect(args).toContain(a);
    expect(args.filter((a) => a === "--add-dir")).toHaveLength(1);
    expect(args[args.indexOf("--add-dir") + 1]).toBe("/tmp/kaname-x");
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("manual");
    expect(args).not.toContain("--chrome");
    expect(args).not.toContain("--mcp-config");
  });

  it("K2034-BR-003 結果の形：案・形式が合わない・読めない。返事が無い・JSON でない・動かなかった・資料が取れない時は failed（AI の字を入れない）", async () => {
    const done = (result: string) => ({ state: "done" as const, result, agent_session_id: null });
    expect(knowledgeFileBody(done(`読みました ${JSON.stringify({ ...ANSWER, x: 1 })}`))).toEqual({ result: ANSWER });
    expect(knowledgeFileBody(done('{"mismatch":true}'))).toEqual({ mismatch: true });
    for (const f of [done('{"unreadable":true}'), done("秘密の字"), done(""), done('{"title":"題だけ"}'), null]) {
      const b = knowledgeFileBody(f);
      expect(Object.keys(b)).toEqual(["failed"]);
      expect(String(b["failed"])).not.toContain("秘密");
    }
    fileStatus = 500;
    try {
      await run([job(3, JSON.stringify(ANSWER))]);
      expect(Object.keys(reports()[0]!.body)).toEqual(["failed"]);
    } finally {
      fileStatus = 200;
    }
  });

  it("K2034-BR-004 Word・Excel・PowerPoint は字を抜く。ほかの物と壊れた物は null", () => {
    const dir = mkdtempSync(join(tmpdir(), "k2034-"));
    const save = (name: string, b: Buffer) => {
      writeFileSync(join(dir, name), b);
      return join(dir, name);
    };
    const word = zip({
      "word/document.xml": "<w:p><w:r><w:t>目的 &amp; 範囲</w:t></w:r></w:p><w:p><w:r><w:t>宛名</w:t></w:r></w:p>",
    });
    expect(officeText(save("a.docx", word))).toBe("目的 & 範囲\n宛名");
    const sheet = zip({
      "xl/sharedStrings.xml": "<sst><si><t>会社名</t></si></sst>",
      "xl/worksheets/sheet1.xml": '<row><c t="s"><v>0</v></c><c><v>12</v></c></row>',
    });
    expect(officeText(save("b.xlsx", sheet))).toBe("会社名\t12");
    const slide = zip({ "ppt/slides/slide1.xml": "<a:p><a:r><a:t>表紙</a:t></a:r></a:p>" });
    expect(officeText(save("c.pptx", slide))).toBe("表紙");
    expect(officeText(save("d.docx", Buffer.from("壊れた")))).toBeNull();
    expect(officeText(save("e.pdf", word))).toBeNull();
  });
});
