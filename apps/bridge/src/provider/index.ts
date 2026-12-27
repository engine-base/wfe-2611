// 提供元を選ぶ唯一の場所。仕事の provider が無い・知らない値は Claude Code（今までの動き）。
// まだ動かし役の無い提供元は、黙って別の提供元で動かさず、理由を出して止める。
import type { Check } from "../install-claude";
import { claude } from "./claude";
import { PROVIDER_IDS, type Capabilities, type Provider, type ProviderId, type Run } from "./types";

export { PROVIDER_IDS, type Capabilities, type Provider, type ProviderId } from "./types";

export const NOT_READY_REASON = "この版の Bridge は、この AI（ChatGPT）をまだ動かせません。Bridge を新しくしてください";
const NOT_READY_MESSAGE = "この版の Bridge は、まだ対応していません";

const NONE: Capabilities = {
  chrome: false,
  dedicatedBrowser: false,
  usage: false,
  effort: false,
  planMode: false,
  steer: false,
  resume: false,
};

/** 動かし役がまだ無い提供元。何も起こさず、できないと答える */
export function notReady(id: ProviderId, label: string): Provider {
  return {
    id,
    label,
    find: async () => null,
    version: async () => null,
    checks: async () => [],
    install: async () => ({ ok: false, message: NOT_READY_MESSAGE }),
    installProgress: () => ({ running: false, steps: [] }),
    login: {
      start: async () => ({ ok: false, message: NOT_READY_MESSAGE }),
      code: async () => ({ ok: false, message: NOT_READY_MESSAGE }),
      cancel: () => {},
      status: async () => ({ loggedIn: false, method: "none" }),
    },
    run: async (job) => ({ state: "stopped", reason: NOT_READY_REASON, agent_session_id: job.agent_session_id }),
    stop: () => {},
    steer: () => false,
    isRunning: () => false,
    capabilities: NONE,
  };
}

const REGISTRY: Readonly<Record<ProviderId, Provider>> = {
  claude,
  codex: notReady("codex", "Codex"),
};

export const isProviderId = (v: unknown): v is ProviderId =>
  typeof v === "string" && (PROVIDER_IDS as readonly string[]).includes(v);

export function providerOf(id?: string | null, reg: Readonly<Record<ProviderId, Provider>> = REGISTRY): Provider {
  return isProviderId(id) ? reg[id] : reg.claude;
}

/** 仕事に乗ってきた提供元で動かす */
export const runJob: Run = (job, ...rest) => providerOf(job.provider).run(job, ...rest);

/** いま動いている仕事を止める（同時に動くのは 1 件だけなので、全部の提供元に伝える） */
export const stopRunning = (reason?: string): void => {
  for (const id of PROVIDER_IDS) REGISTRY[id].stop(reason);
};
export const anyRunning = (): boolean => PROVIDER_IDS.some((id) => REGISTRY[id].isRunning());

/** 自己診断の行を、提供元の順に並べる */
export async function providerChecks(reg: Readonly<Record<ProviderId, Provider>> = REGISTRY): Promise<Check[]> {
  const out: Check[] = [];
  for (const id of PROVIDER_IDS) out.push(...(await reg[id].checks()));
  return out;
}
