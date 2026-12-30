"use client";
// 自分の AI との会話 1 本の動き（K-762 の room-talk から K-2062 で分けた）。「話す」の画面・スレッドの頁・右のパネルが同じこれを使う。
//   流れ（talk-stream.ts）は開いている会話ごとに 1 本。流れが使えない間は、作業中の間だけ 5 秒ごとに見に行く（use-talk.ts の useConv）。
//   active が偽（右のパネルを閉じている）間は、読まない・流れも開かない。開き直した時に 1 回読み直す
//   運営の AI の枠切れ（E-LIM-004・K-2042）は、書いた字を残してから、使う AI を選ぶ画面へ移す（quota-stop.ts・送った時の 1 回だけ）
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Callout, errorText } from "@/components/k";
import type { TalkNotice as TalkNoticeRow, TalkTools } from "@/components/k/talk";
import { openFileFrom } from "@/components/ai/open-file";
import type { CallErr } from "@/lib/api/call";
import { attachTool } from "@/lib/attachments";
import { PcNone } from "./overview";
import { TalkNotice, type ComposerMode, type ConvItem, type Entry } from "./talk";
import {
  aiTool,
  rereadFailed,
  rereadNotice,
  roomView,
  type RoomRead,
  type RoomTalkInput,
  type SeeingMark,
} from "./talk-port";
import { openTalkStream } from "./talk-stream";
import {
  leftAfter,
  stopNotice,
  toEntries,
  type ConversationRow,
  type ConversationView,
  type MessageView,
} from "./talk-words";
import { useAiChoice } from "./use-ai-choice";
import { useKeptText } from "./talk-keep";
import { keepWords, quotaHref, takeWords } from "./quota-stop";
import { pcMissing, type CloneMe } from "./use-clone";
import {
  CONVS_KEY,
  SCREEN,
  TalkError,
  convKey,
  useConv,
  useOlder,
  useSay,
  useStop,
  type SayResult,
  type Seeing,
} from "./use-talk";

const BRIDGE_HREF = "/setup/bridge";
const DOWN = "E-PAGE-003";

/** 会話の形を差し替える口（渡さなければ今までどおり。K-2015：/ai/thread がスレッドの形を渡す） */
export interface TalkShape {
  convs?: (items: readonly ConvItem[]) => readonly ConvItem[];
  entries?: (entries: readonly Entry[]) => readonly Entry[];
  say?: { run: (text: string, files: readonly string[]) => Promise<SayResult>; pending: boolean };
  /** 言う口の断りの字（字を返した時だけ、題なしの赤い箱で出す。null なら今までの出し分け） */
  sayText?: (e: CallErr) => string | null;
  placeholder?: string;
  /** 帯の並びの先頭に足す物 */
  notice?: ReactNode;
  /** 書く欄を閉じる時の案内（PC の案内・作業中が先） */
  off?: string;
}
/** 付ける・開く（K-2066）。決まりは選んだ時に口から読む */
const ATTACH = attachTool(SCREEN);
const OPEN_FILE = openFileFrom(SCREEN);
const NO_SHAPE: TalkShape = {};
const noShape = (): TalkShape => NO_SHAPE;
const catalogCode = (code: string): string => (code in CATALOG ? code : DOWN);

/** 言う口の断りの出し分け（K-758 の E-TALK-010〜012・ほかは帯） */
type SayNotice =
  { kind: "pc" } | { kind: "note"; code: string } | { kind: "down"; code: string } | { kind: "text"; text: string };
function sayNoticeOf(e: CallErr): SayNotice | null {
  if (e.status === 401) return null; // 入り直しは call が送る
  if (e.code === "E-TALK-010") return { kind: "pc" };
  if (e.status === 409 && (e.code === "E-TALK-011" || e.code === "E-TALK-012")) return { kind: "note", code: e.code };
  return { kind: "down", code: catalogCode(e.code) };
}

function CatalogNotice({ code, title }: { code: string; title?: string }) {
  const t = errorText(code);
  return (
    <TalkNotice tone="danger" title={title ?? t.title}>
      {title ? t.entry.message : t.body}
    </TalkNotice>
  );
}

const swapNotice = (onPick: () => void): TalkNoticeRow => ({
  id: "swap",
  tone: "info",
  text: "ChatGPT に替えると、PC が無くても話せます",
  act: { label: "ChatGPT で話す", onClick: onPick },
});

export interface RoomTalkOptions {
  /** 開いている会話（無ければ null） */
  openId: string | null;
  /** これから新しく始める会話か */
  isNew: boolean;
  pc: CloneMe["pc"] | undefined;
  today: string;
  rows?: readonly ConversationRow[];
  useShape?:
    ((view: ConversationView | undefined, hasMore: boolean, rows: readonly ConversationRow[]) => TalkShape) | undefined;
  /** 書きかけを置く所の名前（同じ名前どうしで同じ書きかけ） */
  keptAt: string;
  /** 読む・流れを開く（既定 true） */
  active?: boolean;
  /** 話す時に添える「見ている物」。× で外して送った時は渡さない */
  seeing?: Seeing | null;
  onCreated: (id: string) => void;
  onNew: () => void;
}

const NO_ROWS: readonly ConversationRow[] = [];

export function useRoomTalk({
  openId,
  isNew,
  pc,
  today,
  rows = NO_ROWS,
  useShape = noShape,
  keptAt,
  active = true,
  seeing = null,
  onCreated,
  onNew,
}: RoomTalkOptions) {
  const router = useRouter();
  const qc = useQueryClient();
  const [text, setText] = useKeptText(keptAt);
  const [poll, setPoll] = useState(false);
  const conv = useConv(openId, poll, active);
  const view = conv.data;
  const older = useOlder(openId);
  const hasMore = older.more ?? view?.has_more ?? false;
  const shape = useShape(view, hasMore, rows);

  // 読み直しをまとめる：読み直し中に来た分は 1 回だけ後ろに積む
  const refetch = useRef(conv.refetch);
  refetch.current = conv.refetch;
  // 読んでいる最中に来た知らせは、その読みに相乗りすると変わる前の答えのまま終わる。読み終えた後にもう 1 回読む（K762-UI-013）
  //   読み中かは、描いた時の値（isFetching）ではなく、呼んだ瞬間の読みの箱の状態で見る。読み終えてから描き直すまでの間に
  //   知らせが来ると、描いた時の値は「読み中」のままで、読み終えた後に 2 回読んでしまう
  const convId = useRef(openId);
  convId.current = openId;
  const inflight = useRef(false);
  const again = useRef(false);
  const reread = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      do {
        again.current = false;
        const id = convId.current;
        const joined = id !== null && qc.isFetching({ queryKey: convKey(id), exact: true }) > 0;
        await refetch.current({ cancelRefetch: false });
        if (joined) await refetch.current({ cancelRefetch: false });
      } while (again.current);
    } finally {
      inflight.current = false;
    }
  }, [qc]);

  // 送っている・送った後の答えをまだ読めていない・AI が作業中：この間は画面が隠れても流れを切らない（K-1671）
  const sending = useRef(false);
  const asked = useRef(false);
  const answering = useRef<() => boolean>(() => false);
  answering.current = () => sending.current || asked.current || Boolean(view?.work) || Boolean(view?.running_job_id);
  useEffect(() => {
    if (view || conv.isError) asked.current = false;
  }, [view, conv.isError]);

  // 流れは会話ごとに 1 本。StrictMode の付け外しで 2 本開かないよう、次の番に開く
  useEffect(() => {
    if (!openId || !active) return;
    setPoll(false);
    let close: (() => void) | null = null;
    const t = setTimeout(() => {
      close = openTalkStream(openId, {
        onRefresh: () => void reread(),
        onDown: () => setPoll(true),
        onLive: () => setPoll(false),
        onSignedOut: () =>
          window.location.assign(
            `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
          ),
        busy: () => answering.current(),
      });
    }, 0);
    return () => {
      clearTimeout(t);
      close?.();
    };
  }, [openId, reread, active]);

  // 運営の AI の枠切れで移る前に残した字を、戻って来た時に 1 回だけ欄へ戻す（K-2042）
  useEffect(() => {
    const kept = takeWords(keptAt);
    if (kept) setText((cur) => cur || kept);
  }, [keptAt, setText]);
  const [sayNote, setSayNote] = useState<SayNotice | null>(null);
  const [stopCode, setStopCode] = useState<string | null>(null);
  useEffect(() => {
    setSayNote(null);
    setStopCode(null);
  }, [openId, isNew]);
  const say = useSay();
  const ai = useAiChoice();
  // ChatGPT は Kaname のサーバーの側で動く（PC は要らない）。渡された形（チケットの会話など）では選ばせない
  const viaServer = !shape.say && ai.value === "chatgpt";
  const stop = useStop();
  const sayPending = say.isPending || Boolean(shape.say?.pending);

  // 二度押しの守り：isPending は次の描き直しまで偽のままなので、同じ瞬間の 2 回目は印（ref）で止める（K762-UI-008）
  //   pick：始める前の例か、返事の「もう一度」の言葉。欄の字ではなくその言葉を言い、書きかけの字には触らない
  //   答えは送れたか（断られた時は、付けた資料が欄に戻る・K-2066）。言葉だけの例・もう一度には、欄の資料を付けない
  const send = async (pick: string | undefined, extra: SeeingMark | undefined): Promise<boolean> => {
    const words = pick ?? text;
    const files = pick === undefined ? (extra?.files ?? []).map((f) => f.id) : [];
    if (sending.current || sayPending || words.trim() === "") return false;
    sending.current = true;
    const run = shape.say
      ? shape.say.run(words, files)
      : say.mutateAsync({
          current: isNew ? null : (openId ?? null),
          text: words,
          ...(viaServer ? { provider: "chatgpt" as const } : {}),
          ...(seeing && extra?.seeing ? { seeing } : {}),
          ...(files.length ? { files } : {}),
        });
    const r = await run.finally(() => {
      sending.current = false;
    });
    if (!r.ok) {
      const moveTo = quotaHref(r.err);
      if (moveTo) {
        keepWords(keptAt, words);
        router.push(moveTo as Route);
        return false;
      }
      // 例・もう一度を押して断られた時は、欄が空ならその字を入れて送り直せるようにする
      setText((cur) => cur || words);
      const refused = shape.sayText?.(r.err) ?? null;
      setSayNote(refused !== null ? { kind: "text", text: refused } : sayNoticeOf(r.err));
      return false;
    }
    asked.current = true;
    setSayNote(null);
    if (pick === undefined) setText((cur) => leftAfter(cur, words));
    // 一覧は kinds つきの鍵も同じ頭なので、頭で当てて読み直す
    void qc.invalidateQueries({ queryKey: CONVS_KEY });
    if (r.created) onCreated(r.id);
    else
      void qc.refetchQueries({ queryKey: convKey(r.id), exact: true }).finally(() => {
        asked.current = false;
      });
    return true;
  };

  const work = view?.work ?? null;
  const stopping = Boolean(work?.stopping) || stop.isPending;
  const doStop = async () => {
    if (!openId || stopping) return;
    const r = await stop.mutateAsync(openId);
    setStopCode(r.ok || r.status === 401 ? null : catalogCode(r.code));
    void reread();
  };

  const stopped = view ? stopNotice(view.stopped, pc) : null;
  const noPc = !viaServer && pcMissing(pc);
  const pcOff = noPc || (!viaServer && Boolean(stopped?.off));
  // 渡された形が書く欄を閉じる（PC の案内・作業中の［止める］が先）
  const shapeOff = !pcOff && !work && shape.off !== undefined ? shape.off : null;
  const mode: ComposerMode = pcOff
    ? "no-pc"
    : work
      ? "working"
      : shapeOff !== null
        ? "no-pc"
        : sayPending
          ? "sending"
          : "idle";

  const notices: ReactNode[] = [];
  if (shape.notice) notices.push(<Fragment key="shape">{shape.notice}</Fragment>);
  if (noPc || sayNote?.kind === "pc") notices.push(<PcNone key="pc" href={BRIDGE_HREF} />);
  if (sayNote?.kind === "note") notices.push(<CatalogNotice key="say" code={sayNote.code} />);
  if (sayNote?.kind === "down") notices.push(<CatalogNotice key="say" code={sayNote.code} title="送れませんでした" />);
  if (sayNote?.kind === "text")
    notices.push(
      <Callout key="say" tone="danger">
        {sayNote.text}
      </Callout>,
    );
  if (stopCode) notices.push(<CatalogNotice key="stop" code={stopCode} />);
  if (stopped && !work)
    notices.push(
      <TalkNotice key="stopped" tone={stopped.tone} title={stopped.title}>
        {stopped.text}
      </TalkNotice>,
    );

  const err = conv.error instanceof TalkError ? conv.error : null;
  const read: RoomRead = {
    pending: openId !== null && conv.isPending,
    status: openId !== null && conv.isError ? (err?.status ?? 0) : null,
    has: view !== undefined,
    gone: "この会話はありません",
    onRetry: () => void conv.refetch(),
    onNew,
  };

  const ids = new Set(view?.messages.map((m) => m.id));
  const messages: MessageView[] = [...older.rows.filter((m) => !ids.has(m.id)), ...(view?.messages ?? [])];
  const olderPort =
    view && hasMore
      ? { more: true, busy: older.busy, failed: older.failed, onLoad: () => void older.load(messages[0]) }
      : undefined;
  const aiPick = shape.say ? undefined : aiTool(ai);
  // PC が使えなくても ChatGPT なら話せる。狭い幅では AI の選びが「＋」の中に入るので、ここにも道を出す
  const canSwap = aiPick !== undefined && !viaServer && (pcOff || sayNote?.kind === "pc");
  const portNotices = [
    ...(canSwap ? [swapNotice(() => ai.pick("chatgpt"))] : []),
    ...(rereadFailed(read) ? [rereadNotice(read.onRetry)] : []),
  ];

  const tools: TalkTools = { attach: ATTACH, ...(aiPick ? { model: aiPick } : {}) };
  const input: RoomTalkInput = {
    entries: view ? (shape.entries?.(toEntries(messages, work, today)) ?? toEntries(messages, work, today)) : [],
    text,
    mode,
    offPlaceholder: shapeOff ?? (stopped?.off ? "PC を開くと話せます" : "PC をつなぐと話せます"),
    onText: setText,
    onSend: (extra) => send(undefined, extra),
    onOpenFile: OPEN_FILE,
    onStarter: (words, extra) => void send(words, extra),
    onStop: () => void doStop(),
    stopping,
    view: roomView(read),
    older: olderPort,
    notices: portNotices,
  };
  return {
    input,
    view,
    shape,
    setText,
    /** 書く欄を閉じるのが PC の都合でない（渡された形が閉じた） */
    shapeOff: shapeOff !== null,
    notice: notices.length ? <>{notices}</> : undefined,
    tools,
  };
}
