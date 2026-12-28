// ナレッジのファイルの仕事（kind knowledge_file・K-2034・D-200.17）：アップロードされたファイルを AI に 1 回だけ読ませ、ページの下書きの案にする。
//   資料を署名 URL で取りに行き（loop.ts の fetchAttachments）、この仕事だけの置き場に置く。Word・Excel・PowerPoint は PC の中で字を抜いて渡す。
//   渡す道具は「読む」だけ・見せるフォルダはその置き場だけ（引数は runner.ts の buildArgs が kind で決める）。許可や問い合わせを求められたら全部断る。
//   会話が無い仕事なので、途中経過・書きかけ・会話の記録・結末の口（finish）は送らない。終わったら置いた物を消す。
//   失敗の理由に AI の返事の本文・ファイルの名前は入れない。子プロセスの起こしは既存の runClaude だけ（関門 C5）
import { rmSync, writeFileSync } from "node:fs";
import { isOffice, officeText } from "./office-text";
import { DRAFT_ASK_DENY, extractJson } from "./request-draft";
import type { Finish, Job, runClaude } from "./runner";

export interface KnowledgeFileDeps {
  run: typeof runClaude;
  /** 資料を取りに行く。lines は置いた場所（取れなかった物は場所でない字） */
  fetch: (job: Job) => Promise<{ dir: string | null; lines: string[] }>;
  /** 結果の口（POST /v1/bridge/jobs/:id/knowledge-result）へ 1 回だけ送る（断られても送り直さない） */
  report: (body: Record<string, unknown>) => Promise<void>;
}

/** 失敗の理由（口は 1〜400 字・本文や名前を含めない） */
export const KNOWLEDGE_FILE_FAILED = {
  noFile: "ファイルを取りに行けませんでした",
  notRun: "自分のAI が動きませんでした",
  empty: "自分のAI の返事がありませんでした",
  unreadable: "ファイルの中身を読めませんでした",
  shape: "答えが決めた形になりませんでした",
} as const;
const failed = (reason: string): Record<string, unknown> => ({ failed: reason });

/** AI の結末 → 送る体（{ result }・{ mismatch } か { failed }） */
export function knowledgeFileBody(f: Finish | null): Record<string, unknown> {
  if (!f || f.state !== "done") return failed(KNOWLEDGE_FILE_FAILED.notRun);
  if (!f.result.trim()) return failed(KNOWLEDGE_FILE_FAILED.empty);
  const v = extractJson(f.result);
  if (!v) return failed(KNOWLEDGE_FILE_FAILED.shape);
  if (v["mismatch"] === true) return { mismatch: true };
  if (v["unreadable"] === true) return failed(KNOWLEDGE_FILE_FAILED.unreadable);
  const { title, desc, body } = v;
  if (typeof title !== "string" || typeof body !== "string" || !body.trim()) return failed(KNOWLEDGE_FILE_FAILED.shape);
  return { result: { title, desc: typeof desc === "string" ? desc : "", body } };
}

/** 置いたファイルのうち AI に見せる場所。Word などは字を抜いた物を隣に置いてそちらを見せる。見せられなければ null */
function readable(path: string): string | null {
  if (!isOffice(path)) return path;
  const s = officeText(path);
  if (s === null) return null;
  const to = `${path}.txt`;
  writeFileSync(to, s);
  return to;
}

async function read(deps: KnowledgeFileDeps, job: Job, dir: string, line: string): Promise<Record<string, unknown>> {
  const path = readable(line);
  if (!path) return failed(KNOWLEDGE_FILE_FAILED.unreadable);
  const f = await deps.run(
    {
      ...job,
      prompt: `${job.prompt}\n\n付けたファイル（このPCに置きました）:\n- ${path}`,
      tools: ["Read"],
      allowed_tools: [],
      permission_mode: null,
      browser: "off",
      conversation_id: null,
      tool_token: null,
    },
    { ask: async () => DRAFT_ASK_DENY },
    undefined,
    [dir],
  );
  return knowledgeFileBody(f);
}

/** ファイルの仕事を 1 件こなす（やり直さない・例外を外へ出さない） */
export async function runKnowledgeFile(deps: KnowledgeFileDeps, job: Job): Promise<void> {
  let dir: string | null = null;
  let body = failed(KNOWLEDGE_FILE_FAILED.noFile);
  try {
    const got = await deps.fetch(job);
    dir = got.dir;
    const line = got.lines[0];
    if (dir && line?.startsWith(dir)) body = await read(deps, job, dir, line);
  } catch {
    body = failed(KNOWLEDGE_FILE_FAILED.notRun); // 起こせなかった（輪は止めない）
  } finally {
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        console.error("[bridge] ナレッジのファイルの置き場を消せませんでした");
      }
    }
  }
  try {
    await deps.report(body);
  } catch {
    // 結果の口に届かなかった：仕事は Kaname の側で時間切れになり、下書きは「読めませんでした」になる（ここで送り直さない）
  }
}
