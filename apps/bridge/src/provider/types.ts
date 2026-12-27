// 提供元（Claude Code・Codex）ごとの違いを 1 つの形の後ろに入れる（D-004・D-083・D-123）。
// loop・main はこの形だけを見る。ask のフック・Finish・RunHooks は提供元の語を含まない形のまま（runner.ts）。
import type { DedicatedBrowser } from "../browser";
import type { Check, InstallResult, OnStep, Step } from "../install-claude";
import type { KanameTools } from "../kaname-tools";
import type { Finish, Guard, Job, RunHooks } from "../runner";

export const PROVIDER_IDS = ["claude", "codex"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** 能力表（D-004）：無い能力の機能は、画面で消さずにグレーにして理由を出す */
export interface Capabilities {
  /** 本人の Chrome を使う（Claude in Chrome） */
  chrome: boolean;
  /** Kaname の専用のブラウザを使う */
  dedicatedBrowser: boolean;
  /** 使った量（5 時間の枠・週の枠）を読める */
  usage: boolean;
  /** 考える強さを選べる */
  effort: boolean;
  /** 計画だけのモードがある */
  planMode: boolean;
  /** 止めずに方向を直せる */
  steer: boolean;
  /** 前の会話の続きから話せる */
  resume: boolean;
}

/** 仕事を 1 件動かす。形は今までの runClaude と同じ（probe・request-draft がこの形を受ける） */
export type Run = (
  job: Job,
  hooks?: RunHooks,
  timeoutMs?: number,
  extraDirs?: string[],
  guard?: Guard | null,
  tools?: KanameTools | null,
  dedicated?: DedicatedBrowser | null,
) => Promise<Finish>;

export interface ProviderLogin {
  start: () => Promise<{ ok: boolean; url?: string; message: string }>;
  code: (code: string) => Promise<{ ok: boolean; message: string }>;
  cancel: () => void;
  status: () => Promise<{ loggedIn: boolean; method: string }>;
}

export interface Provider {
  id: ProviderId;
  /** 人に見せる名前 */
  label: string;
  /** CLI の場所。無ければ null */
  find: () => Promise<string | null>;
  /** CLI の版。読めなければ null */
  version: () => Promise<string | null>;
  /** 自己診断の行（ある・ログインできている） */
  checks: () => Promise<Check[]>;
  install: (onStep?: OnStep) => Promise<InstallResult>;
  installProgress: () => { running: boolean; steps: Step[] };
  login: ProviderLogin;
  run: Run;
  stop: (reason?: string) => void;
  steer: (text: string) => boolean;
  isRunning: () => boolean;
  capabilities: Capabilities;
}
