// 台帳の仕事（K-2019・D-076）：取り込みの下書き・止まっている件の案。
//   Kaname が積んだ仕事（kind ledger_ai）を、道具を全部止めて AI に 1 回だけ作らせ、結果を口 submitLedgerAiResult へ返す。
//   指示文（リストの行・件の題は仕事ごとの囲みの中のデータ）はそのまま渡す。会話が無い仕事なので、途中経過・書きかけ・記録・結末の口は送らない。
//   AI の答えから JSON を 1 つ取り出して { result } で返す。形・長さの確かめは Kaname の側（DB の関数）が持つ（ここでは中身を直さない）。
//   JSON でない・空・AI が動かなかった時は { failed: 訳の種類 } で返す。失敗の訳に AI の答えの字・リストの字は入れない。
//   子プロセスの起こしは既存の runClaude だけ（関門 C5）
import { extractJson, runWithoutTools } from "./request-draft";
import type { Finish, Job, runClaude } from "./runner";

export interface LedgerAiDeps {
  run: typeof runClaude;
  /** 結果の口（POST /v1/bridge/jobs/:id/ledger-result）へ送る。送るのは 1 回（断られても送り直さない） */
  report: (body: Record<string, unknown>) => Promise<void>;
}

/** 失敗の訳の種類（口は 1〜400 字・答えの本文やリストの字を含めない） */
export const LEDGER_AI_FAILED = {
  notRun: "not_run",
  empty: "empty",
  noJson: "no_json",
} as const;

/** AI の結末 → 送る体（{ result } か { failed }） */
export function ledgerAiBody(f: Finish | null): Record<string, unknown> {
  if (!f || f.state !== "done") return { failed: LEDGER_AI_FAILED.notRun };
  if (!f.result.trim()) return { failed: LEDGER_AI_FAILED.empty };
  const result = extractJson(f.result);
  return result ? { result } : { failed: LEDGER_AI_FAILED.noJson };
}

/** 台帳の仕事を 1 件こなす：AI を 1 回起こし、結果を 1 回返す（やり直さない） */
export async function runLedgerAi(deps: LedgerAiDeps, job: Job): Promise<void> {
  await deps.report(ledgerAiBody(await runWithoutTools(deps.run, job)));
}
