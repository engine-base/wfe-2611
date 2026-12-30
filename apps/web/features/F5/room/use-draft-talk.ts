"use client";
// 作る画面の右の AI との会話の読みと書き（K-767）。
//   最初の一言のときだけ startDraftConversation（体なし）で始め、sendDraftMessage（体 { text, draft, edited }）で言う。
//   draft はその時の欄の中身、edited は「前に AI に渡した中身から、人が直した欄」（draft-words の editedOf）。
//   二度押しでも始める口・言う口は 1 回ずつ（描き直しを待たずに ref で止める）。201 で書く欄を空にし、会話を読み直す。
//   断り（正本の番号）：E-TALK-060＝PC がまだ（書けない）・E-TALK-062＝作る権限が無い（書けない）・E-TALK-061＝作る画面の会話でない
//   （［新しく話す］で次の一言から始め直す）・E-TALK-012＝書く欄の注（書けるまま）・ほか（503 など）＝答えを返せなかった帯。
//   どの断りでも、書いた言葉は書く欄に残す（吹き出しにはしない）。左の欄の中身には触らない。
//   流れは K-762 の talk-stream（会話ごとに 1 本）。字の行は K-762 の talk-words の toEntries（「見たもの」を読まない・D-153.34）。
//   作る画面の道 how=ai（作り方「AI と話して作る」）の出し入れも、ここの 1 か所（作る面の頭と本体が同じ値を読む）
//   AI の案の行（proposal が在る行・K-775）は、会話の並びのその場所に案のカードの行（kind proposal）として入れる（K-777）。
//   使った結果（欄に入りました・使っていません）はカードを置く側（create-talk-aside）が持つ。
//   案を欄に入れたら rebase で、入れた欄の「前に AI に渡した中身」を案の中身に替える（案のままの欄は edited に入れない・K-777）
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ConversationView, MessageView, Ops } from "@kaname/contracts";
import { call, type CallErr } from "@/lib/api/call";
import { STOP_FAILED, catalogText, editedOf, passedText, type DraftNow } from "./draft-words";
import { itemsOf, type ProposalInput } from "./proposal-apply";
import type { ComposerMode, Entry } from "./talk";
import { pageHidden } from "./page-visible";
import { keepWords, quotaHref, takeWords } from "./quota-stop";
import { openTalkStream } from "./talk-stream";
import { POLL_MS, reached } from "./use-talk";
import { jstDay, leftAfter, toEntries, type MessageView as TalkMessage, type WorkView } from "./talk-words";

const SCREEN = "tickets";

/** 書く欄の上に出す断り */
export type TalkBlock =
  | { kind: "failed" }
  /** 付けた資料が断られた（種類・大きさ・期限切れ・K-2066）。訳は口の字 */
  | { kind: "file"; text: string }
  | { kind: "note"; text: string }
  | { kind: "no-pc" }
  | { kind: "locked"; text: string }
  | { kind: "gone"; text: string };

/** 作った後に会話を移した結果 */
export type AdoptResult = { kind: "none" } | { kind: "ok"; conversationId: string } | { kind: "failed" };

export interface DraftTalk {
  entries: readonly Entry[];
  text: string;
  setText: (t: string) => void;
  mode: ComposerMode;
  stopping: boolean;
  block: TalkBlock | null;
  /** 言葉を言う（空・空白だけは言わない）。picked＝欄の字でなく、例か「もう一度」の言葉（書きかけの字には触らない）・files＝付けた資料の id（K-2066）。答えは送れたか */
  send: (words: string, now: DraftNow, opt?: { picked?: boolean; files?: readonly string[] }) => Promise<boolean>;
  /** 会話を読み直せなかった（前に読めた会話は出したまま） */
  stale: boolean;
  reread: () => void;
  stop: () => Promise<void>;
  /** E-TALK-061 の後：次の一言で新しく始める */
  restart: () => void;
  /** 作る口の 201 の後に 1 回。会話が無ければ口を呼ばない */
  adopt: (ticketId: string) => Promise<AdoptResult>;
  /** 前に AI に渡した中身を、渡した欄だけ替える（AI の案を欄に入れたとき・K-777。edited に入れないため）。まだ何も渡していなければ何もしない */
  rebase: (patch: Partial<DraftNow>) => void;
  /** AI と話した（言う口が 201 を返した）。作る面の書きかけの印（K-1471）。始める口だけ・断りでは偽のまま */
  started: boolean;
  /** 会話を始める前に戻す（会話の id・並び・started を捨てる。道 how=ai は替えない・K-1471 の複製の［移る］） */
  reset: () => void;
}

/** 資料を付けて送った時は、番号の字が在れば出す（付け直せば送れる訳が分かる） */
function blockOf(r: CallErr, withFiles = false): TalkBlock {
  const text = catalogText(r.code);
  if (r.code === "E-TALK-060") return { kind: "no-pc" };
  if (r.code === "E-TALK-062") return { kind: "locked", text: text ?? "" };
  if (r.code === "E-TALK-061") return { kind: "gone", text: text ?? "" };
  if (r.code === "E-TALK-012" && text) return { kind: "note", text };
  if (withFiles && r.status >= 400 && r.status < 500) {
    const why = text ?? r.message;
    if (why) return { kind: "file", text: why };
  }
  return { kind: "failed" };
}

const isWorking = (v: ConversationView | null): boolean => Boolean(v && (v.running_job_id || v.work));
const isStopping = (v: ConversationView | null): boolean =>
  Boolean(v?.work && (v.work as Record<string, unknown>)["stopping"]);

/** 案の行の中身（K-775 の proposal）を、字の欄だけの形に（形の違う物は捨てる・字は書かれたとおり） */
function proposalInput(raw: unknown): ProposalInput | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const out: { title?: string; body?: string; checks?: string[] } = {};
  if (typeof o["title"] === "string") out.title = o["title"];
  if (typeof o["body"] === "string") out.body = o["body"];
  if (Array.isArray(o["checks"])) out.checks = o["checks"].filter((c): c is string => typeof c === "string");
  return itemsOf(out).length ? out : null;
}

/** 案のカードの行（使った結果はまだ持たない＝まだ欄に入っていない形） */
function proposalEntry(m: MessageView, i: number, input: ProposalInput): Entry {
  return {
    kind: "proposal",
    proposal: { id: m.id || `p${i}`, input, mode: "open", items: itemsOf(input) },
  };
}

/** 会話の答えを行に。人の言葉の上に「…（直した）を AI に渡しました」を足し、案の行はその場所にカードとして入れる */
function entriesOf(v: ConversationView | null): Entry[] {
  if (!v) return [];
  const msgs = (v.messages ?? []) as unknown as MessageView[];
  const passed = new Map(msgs.map((m) => [m.id ?? "", passedText(m.passed)] as const));
  const work = (v.work ?? null) as unknown as WorkView | null;
  const base = toEntries(msgs as unknown as TalkMessage[], work, jstDay(new Date().toISOString())).map((e: Entry) => {
    if (e.kind !== "msg") return e;
    const p = passed.get(e.msg.id);
    return p ? { ...e, msg: { ...e.msg, passed: p } } : e;
  });
  // 案の行は、その前のふつうの行の後ろに（前にふつうの行が無ければ頭に）。作業中の行は最後のまま
  const after = new Map<string, Entry[]>();
  const head: Entry[] = [];
  let last: string | null = null;
  msgs.forEach((m, i) => {
    const input = m.proposal ? proposalInput(m.proposal) : null;
    if (!m.proposal) {
      last = m.id ?? null;
      return;
    }
    if (!input) return;
    const e = proposalEntry(m, i, input);
    if (last === null) head.push(e);
    else after.set(last, [...(after.get(last) ?? []), e]);
  });
  const out: Entry[] = [...head];
  for (const e of base) {
    out.push(e);
    if (e.kind === "msg") out.push(...(after.get(e.msg.id) ?? []));
  }
  return out;
}

/** 運営の AI の枠切れで移る前に、書いた字を残す所の名前（K-2042） */
const KEPT_AT = "create";

export interface DraftTalkOptions {
  noPc?: boolean;
  /** 運営の AI の枠切れ：使う AI を選ぶ画面へ移る（作る面が欄の書きかけを下書きに残してから移す）。書いた字はここで残してある */
  onQuota?: (href: string) => void;
}

export function useDraftTalk({ noPc = false, onQuota }: DraftTalkOptions = {}): DraftTalk {
  const [convId, setConvId] = useState<string | null>(null);
  const [view, setView] = useState<ConversationView | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [stopAsked, setStopAsked] = useState(false);
  const [block, setBlock] = useState<TalkBlock | null>(null);
  const [started, setStarted] = useState(false);
  const [stale, setStale] = useState(false);
  const idRef = useRef<string | null>(null);
  const busy = useRef(false);
  /** 最後に読んだ会話（流れが「答えを受けている最中か」を今の値で見る・K-1671） */
  const viewRef = useRef<ConversationView | null>(null);
  const prev = useRef<DraftNow | null>(null);
  const quota = useRef(onQuota);
  quota.current = onQuota;
  useEffect(() => {
    const kept = takeWords(KEPT_AT);
    if (kept) setText((cur) => cur || kept);
  }, []);

  /** 読みの順番。先に頼んだ読みの答えが、後に頼んだ読みより遅く届いても、新しい会話を古い会話で上書きしない */
  const asked = useRef(0);
  const applied = useRef(0);
  const read = useCallback(async (id: string) => {
    const turn = ++asked.current;
    const r = await call("getConversation", { params: { id }, screenId: SCREEN }).catch(() => null);
    if (idRef.current !== id || turn < applied.current) return;
    applied.current = turn;
    setStale(!r?.ok);
    if (!r?.ok) return;
    viewRef.current = r.data;
    setView(r.data);
  }, []);

  // 流れ：開いている会話ごとに 1 本（最初の ready では読み直さない・2 回目からの ready と change は onRefresh・K-762 の talk-stream の形）
  //   流れが使えない間（503・落ちた）は、部屋の会話（room-talk の useConv）と同じく、作業中だけ POLL_MS ごとに見に行く（G-16・DATABASE_LISTEN_URL が空のとき）
  const [poll, setPoll] = useState(false);
  useEffect(() => {
    if (!convId) return;
    setPoll(false);
    return openTalkStream(convId, {
      onRefresh: () => void read(convId),
      onDown: (woke) => {
        setPoll(true);
        if (!woke) void read(convId); // 見えて開き直した流れなら、すぐ後の onRefresh が読む
      },
      onLive: () => setPoll(false),
      onSignedOut: () => undefined,
      busy: () => busy.current || isWorking(viewRef.current),
    });
  }, [convId, read]);
  const working = isWorking(view);
  // 言った後の読みが落ちた・まだ 1 回も読めていない間は、作業中かどうかが分からない。流れに関わらず、読めるまで見に行く（K-2072）
  const unread = stale || (started && view === null);
  useEffect(() => {
    if (!convId || !(unread || (poll && working))) return;
    // 隠れている間は見に行かない（見えたら流れの側が 1 回読む・K-1671）
    const t = window.setInterval(() => {
      if (!pageHidden()) void read(convId);
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [convId, unread, poll, working, read]);

  const reread = useCallback(() => {
    if (idRef.current) void read(idRef.current);
  }, [read]);

  const send = useCallback(
    async (
      words: string,
      now: DraftNow,
      { picked = false, files = [] }: { picked?: boolean; files?: readonly string[] } = {},
    ): Promise<boolean> => {
      if (busy.current || words.trim() === "") return false;
      if (noPc || block?.kind === "no-pc" || block?.kind === "locked") return false;
      busy.current = true;
      setSending(true);
      setBlock(null);
      // 断られた言葉は欄に残す（例・もう一度を押した時は、欄が空ならその字を入れる）
      const refuse = (b: TalkBlock) => {
        setText((cur) => cur || words);
        setBlock(b);
        return false;
      };
      try {
        let id = idRef.current;
        if (!id) {
          const s = await reached(call("startDraftConversation", { body: {}, screenId: SCREEN }));
          if (!s.ok) return refuse(blockOf(s));
          id = String(s.data.id ?? "");
          idRef.current = id;
          setConvId(id);
        }
        const r = await reached(
          call("sendDraftMessage", {
            params: { id },
            body: {
              text: words,
              draft: { ...now },
              edited: editedOf(prev.current, now),
              ...(files.length ? { attachment_ids: files } : {}),
            } as unknown as Ops["sendDraftMessage"]["body"],
            screenId: SCREEN,
          }),
        );
        if (!r.ok) {
          const moveTo = quota.current ? quotaHref(r) : null;
          if (!moveTo) return refuse(blockOf(r, files.length > 0));
          keepWords(KEPT_AT, words);
          setText((cur) => cur || words);
          quota.current?.(moveTo);
          return false;
        }
        prev.current = now;
        setStarted(true);
        if (!picked) setText((cur) => leftAfter(cur, words));
        setStopAsked(false);
        await read(id);
        return true;
      } finally {
        busy.current = false;
        setSending(false);
      }
    },
    [block, noPc, read],
  );

  const stop = useCallback(async () => {
    const id = idRef.current;
    if (!id) return;
    setStopAsked(true);
    const r = await reached(call("stopConversation", { params: { id }, body: {}, screenId: SCREEN }));
    // 止められなかった時は［止める］をまた押せる形に戻す（409＝もう終わっていた時は、読み直した会話が出す）
    if (!r.ok) {
      setStopAsked(false);
      if (r.status !== 401 && r.status !== 409) setBlock({ kind: "note", text: STOP_FAILED });
    }
    await read(id);
  }, [read]);

  const restart = useCallback(() => {
    idRef.current = null;
    prev.current = null;
    viewRef.current = null;
    setConvId(null);
    setView(null);
    setBlock(null);
    setStale(false);
  }, []);

  const reset = useCallback(() => {
    idRef.current = null;
    prev.current = null;
    viewRef.current = null;
    setConvId(null);
    setView(null);
    setBlock(null);
    setText("");
    setStale(false);
    setStopAsked(false);
    setStarted(false);
  }, []);

  const adopt = useCallback(async (ticketId: string): Promise<AdoptResult> => {
    const id = idRef.current;
    if (!id) return { kind: "none" };
    const r = await call("adoptDraftConversation", {
      params: { id },
      body: { ticket_id: ticketId },
      screenId: SCREEN,
    }).catch(() => null);
    if (!r?.ok) return { kind: "failed" };
    return { kind: "ok", conversationId: String((r.data as { conversation_id?: string }).conversation_id ?? "") };
  }, []);

  const rebase = useCallback((patch: Partial<DraftNow>) => {
    if (prev.current) prev.current = { ...prev.current, ...patch };
  }, []);

  const entries = useMemo(() => entriesOf(view), [view]);
  const off = noPc || block?.kind === "no-pc" || block?.kind === "locked";
  const mode: ComposerMode = off ? "no-pc" : sending ? "sending" : isWorking(view) ? "working" : "idle";
  return {
    entries,
    text,
    setText,
    mode,
    stopping: stopAsked || isStopping(view),
    block,
    send,
    stale,
    reread,
    stop,
    restart,
    adopt,
    rebase,
    started,
    reset,
  };
}

// ---- 作る画面の道 how=ai（作り方「AI と話して作る」） ----
const HOW_EVENT = "kaname:create-how";
export const readHow = (): boolean =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("how") === "ai";
const subHow = (cb: () => void): (() => void) => {
  window.addEventListener(HOW_EVENT, cb);
  window.addEventListener("popstate", cb);
  return () => {
    window.removeEventListener(HOW_EVENT, cb);
    window.removeEventListener("popstate", cb);
  };
};

/** 道に how=ai を付ける／外す（ほかの印 new=1 などはそのまま） */
export function setHowAi(on: boolean): void {
  const u = new URL(window.location.href);
  if (on) u.searchParams.set("how", "ai");
  else u.searchParams.delete("how");
  // Next が道を持つ印（__NA）は外して渡す：印つきの replaceState は Next が道の記録を直さず、後の描き直しで how が消える
  window.history.replaceState({ ...window.history.state, __NA: undefined, _N: undefined }, "", u);
  window.dispatchEvent(new Event(HOW_EVENT));
}

/** 作る画面の会話を開き、書く欄に頼む文を入れて焦点を置く（K-1969）。書きかけは消さない・送るのは本人 */
export function askInDraftTalk(talk: Pick<DraftTalk, "text" | "setText">, ask: string): void {
  setHowAi(true);
  talk.setText(talk.text.trim() === "" ? ask : `${talk.text}\n\n${ask}`);
  focusComposer();
}

/** 書く欄が描かれるまで待つ描画のコマ数（パネルが開いてから中に出る） */
const FOCUS_FRAMES = 30;
function focusComposer(left = FOCUS_FRAMES): void {
  requestAnimationFrame(() => {
    const box = document.querySelector<HTMLTextAreaElement>('section[aria-label="AI との会話"] textarea');
    if (box) box.focus();
    else if (left > 0) focusComposer(left - 1);
  });
}

export function useHowAi(): boolean {
  return useSyncExternalStore(subHow, readHow, () => false);
}
