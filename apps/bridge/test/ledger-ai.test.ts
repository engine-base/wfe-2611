// K-2019「Bridge が台帳の仕事（kind ledger_ai：取り込みの下書き・止まっている件の案）を取って AI に 1 回だけ作らせ、結果の口へ返す」の単体の試験
//   （実際の startLoop を、偽の Kaname（node:http）と偽の CLI（fake-claude.mjs）で通す。組み立ては loop.test.ts と同じ）。
//   行 ID（K2019-BR-…）は 11_tickets/K-2019.md の行の表と 1 対 1。本体は apps/bridge/src/ledger-ai.ts（runLedgerAi）。
//   偽の CLI は「答え:」＋指示文の 1 行目を返す（＝JSON の前に地の文が付く）。1 行目が SILENT なら返事を返さずに終わる。
//   偽の Kaname の結果の口：POST /api/v1/bridge/jobs/<id>/ledger-result（submitLedgerAiResult）。答えは replies の順に返す（無ければ 200）。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
const JOB_ID = (n: number) => `0000000${n}-0000-4000-8000-00000000201${n}`;
const RESULT = /\/ledger-result$/;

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

/** 自分のAI が返す下書き（口 submitLedgerAiResult の result の形） */
const DRAFT = {
  found: ["会社名", "担当", "電話", "最後に連絡した日"],
  rows: [
    { title: "みなと食品", note: "担当 山田", lines: [1] },
    { title: "北浜ロジスティクス", note: "同じ会社の 2 行", lines: [3, 6] },
  ],
  ai_note: "同じ会社の 2 行をまとめました",
};
const job = (n: number, firstLine: string): Record<string, unknown> => ({
  job_id: JOB_ID(n),
  prompt: `${firstLine}\n===データ-${JOB_ID(n)}:ここから===\n会社名,担当\nみなと食品,山田\n===データ-${JOB_ID(n)}:ここまで===`,
  agent_session_id: null,
  conversation_id: null,
  kind: "ledger_ai",
});
/** 余計な口の見張りに使う合図の仕事の番号 */
const SENTINEL = 9;
const reports = () => hits.filter((h) => RESULT.test(h.path));
const paths = () => hits.map((h) => h.path);
let gone = 0;

/** 仕事を並べて輪を回し、until が真になるまで（最大 8 秒）待つ。その後、合図の仕事の結果が届くまで待って輪を止める */
async function run(list: Record<string, unknown>[], until: () => boolean, rep: number[] = []): Promise<void> {
  hits = [];
  queue = [...list];
  replies = [...rep];
  gone = 0;
  sid = crypto.randomUUID();
  const mine = sid;
  const stop = startLoop({
    apiBase: base,
    sessionId: () => mine,
    health: async () => ({}),
    onChange: () => undefined,
    onGone: () => void gone++,
  });
  const t0 = Date.now();
  while (!until() && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
  queue.push(job(SENTINEL, JSON.stringify(DRAFT)));
  while (gone === 0 && !hits.some((h) => h.path.includes(JOB_ID(SENTINEL))) && Date.now() - t0 < 8000)
    await new Promise((r) => setTimeout(r, 50));
  stop();
  hits = hits.filter((h) => !h.path.includes(JOB_ID(SENTINEL)));
}

describe("K-2019 Bridge が台帳の仕事（ledger_ai）をこなす", { timeout: 20_000 }, () => {
  it("K2019-BR-001 仕事を取る：AI の答え（JSON の前に地の文つき）から JSON を 1 つ取り出し、口 /bridge/jobs/<id>/ledger-result に体 { result } を 1 回送る。道具を求められても許可・問い合わせの口は呼ばず、会話の口（finish・entries・partial・progress）には何も送らない", async () => {
    await run([job(1, JSON.stringify(DRAFT))], () => reports().length >= 1);
    expect(reports()).toHaveLength(1);
    const r = reports()[0]!;
    expect(r.path).toBe(`/bridge/jobs/${JOB_ID(1)}/ledger-result`);
    expect(Object.keys(r.body)).toEqual(["result"]);
    expect(r.body["result"]).toEqual(DRAFT);
    expect(paths().filter((p) => /\/(finish|entries|partial|progress|ask|answer2|steers)$/.test(p))).toEqual([]);
    // 道具を求める AI（1 行目が PERM）：許可の口は呼ばれず、結果は 1 回だけ届く
    await run([job(2, `PERM ${JSON.stringify(DRAFT)}`)], () => reports().length >= 1);
    expect(reports()).toHaveLength(1);
    expect(Object.keys(reports()[0]!.body)).toHaveLength(1);
    expect(paths().filter((p) => /\/ask$/.test(p))).toEqual([]);
  });

  it("K2019-BR-002 失敗：答えが JSON でない・AI が返事を返さない時は { failed } を 1 回送る（AI の答えの字は体にもログにも出ない）／結果の口が 422・503 の時はもう一度は送らず、輪は止まらずに次の仕事をこなす", async () => {
    const logs: string[] = [];
    const spies = (["log", "warn", "error", "info"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" "))),
    );
    try {
      await run([job(1, "ただの文章で JSON ではありません 秘密の字"), job(2, "SILENT")], () => reports().length >= 2);
      expect(reports().map((r) => [r.path, Object.keys(r.body)])).toEqual([
        [`/bridge/jobs/${JOB_ID(1)}/ledger-result`, ["failed"]],
        [`/bridge/jobs/${JOB_ID(2)}/ledger-result`, ["failed"]],
      ]);
      for (const r of reports()) {
        expect(String(r.body["failed"]).length).toBeGreaterThan(0);
        expect(String(r.body["failed"]).length).toBeLessThanOrEqual(400);
        expect(String(r.body["failed"])).not.toContain("秘密の字");
      }
      expect(logs.join("\n")).not.toContain("秘密の字");
      // 結果の口が 422 → 503 と断る：仕事 1 つにつき 1 回だけ送り、3 つ目の仕事（200）まで輪が続く
      await run(
        [job(3, JSON.stringify(DRAFT)), job(4, JSON.stringify(DRAFT)), job(5, JSON.stringify(DRAFT))],
        () => reports().length >= 3,
        [422, 503],
      );
      expect(reports().map((r) => r.path)).toEqual([3, 4, 5].map((n) => `/bridge/jobs/${JOB_ID(n)}/ledger-result`));
      expect(gone).toBe(0);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });
});
