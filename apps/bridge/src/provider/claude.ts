// 提供元の 1 つ目：Claude Code。今までの関数を包むだけ（中身は移さない・動きは変えない）。
import { childEnv } from "../env";
import { claudeChecks, installClaude, installProgress } from "../install-claude";
import { authStatus, cancelLogin, startLogin, submitCode } from "../login";
import { ask } from "../proc";
import { findClaude, isRunning, runClaude, shellPath, steerCurrent, stopCurrent } from "../runner";
import type { Capabilities, Provider } from "./types";

export const CLAUDE_CAPABILITIES: Capabilities = {
  chrome: true,
  dedicatedBrowser: true,
  usage: true,
  effort: true,
  planMode: true,
  steer: true,
  resume: true,
};

/** 包む先（試験で差し替える。省くと本物） */
export interface ClaudeDeps {
  find: typeof findClaude;
  ask: typeof ask;
  env: () => NodeJS.ProcessEnv;
  checks: () => ReturnType<typeof claudeChecks>;
  install: (onStep?: Parameters<typeof installClaude>[0]) => ReturnType<typeof installClaude>;
  installProgress: typeof installProgress;
  loginStart: () => ReturnType<typeof startLogin>;
  loginCode: (code: string) => ReturnType<typeof submitCode>;
  loginCancel: typeof cancelLogin;
  loginStatus: typeof authStatus;
  run: typeof runClaude;
  stop: typeof stopCurrent;
  steer: typeof steerCurrent;
  isRunning: typeof isRunning;
}

const REAL: ClaudeDeps = {
  find: findClaude,
  ask,
  env: () => childEnv(shellPath()),
  checks: claudeChecks,
  install: installClaude,
  installProgress,
  loginStart: startLogin,
  loginCode: submitCode,
  loginCancel: cancelLogin,
  loginStatus: authStatus,
  run: runClaude,
  stop: stopCurrent,
  steer: steerCurrent,
  isRunning,
};

export function makeClaude(over: Partial<ClaudeDeps> = {}): Provider {
  const d: ClaudeDeps = { ...REAL, ...over };
  return {
    id: "claude",
    label: "Claude Code",
    find: () => d.find(),
    version: async () => {
      const bin = await d.find();
      if (!bin) return null;
      const r = await d.ask(bin, ["--version"], { timeoutMs: 20_000, env: d.env() });
      return r.code === 0 ? (/\d+\.\d+(\.\d+)?/.exec(r.stdout)?.[0] ?? null) : null;
    },
    checks: () => d.checks(),
    install: (onStep) => d.install(onStep),
    installProgress: () => d.installProgress(),
    login: {
      start: () => d.loginStart(),
      code: (code) => d.loginCode(code),
      cancel: () => d.loginCancel(),
      status: () => d.loginStatus(),
    },
    run: (job, hooks, timeoutMs, extraDirs, guard, tools, dedicated) =>
      d.run(job, hooks, timeoutMs, extraDirs, guard, tools, dedicated),
    stop: (reason) => d.stop(reason),
    steer: (text) => d.steer(text),
    isRunning: () => d.isRunning(),
    capabilities: CLAUDE_CAPABILITIES,
  };
}

export const claude: Provider = makeClaude();
