"use client";
// 台帳 /records（K-2019）の「リストを取り込む」の小窓の 3 段（ファイル → 入れる台帳 → 下書き）。
//   1 段目：画面の中で CSV を行と列に分ける（口を呼ばない）。2 段目：自分のAI に読ませる（requestLedgerImportDraft → getLedgerImportDraft を
//   2 秒おきに、ready か failed になるか 60 回まで）。3 段目：「台帳に入れる」で importLedgerRecords を 1 回。人が押すまで台帳には入らない
import { useCallback, useRef, useState } from "react";
import { notify } from "@/components/k";
import { setName } from "@/features/V2/records/ledgers";
import { toSets } from "@/features/V2/ledger-def/to-view";
import { isDraft, type DraftA, type LedgerA } from "@/features/V2/records/answer";
import { listReadText, readList } from "@/features/V2/records/list-draft";
import type { ListImportDraft, ListImportProps, ListImportStep } from "@/features/V2/records/list-import";
import { call } from "@/lib/api/call";
import { downText, refusalText } from "./read";

const SCREEN = "records";
const POLL_MS = 2000;
const POLL_MAX = 60;
const FILE_NOTE = "CSV の顧客リストを入れられます（2 MB まで）";
const STOPPED = "AI は止まっています。直ると読ませられます";

interface Picked {
  name: string;
  columns: string[];
  rows: string[][];
  lines: number;
}
interface Now {
  step: ListImportStep;
  target: string;
  file?: Picked;
  error?: string;
  busy: boolean;
  waiting: boolean;
  draft?: DraftA;
}

/** 鍵を落とした写し（exactOptionalPropertyTypes：undefined を入れずに外す） */
function drop<T extends object, K extends keyof T>(o: T, ...keys: K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(o).filter(([k]) => !(keys as PropertyKey[]).includes(k))) as Omit<T, K>;
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const lineText = (m: DraftA["merged"][number]): string =>
  m.lines.map((n, i) => `${n + 1} 行目「${m.titles[i] ?? ""}」`).join("と ");

export interface ListImportApi {
  open: () => void;
  /** 小窓に渡す物（開いていなければ null） */
  dialog: ListImportProps | null;
}

export function useListImport(o: {
  defs: readonly LedgerA[];
  /** いま見ている台帳（入れる台帳の最初の値） */
  ledgerId: string;
  ai: string;
  aiStopped: boolean;
  /** 一度に取り込める行の数（一覧の口の meta.import_max） */
  maxRows: number;
  /** 入れた後（その台帳に替えて一覧を読み直す） */
  onImported: (ledgerId: string) => void;
}): ListImportApi {
  const { defs, ledgerId, ai, aiStopped, maxRows, onImported } = o;
  const [now, setNow] = useState<Now | null>(null);
  /** 開いている小窓の通し番号（閉じた後に届いた答えを捨てる） */
  const run = useRef(0);
  const locked = useRef(false);

  const close = useCallback((): void => {
    run.current++;
    locked.current = false;
    setNow(null);
  }, []);
  const patch = (mine: number, next: Partial<Now>): void => {
    if (mine === run.current) setNow((old) => (old ? { ...old, ...next } : old));
  };

  const onFile = (file: File): void => {
    const mine = run.current;
    void file
      .arrayBuffer()
      .then((buf) => {
        const r = readList(new Uint8Array(buf), file.name, maxRows);
        if (mine !== run.current) return;
        setNow((old) => {
          if (!old) return old;
          const rest = drop(old, "file", "error");
          return r.ok
            ? { ...rest, file: { name: file.name, columns: r.columns, rows: r.rows, lines: r.lines } }
            : { ...rest, error: listReadText(r.reason, maxRows) };
        });
      })
      .catch(() => patch(mine, { error: listReadText("notCsv", maxRows) }));
  };

  /** 自分のAI に読ませる */
  const ask = async (cur: Now): Promise<void> => {
    if (locked.current || !cur.file || aiStopped) return;
    locked.current = true;
    const mine = run.current;
    const failedText = `${ai}が読めませんでした。もう一度お試しください`;
    const end = (next: Partial<Now>): void => {
      if (mine === run.current) locked.current = false;
      patch(mine, { busy: false, waiting: false, ...next });
    };
    setNow((old) => {
      if (!old) return old;
      return { ...drop(old, "error"), busy: true, waiting: true };
    });
    try {
      const body = { ledger_id: cur.target, file_name: cur.file.name, columns: cur.file.columns, rows: cur.file.rows };
      const r = await call("requestLedgerImportDraft", { body: body as never, screenId: SCREEN });
      if (!r.ok) return end({ error: refusalText(r) });
      const made: unknown = r.data;
      if (!isDraft(made)) return end({ error: failedText });
      for (let i = 0; i < POLL_MAX && mine === run.current; i++) {
        if (i > 0) await sleep(POLL_MS);
        const g = await call("getLedgerImportDraft", { params: { id: made.id }, screenId: SCREEN });
        if (!g.ok) return end({ error: refusalText(g) });
        const got: unknown = g.data;
        if (!isDraft(got) || got.state === "failed") return end({ error: failedText });
        if (got.state === "ready" || got.state === "used") return end({ step: "draft", draft: got });
      }
      end({ error: failedText });
    } catch {
      end({ error: downText() }); // 網が切れた
    }
  };

  /** 台帳に入れる */
  const put = async (cur: Now): Promise<void> => {
    if (locked.current || !cur.draft) return;
    locked.current = true;
    const mine = run.current;
    setNow((old) => {
      if (!old) return old;
      return { ...drop(old, "error"), busy: true };
    });
    const target = defs.find((d) => d.id === cur.target);
    try {
      const body = {
        ledger_id: cur.target,
        rows: cur.draft.rows.map((x) => ({ title: x.title })),
        draft_id: cur.draft.id,
      };
      const r = await call("importLedgerRecords", { body: body as never, screenId: SCREEN });
      if (mine !== run.current) return;
      locked.current = false;
      if (!r.ok) return patch(mine, { busy: false, error: refusalText(r) });
      close();
      notify(`台帳「${target?.name ?? ""}」に ${cur.draft.rows.length} 件入れました`, {
        description: `段階は「${target?.stages[0]?.name ?? ""}」です。担当と金額は、1 件ずつ開いて入れます`,
      });
      onImported(cur.target);
    } catch {
      if (mine === run.current) locked.current = false;
      patch(mine, { busy: false, error: downText() });
    }
  };

  if (!now) {
    return {
      open: () => setNow({ step: "file", target: ledgerId, busy: false, waiting: false }),
      dialog: null,
    };
  }
  const target = defs.find((d) => d.id === now.target);
  const d = now.draft;
  const draft: ListImportDraft = {
    ai,
    file: now.file ? `${now.file.name}（${now.file.lines} 行）` : "",
    found: (d?.found ?? []).join("・"),
    rows: (d?.rows ?? []).map((x, i) => ({ id: String(i), title: x.title, note: x.note })),
    merged: (d?.merged ?? []).map((m, i) => ({ id: String(i), into: m.into, lines: lineText(m) })),
    aiNote: d?.ai_note ?? "",
  };
  const targets = toSets(defs).flatMap((s) =>
    s.ledgers.map((l) => ({
      value: l.id,
      label: `${setName(s.group)} › ${l.name}`,
      ...(l.stages.length === 0 ? { disabled: true } : {}),
    })),
  );
  return {
    open: () => undefined,
    dialog: {
      step: now.step,
      picked: now.file !== undefined,
      draft,
      targets,
      target: now.target,
      targetName: target?.name ?? "",
      knowledgeHref: "/knowledge",
      note: FILE_NOTE,
      busy: now.busy,
      ...(now.error ? { error: now.error } : {}),
      ...(now.waiting ? { waiting: `${ai}が読んでいます` } : {}),
      ...(aiStopped ? { readOff: STOPPED } : {}),
      onFile,
      onPick: () => undefined,
      onUnpick: () => undefined,
      onTarget: (id) => setNow({ ...now, target: id }),
      onStep: (step) => {
        if (now.busy) return;
        if (now.step === "target" && step === "draft") return void ask(now);
        setNow({ ...drop(now, "error"), step });
      },
      onClose: close,
      onDone: () => void put(now),
    },
  };
}
