"use client";
// AI と会話する欄を 1 つにそろえる下見（K-2052）の描き手。6 か所それぞれの「その場所に入った形」を、本物の枠と本物の部品で並べる。
//   会話の欄は共通の部品 AiTalk。見本の相手（talk-sim.ts）に話すだけで、口は呼ばない
import { useEffect, useRef, type ReactNode } from "react";
import { AiTalk } from "@/components/k/talk";
import { CreateHeadV2 } from "@/features/F5/room/create-talk";
import { ChatBar, ConvList, RoomTalkHead, type ConvItem } from "@/features/F5/room/talk";
import "@/features/F5/room/room.css";
import "@/features/F5/room/room-fixed.css";
import "@/features/F5/room/talk-place.css";
import { CreatePage, RoomPage, TicketFrame } from "../f5/states/room-pages";
import { NotionCreateForm } from "../f4v2/notion-create";
import { caseOf, placeOf, type Place, type TalkCase } from "./talk-cases";
import { dropSamples, useTalkSim, type Sim } from "./talk-sim";
import "./render-talk.css";

export interface TalkMockProps {
  place: string;
  /** 場合（talk-cases.ts の CASES） */
  state?: string;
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

// ---- 会話の欄 ----
function NewTalk({ place, c, sim, head }: { place: Place; c: TalkCase; sim: Sim; head?: ReactNode }) {
  return (
    <AiTalk
      port={sim.port}
      tools={sim.tools}
      label={place.label}
      placeholder={place.placeholder}
      start={place.start}
      {...(place.seeingFixed ? { seeingFixed: true } : {})}
      {...(place.seeing && !c.seed?.view ? { seeing: place.seeing } : {})}
      {...(head ? { head } : {})}
    />
  );
}

// ---- 場所ごとの枠 ----
interface FrameProps {
  place: Place;
  c: TalkCase;
  sim: Sim;
}
function RoomFrame({ place, c, sim }: FrameProps) {
  const title = convsOf(place)[0]?.title ?? "";
  return (
    <RoomPage theme="light" ps="PS2" tab="talk" mchat>
      <div className="k-room-talk k-fixed" data-mview="chat">
        <ConvList items={convsOf(place)} current="c1" />
        <section className="k-room-chat" aria-label="会話">
          <ChatBar title={title} name={AI_NAME} />
          <NewTalk
            place={place}
            c={c}
            sim={sim}
            head={<RoomTalkHead title={title} threads={place.id === "thread"} />}
          />
        </section>
      </div>
    </RoomPage>
  );
}
function TicketPlace({ place, c, sim }: FrameProps) {
  return (
    <TicketFrame
      theme="light"
      ps="PS2"
      panel={
        <NewTalk place={place} c={c} sim={sim} head="EG-128 のことを話します ・ やり取りの書き込みも読んでいます" />
      }
    />
  );
}
function CreatePlace({ place, c, sim }: FrameProps) {
  return (
    <CreatePage theme="light" ps="PS2">
      <CreateHeadV2 />
      <div className="k-room-ct" data-mview="chat">
        <div className="k-room-ct-form">
          <section className="k-create-wrap" aria-label="チケットを作る">
            <NotionCreateForm title="" body="" checks={[]} />
          </section>
        </div>
        <section className="k-room-cc" aria-label="AI との会話">
          <NewTalk
            place={place}
            c={c}
            sim={sim}
            head={`${AI_NAME}と話して作る ・ 案は左の欄に入ります。欄は自分で直せます`}
          />
        </section>
      </div>
    </CreatePage>
  );
}
const STEPS = ["PC をつなぐ", "自分のAIと話す", "たたき台を確かめる", "はじめる"] as const;
function WizardPlace({ place, c, sim }: FrameProps) {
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
        <div className="mock-talk-box">
          <NewTalk place={place} c={c} sim={sim} />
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

function Scene({ place, c }: Omit<FrameProps, "sim">) {
  const sim = useTalkSim(place, c);
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !root.current) return;
    done.current = true;
    dropSamples(root.current, c.run);
    // 上を読んでいる形から始める
    const flow = root.current.querySelector(".k-aitalk-flow");
    if (c.run === "fresh" && flow) requestAnimationFrame(() => flow.scrollTo({ top: flow.scrollHeight / 3 }));
  }, [c.run]);
  const Frame = FRAMES[place.id];
  return (
    <div ref={root} data-talk-place={place.id} data-talk-case={c.id}>
      <Frame place={place} c={c} sim={sim} />
    </div>
  );
}

/** 1 つの場所・1 つの場合。どちらかを替えると、始めの形からやり直す */
export function TalkMock({ place, state = "ready" }: TalkMockProps) {
  return <Scene key={`${place}-${state}`} place={placeOf(place)} c={caseOf(state)} />;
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
