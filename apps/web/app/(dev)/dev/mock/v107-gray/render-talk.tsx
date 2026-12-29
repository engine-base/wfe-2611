"use client";
// AI と会話する欄を 1 つにそろえる下見（K-2052）の描き手。6 か所それぞれの「その場所に入った形」を、本物の枠と本物の部品で並べる。
//   そろえた後（after）＝新しい共通の部品 AiTalk・今（now）＝今の画面の部品。どちらも見本の相手（talk-sim.ts）に話すだけで、口は呼ばない
import { useEffect, useRef, type ReactNode } from "react";
import { AgentChat } from "@/components/ai";
import { Callout } from "@/components/k";
import { AiTalk, type TalkItem, type TalkLook, type TalkPort } from "@/components/k/talk";
import { CreateChat, CreateHeadV2 } from "@/features/F5/room/create-talk";
import { ConvList, TalkBody, type ComposerMode, type ConvItem, type Entry } from "@/features/F5/room/talk";
import { AiPanel } from "@/features/F5/room/ticket-talk";
import "@/features/F5/room/room.css";
import "@/features/F5/room/room-fixed.css";
import "@/features/F5/room/talk-place.css";
import { chatState, type Agent, type AgentChatModel, type Prefs } from "@/lib/agent";
import type { AgentMsg } from "@/lib/auth/ext";
import { CreatePage, RoomPage, TicketFrame } from "../f5/states/room-pages";
import { NotionCreateForm } from "../f4v2/notion-create";
import { caseOf, placeOf, type Place, type TalkCase } from "./talk-cases";
import { dropSamples, useTalkSim, type Sim } from "./talk-sim";
import "./render-talk.css";

export interface TalkMockProps {
  place: string;
  /** 場合（talk-cases.ts の CASES） */
  state?: string;
  look?: TalkLook;
  /** now＝今の画面・after＝そろえた後 */
  when?: "now" | "after";
}

const CONVS: readonly ConvItem[] = [
  { id: "c1", title: "今週の段取り", sub: "今日 9:12", group: "今日" },
  { id: "c2", title: "お礼のメールの下書き", sub: "12/26", group: "それ以前" },
];
const THREADS: readonly ConvItem[] = [
  { id: "c1", title: "EG-126 更新の見積を作る", sub: "スレッド ・ あなたの答え待ち ・ 今日 10:24", group: "今日" },
  { id: "c2", title: "EG-119 議事録をまとめる", sub: "スレッド ・ 終わり ・ 12/25", group: "それ以前" },
];
const AI_NAME = "高本のAI";
const convsOf = (p: Place) => (p.id === "thread" ? THREADS : CONVS);

// ---- そろえた後 ----
function NewTalk({
  place,
  c,
  sim,
  look,
  head,
}: {
  place: Place;
  c: TalkCase;
  sim: Sim;
  look: TalkLook;
  head?: ReactNode;
}) {
  return (
    <AiTalk
      port={sim.port}
      tools={sim.tools}
      label={place.label}
      placeholder={place.placeholder}
      start={place.start}
      look={look}
      {...(place.seeing && !c.seed?.view ? { seeing: place.seeing } : {})}
      {...(head ? { head } : {})}
    />
  );
}

// ---- 今の部品に見本の値を渡す ----
function entriesOf(items: readonly TalkItem[]): Entry[] {
  return items.flatMap((i): Entry[] => {
    if (i.kind === "day") return [{ kind: "day", label: i.text }];
    if (i.kind === "note") return [{ kind: "sys", text: i.text }];
    if (i.kind === "work") return [{ kind: "work", text: i.text }];
    if (i.kind === "me")
      return i.failed ? [] : [{ kind: "msg", msg: { id: i.id, who: "me", time: i.time ?? "", body: i.text } }];
    if (i.kind === "ai")
      return i.live
        ? [{ kind: "stream", text: i.text }]
        : [{ kind: "msg", msg: { id: i.id, who: "ai", time: i.time ?? "", body: i.text } }];
    return [];
  });
}
function modeOf(port: TalkPort): ComposerMode {
  if (port.off !== undefined || port.readOnly !== undefined) return "no-pc";
  return port.phase === "sending" ? "sending" : port.phase === "idle" ? "idle" : "working";
}
function oldParts(port: TalkPort) {
  const text = port.draft?.text ?? "";
  const notice = port.notices?.length
    ? port.notices.map((n) => (
        <Callout key={n.id} tone={n.tone} {...(n.title ? { title: n.title } : {})}>
          {n.text}
        </Callout>
      ))
    : undefined;
  return {
    entries: entriesOf(port.items),
    notice,
    mode: modeOf(port),
    stopping: port.phase === "stopping",
    text,
    onText: (t: string) => port.draft?.onText(t),
    onSend: () => {
      void port.onSend(text.trim(), { files: [], seeing: true });
      port.draft?.onText("");
    },
    onStop: () => port.onStop?.(),
  };
}

const AT = "2026-12-29T05:00:00Z";
function messagesOf(items: readonly TalkItem[]): AgentMsg[] {
  return items.flatMap((i): AgentMsg[] => {
    if (i.kind === "me" && !i.failed) return [{ id: i.id, who: "me", text: i.text, at: AT }];
    if (i.kind === "ai" && !i.live) return [{ id: i.id, who: "ai", text: i.text, at: AT }];
    if (i.kind === "note") return [{ id: i.id, who: "note", text: i.text, at: AT }];
    return [];
  });
}
/** 古い部品（AgentChat）に渡す見本の相手 */
function oldChat({ port }: Sim): AgentChatModel {
  const live = port.items.find((i) => i.kind === "ai" && i.live);
  const work = port.items.find((i) => i.kind === "work");
  const ask = port.items.find((i) => i.kind === "ask" && i.state === "open");
  const running = port.phase === "running" || port.phase === "stopping";
  const prefs: Prefs = { mode: "manual", model: null, effort: null };
  const nothing = async () => undefined;
  const agent: Agent = {
    state: {
      conversation_id: "mock",
      conversation: { id: "mock", title: "見本の会話", starred: false, incognito: false },
      messages: messagesOf(port.items),
      running_job_id: running ? "j" : null,
      stopped: null,
      progress: [],
      asking:
        ask?.kind === "ask"
          ? {
              job_id: "j",
              request_id: ask.id,
              tool: "Bash",
              summary: ask.title,
              input: { command: ask.detail },
              at: AT,
            }
          : null,
      work: running
        ? {
            job_id: "j",
            state: ask ? "asking" : "running",
            started_at: AT,
            elapsed_ms: 1000,
            status: work?.kind === "work" ? work.text : null,
            plan: null,
            tools: [],
            partial: live?.kind === "ai" ? live.text : null,
            stopping: port.phase === "stopping",
            permission_mode: "manual",
          }
        : null,
      queued: [],
    },
    conversationId: null,
    missing: false,
    hasOlder: false,
    loadingOlder: false,
    loadOlder: nothing,
    olderFailed: false,
    retryOlder: () => undefined,
    loading: false,
    sending: port.phase === "sending",
    error: null,
    running,
    working: running,
    failed: port.items.flatMap((i) =>
      i.kind === "me" && i.failed ? [{ key: i.id, text: i.text, reason: i.failed, conversation_id: null }] : [],
    ),
    prefs,
    setPrefs: () => undefined,
    say: async (text) => {
      await port.onSend(text, { files: [], seeing: true });
      return true;
    },
    retry: async (key) => port.onRetry?.(key),
    dismissFailed: () => undefined,
    stop: async () => port.onStop?.(),
    cancelQueued: nothing,
    answer: async (a) => {
      if (ask) port.onAnswer?.(ask.id, a.allow ? (a.scope ?? "once") : "deny");
    },
    select: () => undefined,
    startNew: nothing,
    attach: async (f) => ({ key: f.name, name: f.name, size: f.size, id: f.name, error: null }),
  };
  const off = port.off !== undefined;
  const bridge = {
    bridge: { connected: !off, live: !off },
    loading: port.view?.kind === "loading",
    usable: !off,
    asleep: false,
    refetch: () => undefined,
  };
  return { ...bridge, agent, state: chatState(bridge, agent) };
}

// ---- 場所ごとの枠 ----
interface FrameProps {
  place: Place;
  c: TalkCase;
  sim: Sim;
  look: TalkLook;
  now: boolean;
}
function RoomFrame({ place, c, sim, look, now }: FrameProps) {
  const old = oldParts(sim.port);
  return (
    <RoomPage theme="light" ps="PS2" tab="talk" mchat>
      {now ? (
        <TalkBody
          name={AI_NAME}
          convs={convsOf(place)}
          current="c1"
          entries={old.entries}
          {...(old.notice ? { notice: old.notice } : {})}
          composer={{ ...old, label: place.label, placeholder: place.placeholder }}
        />
      ) : (
        <div className="k-room-talk k-fixed" data-mview="chat">
          <ConvList items={convsOf(place)} current="c1" />
          <section className="k-room-chat" aria-label="会話">
            <NewTalk place={place} c={c} sim={sim} look={look} head={<b>{convsOf(place)[0]?.title}</b>} />
          </section>
        </div>
      )}
    </RoomPage>
  );
}
function TicketPlace({ place, c, sim, look, now }: FrameProps) {
  const { entries, notice, text, mode, onText, onSend, onStop, stopping } = oldParts(sim.port);
  return (
    <TicketFrame
      theme="light"
      ps="PS2"
      panel={
        now ? (
          <AiPanel
            ticket="EG-128"
            entries={entries}
            composer={{ text, mode, label: place.label }}
            notice={notice}
            {...{ onText, onSend, onStop, stopping }}
          />
        ) : (
          <NewTalk
            place={place}
            c={c}
            sim={sim}
            look={look}
            head="EG-128 のことを話します ・ やり取りの書き込みも読んでいます"
          />
        )
      }
    />
  );
}
function CreatePlace({ place, c, sim, look, now }: FrameProps) {
  const { entries, notice, text, mode, onText, onSend, onStop, stopping } = oldParts(sim.port);
  return (
    <CreatePage theme="light" ps="PS2">
      <CreateHeadV2 />
      <div className="k-room-ct" data-mview="chat">
        <div className="k-room-ct-form">
          <section className="k-create-wrap" aria-label="チケットを作る">
            <NotionCreateForm title="" body="" checks={[]} />
          </section>
        </div>
        {now ? (
          <CreateChat
            name={AI_NAME}
            entries={entries}
            composer={{ text, mode, label: place.label, stopping }}
            notice={notice}
            starters={place.start.picks}
            {...{ onText, onSend, onStop }}
          />
        ) : (
          <section className="k-room-cc" aria-label="AI との会話">
            <NewTalk
              place={place}
              c={c}
              sim={sim}
              look={look}
              head={`${AI_NAME}と話して作る ・ 案は左の欄に入ります。欄は自分で直せます`}
            />
          </section>
        )}
      </div>
    </CreatePage>
  );
}
const STEPS = ["PC をつなぐ", "自分のAIと話す", "たたき台を確かめる", "はじめる"] as const;
function WizardPlace({ place, c, sim, look, now }: FrameProps) {
  const at = place.id === "interview" ? 1 : 2;
  return (
    <main className="k-root mock-talk-wizard" aria-label={STEPS[at]}>
      <ol aria-label="はじめの設定の段">
        {STEPS.map((s, i) => (
          <li key={s} {...(i === at ? { "aria-current": "step" as const } : {})}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <h1>{STEPS[at]}</h1>
      <div className="mock-talk-cols">
        <div className={now ? "mock-talk-old" : "mock-talk-box"}>
          {now ? (
            <AgentChat
              chat={oldChat(sim)}
              opening={place.start.title}
              openingAsMessage
              placeholder={place.placeholder}
            />
          ) : (
            <NewTalk place={place} c={c} sim={sim} look={look} />
          )}
        </div>
        <aside aria-label="会話の横">
          <h2>{place.id === "interview" ? "分かったこと" : "直したところ"}</h2>
          <p>{place.id === "interview" ? "業種：受託の開発" : "まだありません"}</p>
        </aside>
      </div>
    </main>
  );
}

const FRAMES: Readonly<Record<Place["id"], (p: FrameProps) => ReactNode>> = {
  room: RoomFrame,
  thread: RoomFrame,
  ticket: TicketPlace,
  create: CreatePlace,
  interview: WizardPlace,
  draft: WizardPlace,
};

function Scene({ place, c, look, now }: Omit<FrameProps, "sim">) {
  const sim = useTalkSim(place, c);
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (now || done.current || !root.current) return;
    done.current = true;
    dropSamples(root.current, c.run);
    // 上を読んでいる形から始める
    const flow = root.current.querySelector(".k-aitalk-flow");
    if (c.run === "fresh" && flow) requestAnimationFrame(() => flow.scrollTo({ top: flow.scrollHeight / 3 }));
  }, [c.run, now]);
  const Frame = FRAMES[place.id];
  return (
    <div ref={root} data-talk-place={place.id} data-talk-case={c.id}>
      <Frame place={place} c={c} sim={sim} look={look} now={now} />
    </div>
  );
}

/** 1 つの場所・1 つの場合。どれかを替えると、始めの形からやり直す */
export function TalkMock({ place, state = "ready", look = "card", when = "after" }: TalkMockProps) {
  return (
    <Scene
      key={`${place}-${state}-${when}`}
      place={placeOf(place)}
      c={caseOf(state)}
      look={look}
      now={when === "now"}
    />
  );
}

export const TALK_VIEWS: Readonly<Record<string, () => ReactNode>> = {
  "v107-talk-room": () => <TalkMock place="room" />,
  "v107-talk-thread": () => <TalkMock place="thread" />,
  "v107-talk-ticket": () => <TalkMock place="ticket" />,
  "v107-talk-create": () => <TalkMock place="create" />,
  "v107-talk-interview": () => <TalkMock place="interview" />,
  "v107-talk-draft": () => <TalkMock place="draft" />,
  "v107-talk-empty": () => <TalkMock place="room" state="empty" />,
  "v107-talk-tools": () => <TalkMock place="room" state="tools" />,
  "v107-talk-writing": () => <TalkMock place="room" state="writing" />,
  "v107-talk-ask": () => <TalkMock place="interview" state="ask" />,
  "v107-talk-files": () => <TalkMock place="interview" state="file-many" />,
  "v107-talk-no-pc": () => <TalkMock place="ticket" state="no-pc" />,
};
