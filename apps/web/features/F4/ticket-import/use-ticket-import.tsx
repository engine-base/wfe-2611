"use client";
// 一覧・グループの一覧の「CSV で取り込む」（K-2067・D-219）。list-page.tsx は、返す物を道具の帯と画面の終わりに置くだけ。
//   1 段目は画面の中で CSV を行と列に分ける（口を呼ばない・ファイルは送らない）。2 段目の「中身を確かめる」で createTicketImport（下見）を 1 回、
//   3 段目の「N 件を取り込む」で commitTicketImport を 1 回。確定の答えが届かなければ、同じ取り込みをもう一度確定する（口は前の結果を返す）。
//   押せるのは書けるグループの在る人だけ（グループの一覧では、そのグループに書ける人だけ）。最後の守りは口
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { useListNames } from "@/features/F7/saved/use-list-names";
import { readCsv, type CsvLine } from "@/features/V2/csv-read";
import { call, type CallErr } from "@/lib/api/call";
import { BOARD_KEY, CALENDAR_KEY, GANTT_KEY, TODAY_KEY } from "@/lib/api/master-keys";
import { ONCE } from "@/lib/api/once";
import { SCOPES_KEY, readScopes } from "../create-ticket/ticket-shell";
import {
  CHECK_CUT_TEXT,
  CUT_TEXT,
  csvText,
  isImportAnswer,
  refusalText,
  unreadableText,
  type ImportAnswer,
} from "./answer";
import { autoMap, isBacklog, mappingNames, toLines } from "./columns";
import { TicketImportDialog, type ImportChoice, type ImportFile, type ImportStep } from "./import-dialog";

const SCREEN = "tickets";
/** 道具の帯の入口：押せる時は open・押せない時は訳 */
export interface ImportEntry {
  open?: () => void;
  why?: string;
}
export interface TicketImport {
  entry: ImportEntry;
  dialog: ReactNode;
}
interface Flow {
  step: ImportStep;
  file: (ImportFile & { rows: readonly CsvLine[] }) | null;
  choice: ImportChoice;
  answer: ImportAnswer | null;
  busy: boolean;
  error: string | null;
}
const firstFlow = (scope: string | null): Flow => ({
  step: "file",
  file: null,
  choice: { scope, mapping: autoMap([]), kind: null, assignee: null, due: "", onUnknown: "skip" },
  answer: null,
  busy: false,
  error: null,
});

type Sent = { ok: true; answer: ImportAnswer } | { ok: false; error: string };
const sentOf = (r: { ok: true; data: unknown } | CallErr): Sent => {
  if (!r.ok) return { ok: false, error: refusalText(r) };
  return isImportAnswer(r.data) ? { ok: true, answer: r.data } : { ok: false, error: unreadableText() };
};

async function sendCheck(file: NonNullable<Flow["file"]>, c: ImportChoice): Promise<Sent> {
  const body = {
    scope_id: c.scope,
    file_name: file.name,
    source: file.backlog ? "backlog" : "generic",
    mapping: mappingNames(file.columns, c.mapping),
    defaults: {
      ...(c.kind ? { kind_id: c.kind } : {}),
      ...(c.assignee ? { assignee_member_id: c.assignee } : {}),
      ...(c.due ? { due_on: c.due } : {}),
    },
    on_unknown: c.onUnknown,
    rows: toLines(file.rows, c.mapping),
  };
  try {
    return sentOf(await call("createTicketImport", { body: body as never, screenId: SCREEN }));
  } catch {
    return { ok: false, error: CHECK_CUT_TEXT }; // 網が切れた
  }
}
async function sendCommit(id: string): Promise<Sent> {
  try {
    return sentOf(await call("commitTicketImport", { params: { id }, screenId: SCREEN }));
  } catch {
    return { ok: false, error: CUT_TEXT }; // 網が切れた（入ったかは分からない・押し直してよい）
  }
}

export function useTicketImport({
  enabled,
  scopeId,
  refresh,
}: {
  /** 一覧・グループの一覧か */
  enabled: boolean;
  /** グループの一覧のグループ（絞っていなければ null） */
  scopeId: string | null;
  refresh: () => void;
}): TicketImport {
  const qc = useQueryClient();
  // 外枠と同じ問い合わせ（口を増やさない）
  const shell = useQuery({ queryKey: SCOPES_KEY, queryFn: () => readScopes(SCREEN), enabled, ...ONCE });
  const { people, kinds } = useListNames(enabled);
  const [flow, setFlow] = useState<Flow | null>(null);
  const sending = useRef(false);

  const writable = shell.data?.writable ?? [];
  const scopes = (shell.data?.rows ?? []).filter((s) => writable.includes(s.id));
  const can = scopeId === null ? scopes.length > 0 : writable.includes(scopeId);

  const patch = (next: Partial<Flow>) => setFlow((old) => (old ? { ...old, ...next } : old));
  const onFile = async (file: File): Promise<void> => {
    try {
      const r = readCsv(new Uint8Array(await file.arrayBuffer()), file.name, null);
      if (!r.ok) return patch({ file: null, error: csvText(r.reason) });
      const backlog = isBacklog(r.columns);
      const read = { name: file.name, columns: r.columns, rows: r.rows, lines: r.rows.length, backlog };
      setFlow((old) => {
        if (!old) return old;
        const choice = { ...old.choice, mapping: autoMap(r.columns), onUnknown: backlog ? "default" : "skip" } as const;
        return { ...old, file: read, choice, error: null };
      });
    } catch {
      patch({ file: null, error: csvText("notCsv") });
    }
  };
  /** 口を 1 回呼ぶ（待つ間の 2 回目の押しは ref で止める） */
  const send = async (go: () => Promise<Sent>, step: ImportStep, after?: () => void): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    patch({ busy: true, error: null });
    const r = await go();
    sending.current = false;
    if (!r.ok) return patch({ busy: false, error: r.error });
    patch({ busy: false, step, answer: r.answer });
    after?.();
  };
  const onImported = () => {
    refresh();
    // ほかの見え方の手元の答えは古くなったので、次に開いたときに読み直す
    for (const queryKey of [BOARD_KEY, CALENDAR_KEY, GANTT_KEY, TODAY_KEY]) void qc.invalidateQueries({ queryKey });
  };
  const onNext = (now: Flow) => {
    const { file, answer, choice } = now;
    if (now.step === "file" && file) patch({ step: "map", error: null });
    if (now.step === "map" && file) void send(() => sendCheck(file, choice), "check");
    if (now.step === "check" && answer) void send(() => sendCommit(answer.id), "done", onImported);
  };

  const start = () => setFlow(firstFlow(scopeId ?? (scopes.length === 1 ? scopes[0]!.id : null)));
  const why = shell.isSuccess ? "チケットを足せるグループがありません" : "グループを読んでいます";
  return {
    entry: enabled && can ? { open: start } : { why },
    dialog: flow ? (
      <TicketImportDialog
        step={flow.step}
        file={flow.file}
        choice={flow.choice}
        scopes={scopes}
        kinds={kinds}
        people={people}
        answer={flow.answer}
        busy={flow.busy}
        error={flow.error}
        onFile={(f) => void onFile(f)}
        onChoice={(next) => setFlow((old) => (old ? { ...old, choice: { ...old.choice, ...next } } : old))}
        onBack={() => patch({ step: flow.step === "check" ? "map" : "file", error: null })}
        onNext={() => onNext(flow)}
        onClose={() => setFlow(null)}
      />
    ) : null,
  };
}
