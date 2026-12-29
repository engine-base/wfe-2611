"use client";
// チケットの右のパネル「〈名〉のAI」タブ（K-764・キャンバス StAiPanel）と、帯の［AI と話す］（止まった帯の［直し方を AI に伝える］は代表の決め answer=4d049789b537 で無くした）。
//   そのチケットのことだけを話す（呼んだ人の権限の中だけ読む・やり取りの書き込みも読んでいる）。キャンバスの「区画」「確認をやり直す」「業務の型」
//   「本文を直す案」は古い物（段 5・10・K-59 の持ち物）なので出さない。会話の並びと書く欄は、どの場所でも同じ 1 つの部品 AiTalk（K-2060・D-208）
import { RunSteps } from "@/features/F5/delegate/run-steps";
import { Bot, ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Band, BandLine, Button, Callout } from "@/components/k";
import { AiTalk, type TalkStart, type TalkView } from "@/components/k/talk";
import type { ComposerMode, Entry } from "./talk";
import { roomPort } from "./talk-port";
import "./room.css";
import "./talk-place.css";

//   スマホ（767 以下・キャンバス MbTalk・MobileDetail）：パネルは詳細の下に積まず、「〈名〉のAI」タブを開いた全画面の別画面にする。
//   頭に「‹ 〈チケット〉」・タブは 本文／やり取り／〈名〉のAI・帯があればタブの下に・会話は下のタブの上に貼り付く書く欄まで 1 画面（本文は「本文」タブへ戻る）

/** スマホの頭：「‹」（詳細へ戻る）と チケットの番号・題。PC の幅では出さない */
export function TicketMobileBar({ ticket, title, onBack }: { ticket: string; title: string; onBack?: () => void }) {
  return (
    <div className="k-room-tbar">
      <button type="button" className="k-room-back" aria-label="チケットの詳細へ戻る" onClick={onBack}>
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <div className="k-room-chat-title">
        <b>{`${ticket} ${title}`}</b>
        <span>AI との相談</span>
      </div>
    </div>
  );
}

/** パネルのタブ（項目・やり取り・〈名〉のAI。本番の詳細の右のパネル〈段5 K-1153〉と同じ字と並び・PM の決め 2026-11-28 で下絵を本番の形に合わせた）。
 *  ここでは「〈名〉のAI」が選ばれた形 */
export function AiPanelTabs({ me, count }: { me: string; count?: number }) {
  return (
    <nav aria-label="パネルのタブ" className="k-detail-tabs">
      <button type="button">項目</button>
      <button type="button">
        やり取り
        {count ? (
          <span className="k-talk-count" aria-label={`まだ読んでいない書き込み ${count} 件`}>
            {count}
          </span>
        ) : null}
      </button>
      <button type="button" aria-current="page">
        <Bot size={14} aria-hidden="true" />
        {`${me}のAI`}
      </button>
    </nav>
  );
}

export interface PanelProps {
  /** 「EG-128」など。上の 1 行に出す */
  ticket: string;
  entries: readonly Entry[];
  composer: { text?: string; mode?: ComposerMode; label?: string };
  /** PC がまだ（PS0）：話せない案内を出す */
  noPc?: boolean;
  /** 止まった・失敗 などの帯（書く欄の上） */
  notice?: ReactNode;
  /** 動き（K-764）：渡さなければ見た目だけ（下絵） */
  onText?: (text: string) => void;
  onSend?: () => void;
  onStop?: () => void;
  stopping?: boolean;
  /** 会話の場所の形（読み込み中・見られない・読めない）。渡さなければ会話を描く */
  view?: TalkView;
}

const EMPTY = "まだ話していません";
const START: TalkStart = { title: EMPTY, text: "このチケットで困っていることや、直したいことを書いてください" };
const START_NO_PC: TalkStart = { title: EMPTY };
const nothing = (): void => undefined;

/** 右のパネルの中身。高さは置いた所（.k-detail-panel）が渡し、会話だけが流れて書く欄は下に残る（talk-place.css） */
export function AiPanel({
  ticket,
  entries,
  composer,
  noPc = false,
  notice,
  onText = nothing,
  onSend = nothing,
  onStop,
  stopping = false,
  view,
}: PanelProps) {
  const mode: ComposerMode = noPc ? "no-pc" : (composer.mode ?? "idle");
  const port = roomPort({
    entries,
    mode,
    text: composer.text ?? "",
    onText,
    onSend,
    onStop,
    // 止め終わって作業が無くなったら、すぐ次を送れる形に戻す
    stopping: stopping && mode === "working",
    view,
  });
  return (
    <AiTalk
      port={port}
      label={composer.label ?? "高本のAI に話す"}
      placeholder="このチケットのことを話す"
      head={`${ticket} のことを話します ・ 本文とやり取りの書き込みを読んでいます`}
      start={noPc ? START_NO_PC : START}
      notice={
        <>
          {noPc ? (
            <Callout tone="warn" title="PC がまだつながっていません">
              話すにも PC が要ります。PC をつなぐと、このチケットのことを話せます
            </Callout>
          ) : null}
          {notice}
        </>
      }
    />
  );
}

/** 帯「AI に任せる」の作っています：［AI と話す］が押せる（止めるは K-734 の部品） */
export function RunningBandTalk({ name, sub, line }: { name: string; sub: string; line?: string }) {
  return (
    <Band
      tone="info"
      title={`${name}のAI が作っています`}
      sub={sub}
      acts={
        <>
          <Button variant="outlined">AI と話す</Button>
          <Button variant="outlined">止める</Button>
        </>
      }
    >
      {line ? <BandLine>{line}</BandLine> : null}
      {/* 本番の作っている帯（delegate-band.tsx の MakingBox）と同じく進みの段を出す（PM の決め 2026-11-28：下絵を本番の形に） */}
      <RunSteps />
    </Band>
  );
}
