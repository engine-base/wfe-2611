// K-1947「Bridge に提供元の層（provider）を切り出す」の単体の試験。名前の頭の行 ID（K1947-BR-…）は 11_tickets/K-1947.md の表に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   包む先は作り物（vi.fn）を差す。本物の CLI・npm は動かさない
import { describe, expect, it, vi } from "vitest";
import { CLAUDE_CAPABILITIES, makeClaude, type ClaudeDeps } from "../src/provider/claude";
import {
  NOT_READY_REASON,
  PROVIDER_IDS,
  anyRunning,
  isProviderId,
  notReady,
  providerChecks,
  providerOf,
  runJob,
  stopRunning,
  type Provider,
  type ProviderId,
} from "../src/provider";
import type { Finish, Job } from "../src/runner";

const JOB: Job = { job_id: "j1", prompt: "こんにちは", agent_session_id: "s1", conversation_id: "c1" };
const DONE: Finish = { state: "done", result: "はい", agent_session_id: "s1" };

function fakes(): ClaudeDeps {
  return {
    find: vi.fn(async () => "/x/claude"),
    ask: vi.fn(async () => ({ code: 0, stdout: "2.1.283 (Claude Code)\n", stderr: "" })),
    env: vi.fn(() => ({ PATH: "/x" })),
    checks: vi.fn(async () => [{ name: "ある", ok: true, detail: "" }]),
    install: vi.fn(async () => ({ ok: true, message: "入れました" })),
    installProgress: vi.fn(() => ({ running: true, steps: [{ text: "入れています", state: "doing" as const }] })),
    loginStart: vi.fn(async () => ({ ok: true, url: "https://example.test/login", message: "開きました" })),
    loginCode: vi.fn(async () => ({ ok: true, message: "入れました" })),
    loginCancel: vi.fn(),
    loginStatus: vi.fn(async () => ({ loggedIn: true, method: "claude.ai" })),
    run: vi.fn(async () => DONE),
    stop: vi.fn(),
    steer: vi.fn(() => true),
    isRunning: vi.fn(() => true),
  };
}

describe("K-1947 提供元の層", () => {
  it("K1947-BR-001 提供元の id は claude と codex の 2 つで、無い・知らない値は Claude Code になる", () => {
    expect([...PROVIDER_IDS]).toEqual(["claude", "codex"]);
    expect(providerOf(undefined).id).toBe("claude");
    expect(providerOf(null).id).toBe("claude");
    expect(providerOf("").id).toBe("claude");
    expect(providerOf("gemini").id).toBe("claude");
    expect(providerOf("claude").id).toBe("claude");
    expect(providerOf("codex").id).toBe("codex");
    expect(isProviderId("codex")).toBe(true);
    expect(isProviderId("Codex")).toBe(false);
    expect(isProviderId(1)).toBe(false);
  });

  it("K1947-BR-002 能力表は 7 つの欄を持ち、Claude Code は全部できる・動かし役の無い提供元は全部できない", () => {
    const keys = ["chrome", "dedicatedBrowser", "effort", "planMode", "resume", "steer", "usage"];
    expect(Object.keys(providerOf("claude").capabilities).sort()).toEqual(keys);
    expect(Object.values(CLAUDE_CAPABILITIES).every((v) => v === true)).toBe(true);
    expect(Object.keys(providerOf("codex").capabilities).sort()).toEqual(keys);
    expect(Object.values(providerOf("codex").capabilities).every((v) => v === false)).toBe(true);
  });

  it("K1947-BR-003 Claude Code の run は、包んだ先に同じ 7 つの引数を渡し、同じ結末を返す", async () => {
    const d = fakes();
    const p = makeClaude(d);
    const hooks = { onNotice: () => {} };
    const guard = { hookPath: "/h", log: "/l", nodeBin: "/n" };
    const tools = { jobId: "j1", toolToken: "t", tools: ["a"] } as never;
    const dedicated = { port: 1 } as never;
    const f = await p.run(JOB, hooks, 1234, ["/d"], guard, tools, dedicated);
    expect(f).toBe(DONE);
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(d.run).toHaveBeenCalledWith(JOB, hooks, 1234, ["/d"], guard, tools, dedicated);
  });

  it("K1947-BR-004 Claude Code の止める・直す・動いているかは、包んだ先にそのまま渡る", () => {
    const d = fakes();
    const p = makeClaude(d);
    p.stop("あなたが止めました");
    expect(d.stop).toHaveBeenCalledWith("あなたが止めました");
    expect(p.steer("短く")).toBe(true);
    expect(d.steer).toHaveBeenCalledWith("短く");
    expect(p.isRunning()).toBe(true);
  });

  it("K1947-BR-005 Claude Code の自己診断・入れる・進み具合・ログインは、包んだ先の答えをそのまま返す", async () => {
    const d = fakes();
    const p = makeClaude(d);
    expect(await p.checks()).toEqual([{ name: "ある", ok: true, detail: "" }]);
    const onStep = () => {};
    expect(await p.install(onStep)).toEqual({ ok: true, message: "入れました" });
    expect(d.install).toHaveBeenCalledWith(onStep);
    expect(p.installProgress()).toEqual({ running: true, steps: [{ text: "入れています", state: "doing" }] });
    expect(await p.login.start()).toEqual({ ok: true, url: "https://example.test/login", message: "開きました" });
    expect(await p.login.code("CODE")).toEqual({ ok: true, message: "入れました" });
    expect(d.loginCode).toHaveBeenCalledWith("CODE");
    p.login.cancel();
    expect(d.loginCancel).toHaveBeenCalledTimes(1);
    expect(await p.login.status()).toEqual({ loggedIn: true, method: "claude.ai" });
    expect(await p.find()).toBe("/x/claude");
    expect(p.id).toBe("claude");
    expect(p.label).toBe("Claude Code");
  });

  it("K1947-BR-006 版は --version の出力の数字を返す", async () => {
    const d = fakes();
    expect(await makeClaude(d).version()).toBe("2.1.283");
    expect(d.ask).toHaveBeenCalledWith("/x/claude", ["--version"], { timeoutMs: 20_000, env: { PATH: "/x" } });
  });

  it("K1947-BR-007 CLI が無い・終了コードが 0 でない・数字が無いとき、版は null", async () => {
    const none = fakes();
    none.find = vi.fn(async () => null);
    expect(await makeClaude(none).version()).toBeNull();
    expect(none.ask).not.toHaveBeenCalled();
    const failed = fakes();
    failed.ask = vi.fn(async () => ({ code: 1, stdout: "2.1.283", stderr: "" }));
    expect(await makeClaude(failed).version()).toBeNull();
    const timeout = fakes();
    timeout.ask = vi.fn(async () => ({ code: null, stdout: "", stderr: "" }));
    expect(await makeClaude(timeout).version()).toBeNull();
    const odd = fakes();
    odd.ask = vi.fn(async () => ({ code: 0, stdout: "claude", stderr: "" }));
    expect(await makeClaude(odd).version()).toBeNull();
  });

  it("K1947-BR-008 動かし役の無い提供元の仕事は、何も起こさず理由を出して止まる（別の提供元で動かさない）", async () => {
    const f = await runJob({ ...JOB, provider: "codex" });
    expect(f).toEqual({ state: "stopped", reason: NOT_READY_REASON, agent_session_id: "s1" });
    const p = notReady("codex", "Codex");
    expect(await p.find()).toBeNull();
    expect(await p.version()).toBeNull();
    expect(await p.checks()).toEqual([]);
    expect((await p.install()).ok).toBe(false);
    expect(p.installProgress()).toEqual({ running: false, steps: [] });
    expect((await p.login.start()).ok).toBe(false);
    expect((await p.login.code("x")).ok).toBe(false);
    expect(() => p.login.cancel()).not.toThrow();
    expect(await p.login.status()).toEqual({ loggedIn: false, method: "none" });
    expect(() => p.stop("x")).not.toThrow();
    expect(p.steer("x")).toBe(false);
    expect(p.isRunning()).toBe(false);
  });

  it("K1947-BR-009 自己診断の行は提供元の順（claude → codex）に並ぶ", async () => {
    const mk = (id: ProviderId, name: string): Provider => ({
      ...notReady(id, id),
      checks: async () => [{ name, ok: true, detail: "" }],
    });
    const rows = await providerChecks({ claude: mk("claude", "c1"), codex: mk("codex", "x1") });
    expect(rows.map((r) => r.name)).toEqual(["c1", "x1"]);
    const reg = { claude: mk("claude", "c1"), codex: mk("codex", "x1") };
    expect(providerOf("codex", reg)).toBe(reg.codex);
    expect(providerOf("nope", reg)).toBe(reg.claude);
  });

  it("K1947-BR-010 何も動いていないとき、止めるは投げず、動いているかは false", () => {
    expect(() => stopRunning("あなたが止めました")).not.toThrow();
    expect(anyRunning()).toBe(false);
  });
});
