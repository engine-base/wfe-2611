// タスクの案の仕事（K-2017・A14・A92）：申し送り・今日の候補・夕方の振り分け案・昨日の会話のまとめ。
//   Kaname が積んだ仕事（kind task_letter・task_candidates・task_evening・task_digest）を、道具を全部止めて AI に 1 回だけ作らせ、口 reportTaskNote へ返す。
//   指示文（チケットの題・会話は仕事ごとの囲みの中のデータ）はそのまま渡す。会話が無い仕事なので、途中経過・書きかけ・記録・結末の口は送らない。
//   AI の出力は信用しない：返事から JSON を取り出し、決めた欄だけを残し、長さを切り、数を絞って、口が 422 にならない形にしてから送る。
//   失敗の理由に AI の返事の本文は入れない。子プロセスの起こしは既存の runClaude だけ（関門 C5）
import { UUID_RE } from "./pairing";
import { extractJson, runWithoutTools } from "./request-draft";
import type { Finish, Job, runClaude } from "./runner";

type Obj = Record<string, unknown>;
export interface TaskNoteDeps {
  run: typeof runClaude;
  /** 結果の口（POST /v1/bridge/jobs/:id/task-note）へ送る。送り直しは渡す側（loop.ts）が持つ */
  report: (body: Obj) => Promise<void>;
}

/** 失敗の理由（口は 1〜400 字・返事の本文を含めない） */
export const TASK_NOTE_FAILED = { notRun: "分身が動きませんでした", shape: "案の形になりませんでした" } as const;

/** 口の決まりと同じ大きさ（apps/api/src/features/F7/task-day/input.ts の LIMITS） */
const LIMIT = {
  lead: 120,
  text: 2000,
  aside: 400,
  rows: 50,
  candidateText: 400,
  label: 30,
  title: 120,
  note: 300,
  count: 1_000_000,
} as const;
const ASIDES = ["blocked", "pool", "orphan", "finished", "add"] as const;
const MOVES: readonly unknown[] = ["tomorrow", "handover", "drop"];
const GROUPS: readonly unknown[] = ["learned", "merged", "raise", "dropped", "upper"];

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
/** 字数（コードポイント）で切る。NUL は口が受けないので先に落とす */
const cut = (s: string, n: number): string => [...s.replaceAll("\u0000", "")].slice(0, n).join("");
/** 空でない字だけを切って返す。字でない・空なら undefined */
const text = (v: unknown, n: number): string | undefined => {
  if (typeof v !== "string" || v.trim() === "") return undefined;
  const t = cut(v, n);
  return t.trim() === "" ? undefined : t;
};
const count = (v: unknown): number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, LIMIT.count) : 0;

function letter(raw: Obj): Obj | null {
  const lead = text(raw["lead"], LIMIT.lead);
  const body = text(raw["text"], LIMIT.text);
  if (!lead || !body) return null;
  const from = isObj(raw["asides"]) ? raw["asides"] : {};
  const asides = Object.fromEntries(
    ASIDES.map((k) => [k, text(from[k], LIMIT.aside)] as const).filter(([, v]) => v !== undefined),
  );
  return { lead, text: body, ...(Object.keys(asides).length > 0 ? { asides } : {}) };
}

function candidates(raw: Obj): Obj | null {
  if (!Array.isArray(raw["ticket_ids"])) return null;
  const ids = [...new Set(raw["ticket_ids"].filter(isId))].slice(0, LIMIT.rows);
  const label = text(raw["suggest_label"], LIMIT.label);
  return {
    ticket_ids: ids,
    text: typeof raw["text"] === "string" ? cut(raw["text"], LIMIT.candidateText) : "",
    ...(isId(raw["suggest_ticket_id"]) ? { suggest_ticket_id: raw["suggest_ticket_id"] } : {}),
    ...(label ? { suggest_label: label } : {}),
  };
}

function evening(raw: Obj): Obj | null {
  const lead = text(raw["lead"], LIMIT.lead);
  const body = text(raw["text"], LIMIT.text);
  if (!lead || !body) return null;
  const seen = new Set<string>();
  const moves = list(raw["moves"])
    .filter(isObj)
    .flatMap((m) => {
      const id = m["ticket_id"];
      if (!isId(id) || !MOVES.includes(m["to"]) || seen.has(id.toLowerCase())) return [];
      seen.add(id.toLowerCase());
      return [{ ticket_id: id, to: m["to"] }];
    })
    .slice(0, LIMIT.rows);
  return { lead, text: body, moves };
}

function digest(raw: Obj): Obj | null {
  if (!Array.isArray(raw["items"])) return null;
  const items = raw["items"]
    .filter(isObj)
    .flatMap((i) => {
      const title = text(i["title"], LIMIT.title);
      if (!title || !GROUPS.includes(i["group"])) return [];
      return [{ group: i["group"], title, note: typeof i["note"] === "string" ? cut(i["note"], LIMIT.note) : "" }];
    })
    .slice(0, LIMIT.rows);
  return { conversations: count(raw["conversations"]), decisions: count(raw["decisions"]), items };
}

const SHAPES = {
  task_letter: letter,
  task_candidates: candidates,
  task_evening: evening,
  task_digest: digest,
} as const;
export type TaskNoteKind = keyof typeof SHAPES;
export const isTaskNote = (kind: Job["kind"]): kind is TaskNoteKind =>
  typeof kind === "string" && Object.hasOwn(SHAPES, kind);

/** AI の結末 → 送る体（{ note } か { failed }） */
export function taskNoteBody(kind: TaskNoteKind, f: Finish | null): Obj {
  if (!f || f.state !== "done" || !f.result.trim()) return { failed: TASK_NOTE_FAILED.notRun };
  const raw = extractJson(f.result);
  const note = raw ? SHAPES[kind](raw) : null;
  return note ? { note } : { failed: TASK_NOTE_FAILED.shape };
}

/** 案の仕事を 1 件こなす：AI を 1 回起こし、結果を 1 回返す（作り直さない） */
export async function runTaskNote(deps: TaskNoteDeps, job: Job, kind: TaskNoteKind): Promise<void> {
  await deps.report(taskNoteBody(kind, await runWithoutTools(deps.run, job)));
}
