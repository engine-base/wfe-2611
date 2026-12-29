"use client";
// 分身の部屋「話す」の入れ物（K-762・clone-chat・/ai/talk）：道の状態・一覧・会話・書く欄・帯の出し分け。部品は talk.tsx（値で描く）。
//   道の状態（URL as state）：?c=<会話の id>＝開いている会話・?new=1＝新しく話す。どちらも無ければ、PC の幅では一覧のいちばん新しい会話を開いて ?c を付け、
//   スマホ（767 以下）では会話の一覧だけの画面（いちばん新しい会話に選んだ印・?c は付けない）。会話が 1 つも無いときと ?new=1 はスマホでも会話の画面。
//   流れ（talk-stream.ts）は開いている会話ごとに 1 本。流れが使えない間は、作業中の間だけ 5 秒ごとに見に行く（use-talk.ts の useConv）。
//   PC がまだ・閉じて止まった・言う口の断りは書く欄の上に出す。書いた字は断られても欄に残す
//   会話の一覧の星と探すは use-conv-tools.tsx（K-2057）
//   運営の AI の枠切れ（E-LIM-004・K-2042）は、書いた字を残してから、使う AI を選ぶ画面へ移す（quota-stop.ts・送った時の 1 回だけ）
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Callout, errorText } from "@/components/k";
import type { TalkNotice as TalkNoticeRow } from "@/components/k/talk";
import type { CallErr } from "@/lib/api/call";
import { PcNone } from "./overview";
import { useMobileChat } from "./room-pages";
import { roomName } from "./room-words";
import { TalkBody, TalkNotice, type ComposerMode, type ConvItem, type Entry } from "./talk";
import { aiTool, rereadFailed, rereadNotice, roomView, type RoomRead } from "./talk-port";
import { openTalkStream } from "./talk-stream";
import {
  jstDay,
  leftAfter,
  stopNotice,
  toConvItems,
  toEntries,
  type ConversationRow,
  type ConversationView,
  type MessageView,
} from "./talk-words";
import { useAiChoice } from "./use-ai-choice";
import { useConvTools } from "./use-conv-tools";
import { keepWords, quotaHref, takeWords } from "./quota-stop";
import { pcMissing, useCloneMe } from "./use-clone";
import {
  CONVS_KEY,
  TALK_KEY,
  TalkError,
  convKey,
  useConv,
  useConvs,
  useOlder,
  useSay,
  useStop,
  type SayResult,
} from "./use-talk";

const TALK = "/ai/talk";
const BRIDGE_HREF = "/setup/bridge";
const MOBILE = "(max-width: 767px)";
const DOWN = "E-PAGE-003";

/** 会話の形を差し替える口（渡さなければ今までどおり。K-2015：/ai/thread がスレッドの形を渡す） */
export interface TalkShape {
  convs?: (items: readonly ConvItem[]) => readonly ConvItem[];
  entries?: (entries: readonly Entry[]) => readonly Entry[];
  say?: { run: (text: string) => Promise<SayResult>; pending: boolean };
  /** 言う口の断りの字（字を返した時だけ、題なしの赤い箱で出す。null なら今までの出し分け） */
  sayText?: (e: CallErr) => string | null;
  placeholder?: string;
  /** 帯の並びの先頭に足す物 */
  notice?: ReactNode;
  /** 書く欄を閉じる時の案内（PC の案内・作業中が先） */
  off?: string;
}
export interface TalkPort {
  /** 頁の道（既定 /ai/talk） */
  base?: string;
  /** 一覧に並べる会話の種類（口 listConversations の kinds。渡さなければ今までどおり＝ふつうの会話だけ・K-2031） */
  kinds?: string;
  useShape?: (view: ConversationView | undefined, hasMore: boolean, rows: readonly ConversationRow[]) => TalkShape;
}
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

export function RoomTalkPage(port: TalkPort = {}) {
  const sp = useSearchParams();
  const c = sp.get("c");
  const isNew = sp.get("new") === "1";
  const qc = useQueryClient();
  // 会話の読みは自分では読み直さない（staleTime Infinity）。離れている間に終わった答えを拾うため、開いた時に古い印を付けて 1 回読む（K-1671）。
  //   読みが始まる（useEffect）より前に付ける。読み終えると印は消えるので、親と子の 2 か所で使っても読むのは 1 回
  useLayoutEffect(() => {
    void qc.invalidateQueries({ queryKey: TALK_KEY, refetchType: "none" });
  }, [qc]);
  const convs = useConvs(port.kinds);
  const rows = convs.data ?? [];
  // スマホで ?c も ?new も無く、会話が在る（読み中を含む）→ 一覧だけの画面
  const mview = !c && !isNew && (convs.isPending || rows.length > 0) ? "list" : "chat";
  useMobileChat(mview === "chat");
  return <RoomTalk c={c} isNew={isNew} mview={mview} port={port} />;
}

function RoomTalk({
  c,
  isNew,
  mview,
  port,
}: {
  c: string | null;
  isNew: boolean;
  mview: "list" | "chat";
  port: TalkPort;
}) {
  const base = port.base ?? TALK;
  const go = useCallback((q: string): Route => `${base}${q}` as Route, [base]);
  const router = useRouter();
  const qc = useQueryClient();
  const me = useCloneMe();
  const name = roomName(me.isSuccess ? me.data : undefined);
  const pc = me.isSuccess ? me.data.pc : undefined;
  const convs = useConvs(port.kinds);
  const rows = convs.data ?? [];
  const today = jstDay(new Date().toISOString());

  // PC の幅で何も選んでいなければ、いちばん新しい会話を開く（スマホは一覧のまま）
  const newest = rows[0]?.id ?? null;
  useEffect(() => {
    if (c || isNew || !newest || window.matchMedia(MOBILE).matches) return;
    router.replace(go(`?c=${newest}`), { scroll: false });
  }, [c, isNew, newest, router, go]);

  const openId = c;
  const current = c ?? (isNew ? null : newest);
  const [poll, setPoll] = useState(false);
  const conv = useConv(openId, poll);
  const view = conv.data;
  const older = useOlder(openId);
  const hasMore = older.more ?? view?.has_more ?? false;
  const shape = (port.useShape ?? noShape)(view, hasMore, rows);
  const tools = useConvTools({ kinds: port.kinds, rows, view, today, name });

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
    if (!openId) return;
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
  }, [openId, reread]);

  const [text, setText] = useState("");
  // 運営の AI の枠切れで移る前に残した字を、戻って来た時に 1 回だけ欄へ戻す（K-2042）
  const keptAt = `room${base}`;
  useEffect(() => {
    const kept = takeWords(keptAt);
    if (kept) setText((cur) => cur || kept);
  }, [keptAt]);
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
  const send = async (pick?: string) => {
    const words = pick ?? text;
    if (sending.current || sayPending || words.trim() === "") return;
    sending.current = true;
    const run = shape.say
      ? shape.say.run(words)
      : say.mutateAsync({
          current: isNew ? null : (openId ?? null),
          text: words,
          ...(viaServer ? { provider: "chatgpt" as const } : {}),
        });
    const r = await run.finally(() => {
      sending.current = false;
    });
    if (!r.ok) {
      const moveTo = quotaHref(r.err);
      if (moveTo) {
        keepWords(keptAt, words);
        return router.push(moveTo as Route);
      }
      // 例・もう一度を押して断られた時は、欄が空ならその字を入れて送り直せるようにする
      setText((cur) => cur || words);
      const refused = shape.sayText?.(r.err) ?? null;
      return setSayNote(refused !== null ? { kind: "text", text: refused } : sayNoticeOf(r.err));
    }
    asked.current = true;
    setSayNote(null);
    if (pick === undefined) setText((cur) => leftAfter(cur, words));
    // 一覧は kinds つきの鍵も同じ頭なので、頭で当てて読み直す
    void qc.invalidateQueries({ queryKey: CONVS_KEY });
    if (r.created) router.replace(go(`?c=${r.id}`), { scroll: false });
    else
      void qc.refetchQueries({ queryKey: convKey(r.id), exact: true }).finally(() => {
        asked.current = false;
      });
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
  const startNew = () => router.push(go("?new=1"), { scroll: false });
  const read: RoomRead = {
    pending: openId !== null && conv.isPending,
    status: openId !== null && conv.isError ? (err?.status ?? 0) : null,
    has: view !== undefined,
    gone: "この会話はありません",
    onRetry: () => void conv.refetch(),
    onNew: startNew,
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

  return (
    <TalkBody
      name={name}
      convs={shape.convs?.(toConvItems(rows, today, name)) ?? toConvItems(rows, today, name)}
      current={current}
      {...tools}
      entries={view ? (shape.entries?.(toEntries(messages, work, today)) ?? toEntries(messages, work, today)) : []}
      mview={mview}
      threads={port.kinds !== undefined}
      view={roomView(read)}
      older={olderPort}
      notices={portNotices}
      {...(aiPick ? { tools: { model: aiPick } } : {})}
      {...(notices.length ? { notice: <>{notices}</> } : {})}
      {...(shapeOff !== null ? { startNoPc: false } : {})}
      onPick={(id) => router.push(go(`?c=${id}`), { scroll: false })}
      onNew={startNew}
      onBack={() => router.push(go(""), { scroll: false })}
      composer={{
        text,
        mode,
        label: `${name} に話す`,
        ...(shape.placeholder ? { placeholder: shape.placeholder } : {}),
        offPlaceholder: shapeOff ?? (stopped?.off ? "PC を開くと話せます" : "PC をつなぐと話せます"),
        onText: setText,
        onSend: () => void send(),
        onStarter: (words) => void send(words),
        onStop: () => void doStop(),
        stopping,
      }}
    />
  );
}
