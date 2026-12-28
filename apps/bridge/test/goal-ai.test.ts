// K-2053「Bridge が目標の仕事（kind goal_ai：着地の読み・逆算の案・チケットの振り分け）を取って AI に 1 回だけ作らせ、結果の口へ返す」の単体の試験
//   （実際の startLoop を、偽の Kaname（node:http）と偽の CLI（fake-claude.mjs）で通す。組み立ては ledger-ai.test.ts と同じ）。
//   行 ID（K2053-BR-…）は 11_tickets/K-2053.md の行の表と 1 対 1。口：POST /api/v1/bridge/jobs/<id>/goal-result（submitGoalAiResult）
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLoop } from "../src/loop";
import { forgetClaude } from "../src/runner";

interface Hit {
  path: string;
  body: Record<string, unknown>;
}
let server: Server;
let base = "";
let hits: Hit[] = [];
let queue: Record<string, unknown>[] = [];
let replies: number[] = [];
let sid = "";
const JOB_ID = (n: number) => `0000000${n}-0000-4000-8000-00000000205${n}`;
const RESULT = /\/goal-result$/;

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
      hits.push({ path, body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {} });
      if (path === "/bridge/jobs/take") {
        const job = req.headers["x-bridge-session"] === sid ? (queue.shift() ?? null) : null;
        return send({ job, forbidden_domains: [], next_ms: 50, outdated: false }, 201);
      }
      if (RESULT.test(path)) return send({ state: "ready" }, replies.shift() ?? 200);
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

const NOTE = { text: "このままだと月末に 8 割で着地します" };
const job = (n: number, firstLine: string): Record<string, unknown> => ({
  job_id: JOB_ID(n),
  prompt: `${firstLine}\n===データ-${JOB_ID(n)}:ここから===\n目標 会社「売上」\n===データ-${JOB_ID(n)}:ここまで===`,
  agent_session_id: null,
  conversation_id: null,
  kind: "goal_ai",
});
const reports = () => hits.filter((h) => RESULT.test(h.path));

async function run(list: Record<string, unknown>[], n: number, rep: number[] = []): Promise<void> {
  hits = [];
  queue = [...list];
  replies = [...rep];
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
  while (reports().length < n && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
  // 同じ結果を 2 度送らない事を見るための間（問い合わせは 50 ミリ秒ごと）
  await new Promise((r) => setTimeout(r, 300));
  stop();
}

describe("K-2053 Bridge が目標の仕事（goal_ai）をこなす", { timeout: 20_000 }, () => {
  it("K2053-BR-001 仕事を取る：答えの JSON を取り出し、口 /bridge/jobs/<id>/goal-result に { result } を 1 回送る。会話の口（finish・entries・partial・progress・ask）には何も送らない", async () => {
    await run([job(1, JSON.stringify(NOTE))], 1);
    expect(reports().map((r) => [r.path, r.body])).toEqual([
      [`/bridge/jobs/${JOB_ID(1)}/goal-result`, { result: NOTE }],
    ]);
    expect(hits.filter((h) => /\/(finish|entries|partial|progress|ask)$/.test(h.path))).toEqual([]);
  });

  it("K2053-BR-002 失敗：JSON でない答えは { failed } を 1 回だけ送り、AI の答えの字を入れない。口が 503 と断っても送り直さず、次の仕事をこなす", async () => {
    await run([job(2, "ただの文章 秘密の字"), job(3, JSON.stringify(NOTE))], 2, [503]);
    expect(reports().map((r) => [r.path, Object.keys(r.body)])).toEqual([
      [`/bridge/jobs/${JOB_ID(2)}/goal-result`, ["failed"]],
      [`/bridge/jobs/${JOB_ID(3)}/goal-result`, ["result"]],
    ]);
    expect(JSON.stringify(reports()[0]!.body)).not.toContain("秘密の字");
  });
});
