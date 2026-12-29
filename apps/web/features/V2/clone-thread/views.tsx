"use client";
// 会話（スレッド）（/ai/thread）の見た目だけの部品（K-2006）。入力は props だけ。仮の値は sample.ts
//   決める人 2026-12-27：「会話っていうものはさ、あるじゃん。なんで会話にスレッドで置かないわけ？」。別の画面にせず、本番の会話（/ai/talk）と同じ形の中に置く。
//   形は本番の会話そのまま：頭は features/F5/room/head の RoomHead（顔・名前・タブ）・中身は features/F5/room/talk の TalkBody
//   （左に会話の一覧・右に吹き出しの並びと書く欄）。本番の部品は変えずに import して値を渡すだけ。
//   会話の一覧の中で、チケットから始まったやりとりは「スレッド」として 1 行（チケットの番号と題・印）で並ぶ。開くと会話と同じ吹き出しの並び。
//   相手は自分のAI だけ。経緯は吹き出しの流れそのもの・覚えた事はスレッドの中の 1 行の知らせ（別の欄は置かない）。
//   スマホ（767 以下）は本番と同じ 2 段：会話の一覧 → 行を押すと中身 →「‹」で一覧へ
import { PageBody } from "@/components/k";
import { RoomHead } from "@/features/F5/room/head";
import { TalkBody, TalkNotice, type ConvItem, type Entry } from "@/features/F5/room/talk";
import { ROOM_TAB_LINKS, roomExtraTabs } from "@/features/V2/room-tabs";

/** 頭のタブに足す行「スキル」（いまの場所は「話す」） */
const TAB_EXTRA = roomExtraTabs(false);

export type ThreadLine =
  /** side：me＝見ている本人（右）・ai＝自分のAI（左）。list は AI が出した選択肢などの箇条 */
  | { kind: "msg"; id: string; side: "me" | "ai"; time: string; text: string; list?: readonly string[] }
  /** 吹き出しの間の 1 行の知らせ（どのチケットから始まったか・承認待ちへ・覚えた事） */
  | { kind: "sys"; text: string }
  | { kind: "day"; label: string };

/** 会話の一覧の 1 行。thread が在れば、チケットから始まったやりとり（スレッド） */
export interface ConvRow {
  id: string;
  /** ふつうの会話の題。スレッドはチケットの題 */
  title: string;
  /** いつ（「今日 10:12」「12/23」） */
  when: string;
  /** 日付のまとまり（「今日」「それ以前」） */
  group: string;
  /** スレッドの印：チケットの番号と、今どうなっているか（「承認待ちへ」「あなたの答え待ち」） */
  thread?: { number: string; mark: string };
  /** 行を押して開く先（下絵では状態の道。無ければ押しても動かない） */
  href?: string;
}
export interface ThreadNotice {
  tone: "warn" | "info";
  title: string;
  text: string;
}
export interface CloneThreadViewProps {
  /** 自分のAI の名前（頭の見出し・「高本のAI」） */
  name: string;
  /** 顔の 1 字 */
  initial: string;
  /** 頭のひとこと（広い幅・スマホの短い 1 行） */
  sub: string;
  subShort: string;
  convs: readonly ConvRow[];
  /** 開いている行の id（null＝まだ何も話していない） */
  current: string | null;
  lines: readonly ThreadLine[];
  /** 767 以下でどちらを出すか（一覧 → 行を押すと中身）。広い幅は両方出る */
  mview: "list" | "chat";
  /** 中身から一覧へ戻る先（767 以下の「‹」） */
  backHref: string;
  /** 書く欄の案内 */
  placeholder?: string;
  /** 書く欄の上の帯（AI が答えを待っている・AI が止まっている） */
  notice?: ThreadNotice;
  /** AI が止まっていて書けない時の、書く欄の案内 */
  off?: string;
  /** 押した時の口（下絵の入れ物 flow.tsx が渡す。渡さなければ、行は状態の道へ移るだけ・書く欄は送れない） */
  acts?: CloneThreadActs;
}
export interface CloneThreadActs {
  /** 一覧の行を押した（会話の id）・「新しい会話」・狭い幅の「‹」 */
  onPick: (id: string) => void;
  onNew: () => void;
  onBack: () => void;
  /** 書く欄の字・変えた時・送った時 */
  text: string;
  onText: (text: string) => void;
  onSend: () => void;
}

const THREAD_WORD = "スレッド";

/** 一覧の行：スレッドは「番号 題」と「スレッド ・ 印 ・ いつ」。ふつうの会話は題といつ */
const toConv = (r: ConvRow): ConvItem =>
  r.thread
    ? {
        id: r.id,
        title: `${r.thread.number} ${r.title}`,
        sub: `${THREAD_WORD} ・ ${r.thread.mark} ・ ${r.when}`,
        group: r.group,
      }
    : { id: r.id, title: r.title, sub: r.when, group: r.group };

const toEntry = (l: ThreadLine): Entry =>
  l.kind === "msg"
    ? { kind: "msg", msg: { id: l.id, who: l.side, time: l.time, body: l.text, ...(l.list ? { list: l.list } : {}) } }
    : l;

/** 下絵の中の移動（状態の道へ） */
const go = (href: string | undefined) => {
  if (href) window.location.assign(href);
};

export function CloneThreadView(p: CloneThreadViewProps) {
  return (
    <PageBody labelledBy="room-title" fixed>
      <RoomHead
        name={p.name}
        initial={p.initial}
        sub={p.sub}
        subShort={p.subShort}
        active="talk"
        mobileChat={p.mview === "chat"}
        links={ROOM_TAB_LINKS}
        extraTabs={TAB_EXTRA}
      />
      <div className="k-room-body k-fixed">
        <TalkBody
          name={p.name}
          convs={p.convs.map(toConv)}
          current={p.current}
          entries={p.lines.map(toEntry)}
          mview={p.mview}
          threads
          onPick={p.acts?.onPick ?? ((id) => go(p.convs.find((c) => c.id === id)?.href))}
          onBack={p.acts?.onBack ?? (() => go(p.backHref))}
          {...(p.acts ? { onNew: p.acts.onNew } : {})}
          {...(p.notice
            ? {
                notice: (
                  <TalkNotice tone={p.notice.tone} title={p.notice.title}>
                    {p.notice.text}
                  </TalkNotice>
                ),
              }
            : {})}
          composer={{
            mode: p.off ? "no-pc" : "idle",
            label: `${p.name} に話す`,
            ...(p.placeholder ? { placeholder: p.placeholder } : {}),
            ...(p.off ? { offPlaceholder: p.off } : {}),
            ...(p.acts ? { text: p.acts.text, onText: p.acts.onText, onSend: p.acts.onSend } : {}),
          }}
        />
      </div>
    </PageBody>
  );
}
