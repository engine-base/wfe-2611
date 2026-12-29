"use client";
// チケットの右のパネル「〈名〉のAI」タブの中身（K-764・D-153.16）：そのチケットのことだけを自分の AI と話す。部品は ticket-talk.tsx の AiPanel（値で描く）。
//   開いて初めて会話を 1 回読む（use-ticket-talk.ts）。流れ（K-762 の talk-stream.ts）は区画を開いている間だけ会話の id で 1 本・閉じたら取り消す。
//   最初の ready では読み直さず、つなぎ直しの ready と change で getTicketAgentSession を読み直す。
//   言う口の断りは書く欄の上に出し、書いた字は欄に残す。「見たもの」の 1 行は出さない（D-153.34・toEntries が took を読まない）
//   K-767 が足す 1 か所：作る画面の会話をこのチケットへ移せなかったとき（道 ?ai=1&adopt=failed）、区画の中の知らせの先頭に 1 行（AdoptFailedNote）
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CATALOG } from "@kaname/errors/catalog";
import { Callout, errorText } from "@/components/k";
import type { CallErr } from "@/lib/api/call";
import { OPEN_AI_TAB_EVENT, addAsk, takeAsk, takeComposerFocus } from "@/features/F5/more/fills/talk";
import { AiPanel } from "./ticket-talk";
import type { ComposerMode } from "./talk";
import { rereadFailed, rereadNotice, roomView, type RoomRead } from "./talk-port";
import { openTalkStream } from "./talk-stream";
import { jstDay, leftAfter, stopNotice, toEntries } from "./talk-words";
import { keepWords, quotaHref, takeWords } from "./quota-stop";
import { pcMissing, useCloneMe } from "./use-clone";
import { TalkError, useStop } from "./use-talk";
import { ticketSessionKey, useTicketSession, useTicketSay } from "./use-ticket-talk";
import { ADOPT_FAILED } from "./draft-words";

const DOWN = "E-PAGE-003";
export const NO_RIGHT = "このチケットを直す権限が無いので、AI と話せません";
export const NOT_FOUND = "このチケットは見られません";
const REGION = '[role="region"][aria-label="AI と話す"]';

const catalogCode = (code: string): string => (code in CATALOG ? code : DOWN);

/** 言う口・止める口の断りの出し分け */
type Notice =
  | { kind: "pc" }
  | { kind: "note"; code: string }
  | { kind: "text"; text: string }
  | { kind: "down"; code: string; title?: string };

function sayNoticeOf(e: CallErr): Notice | null {
  if (e.status === 401) return null; // 入り直しは call が送る
  if (e.code === "E-TALK-050") return { kind: "pc" };
  if (e.status === 409 && e.code === "E-TALK-012") return { kind: "note", code: e.code };
  if (e.status === 403) return { kind: "text", text: NO_RIGHT };
  if (e.status === 404) return { kind: "text", text: NOT_FOUND };
  return { kind: "down", code: catalogCode(e.code), title: "送れませんでした" };
}

function NoticeBox({ n }: { n: Notice }): ReactNode {
  if (n.kind === "pc")
    return (
      <Callout tone="warn" title="PC がまだつながっていません">
        話すにも PC が要ります。PC をつなぐと、このチケットのことを話せます
      </Callout>
    );
  if (n.kind === "text") return <Callout tone="danger">{n.text}</Callout>;
  const t = errorText(n.code);
  if (n.kind === "note")
    return (
      <Callout tone="warn" title={t.title}>
        {t.body}
      </Callout>
    );
  return (
    <Callout tone="danger" title={n.title ?? t.title}>
      {n.title ? t.entry.message : t.body}
    </Callout>
  );
}

/** 道の adopt=failed を 1 回読む（K-767・開いた後にタブを替えても道は書き換えない） */
function useAdoptFailed(): boolean {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(new URLSearchParams(window.location.search).get("adopt") === "failed");
  }, []);
  return failed;
}

/** 作る時の会話を移せなかった知らせ（K-767）：作ったチケットは在る・作る画面の会話は残っている */
function AdoptFailedNote(): ReactNode {
  const failed = useAdoptFailed();
  if (!failed) return null;
  return <Callout tone="warn">{ADOPT_FAILED}</Callout>;
}

/** 開いた時に流れを 1 本。閉じたら取り消す。使えない間は見に行く形（poll） */
function useSessionStream(convId: string | null, reread: () => void, answering: RefObject<() => boolean>): boolean {
  const [poll, setPoll] = useState(false);
  useEffect(() => {
    if (!convId) return;
    let close: (() => void) | null = null;
    // 同じ描画の 2 回目（開発の StrictMode）で 2 本開かない：次の番で開く
    const t = setTimeout(() => {
      close = openTalkStream(convId, {
        onRefresh: reread,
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
  }, [convId, reread, answering]);
  return poll;
}

/** 帯のボタンから来たときは、書く欄が描かれてから焦点を置く */
function useComposerFocus(ready: boolean): void {
  useEffect(() => {
    if (!ready || !takeComposerFocus()) return;
    document.querySelector<HTMLTextAreaElement>(`${REGION} textarea`)?.focus();
  }, [ready]);
}

/** ほかの所から頼まれた文（確認項目の案・決定のまとめ・K-1969）を書く欄に入れる：開いたときと、開いている間の合図で 1 回ずつ */
function useAsked(ticketId: string, setText: (f: (cur: string) => string) => void): void {
  useEffect(() => {
    const take = () => {
      const ask = takeAsk(ticketId);
      if (ask) setText((cur) => addAsk(cur, ask));
    };
    take();
    window.addEventListener(OPEN_AI_TAB_EVENT, take);
    return () => window.removeEventListener(OPEN_AI_TAB_EVENT, take);
  }, [ticketId, setText]);
}

export interface TicketTalkPanelProps {
  ticketId: string;
  me: string;
  /** 詳細の答えの番号（EG-133 など） */
  number: string;
  title: string;
}

export function TicketTalkPanel({ ticketId, me, number }: TicketTalkPanelProps): ReactNode {
  const qc = useQueryClient();
  const router = useRouter();
  const [poll, setPoll] = useState(false);
  const s = useTicketSession(ticketId, true, poll);
  const clone = useCloneMe();
  const say = useTicketSay(ticketId);
  const stop = useStop();
  const [text, setText] = useState("");
  // 運営の AI の枠切れで移る前に残した字を、戻って来た時に 1 回だけ欄へ戻す（K-2042）
  const keptAt = `ticket.${ticketId}`;
  useEffect(() => {
    const kept = takeWords(keptAt);
    if (kept) setText((cur) => cur || kept);
  }, [keptAt]);
  useAsked(ticketId, setText);
  const [notice, setNotice] = useState<Notice | null>(null);
  const reread = useCallback(() => {
    void qc.refetchQueries({ queryKey: ticketSessionKey(ticketId), exact: true });
  }, [qc, ticketId]);
  /** 送ってから、その後の会話を読み終えるまで（この間は画面が隠れても流れを切らない・K-1671） */
  const asked = useRef(false);
  const answering = useRef<() => boolean>(() => false);
  const view = s.data ?? null;
  const convId = view?.conversation?.id ?? null;
  answering.current = () => asked.current || Boolean(view?.work) || Boolean(view?.running_job_id);
  const down = useSessionStream(convId, reread, answering);
  useEffect(() => setPoll(down), [down]);
  // 読めなかった間は書く欄が出ない。読めてから焦点を置く
  useComposerFocus(s.isSuccess);

  const pc = clone.data?.pc;
  const noPc = pcMissing(pc);
  const stopped = view ? stopNotice(view.stopped, pc) : null;
  const work = view?.work ?? null;

  // pick：始める前の例か、返事の「もう一度」の言葉。欄の字ではなくその言葉を言い、書きかけの字には触らない
  const onSend = async (pick?: string) => {
    const words = pick ?? text;
    if (!words.trim()) return;
    asked.current = true;
    const r = await say.say(words).catch((e: unknown) => {
      asked.current = false;
      throw e;
    });
    if (r === null) return;
    if (!r.ok) {
      asked.current = false;
      const moveTo = quotaHref(r.err);
      if (moveTo) {
        keepWords(keptAt, words);
        router.push(moveTo as Route);
        return;
      }
      // 例・もう一度を押して断られた時は、欄が空ならその字を入れて送り直せるようにする
      setText((cur) => cur || words);
      setNotice(sayNoticeOf(r.err));
      return;
    }
    setNotice(null);
    if (pick === undefined) setText((cur) => leftAfter(cur, words));
    void qc.refetchQueries({ queryKey: ticketSessionKey(ticketId), exact: true }).finally(() => {
      asked.current = false;
    });
  };
  const onStop = async () => {
    if (!convId) return;
    const r = await stop.mutateAsync(convId);
    setNotice(r.ok ? null : r.status === 401 ? null : { kind: "down", code: catalogCode(r.code) });
    reread();
  };

  const mode: ComposerMode = stopped?.off ? "no-pc" : say.pending ? "sending" : work ? "working" : "idle";
  const read: RoomRead = {
    pending: s.isPending,
    status: statusOf(s.error),
    has: view !== null,
    gone: NOT_FOUND,
    onRetry: () => void s.refetch(),
  };
  return (
    <AiPanel
      ticket={number}
      entries={view ? toEntries(view.messages, work, jstDay(new Date().toISOString())) : []}
      composer={{ text, mode, label: `${me}のAI に話す` }}
      noPc={noPc}
      notice={
        <>
          <AdoptFailedNote />
          {stopped ? (
            <Callout tone={stopped.tone} title={stopped.title}>
              {stopped.text}
            </Callout>
          ) : null}
          {notice ? <NoticeBox n={notice} /> : null}
        </>
      }
      onText={setText}
      onSend={() => void onSend()}
      onStarter={(words) => void onSend(words)}
      onStop={() => void onStop()}
      stopping={stop.isPending || work?.stopping === true}
      view={roomView(read)}
      notices={rereadFailed(read) ? [rereadNotice(read.onRetry)] : []}
    />
  );
}

/** 読めなかった時の状態の番号（口の答えが無いまま失敗した時は 0）。読めていれば null */
function statusOf(error: unknown): number | null {
  if (!error) return null;
  return error instanceof TalkError ? error.status : 0;
}
