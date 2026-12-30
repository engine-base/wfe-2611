"use client";
// 分身の部屋「話す」とスレッドの部品（K-762・K-2015）と、会話の値の形（Entry・Msg・ComposerMode。チケットの右・作る画面も同じ形で渡す）。
//   会話の中身（行・考え中・書く欄・送る／止める・AI の選び）は、どの場所でも同じ AiTalk（components/k/talk・K-2060）。ここは左の会話の一覧と、会話の題・始める前の案内だけを持つ。
//   会話の星と探すは star・find を渡すと押せる（K-2057）。
//   スマホ（767 以下）：会話の一覧と会話は別の画面（mview）。一覧は「＋ 新しく話す」と全幅の会話カード、会話は頭に「‹」（一覧へ戻る）と題・書く欄は下のタブのすぐ上。
//   PC の幅では mview は効かず、左に一覧・右に会話が並ぶ
//   値を受け取って描くだけ。動き（onPick・onNew・onBack・composer の onText・onSend・onStop）は任意で、渡さなければ見た目だけ（下絵）
import { ph } from "./phrase";
import { ChevronLeft } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { Button, Callout } from "@/components/k";
import { AiDockSlot } from "@/components/k/ai-dock-slot";
import {
  AiTalk,
  type TalkFileRef,
  type TalkPort,
  type TalkStart,
  type TalkTools,
  type TalkView,
} from "@/components/k/talk";
import type { Proposal } from "./proposal";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import {
  ConvTitle,
  FindBox,
  FindButton,
  HitLine,
  NoConv,
  StarLine,
  StarOnlyButton,
  shownConvs,
  type ConvFind,
  type ConvStar,
} from "./conv-tools";
import { roomPort, type SeeingMark } from "./talk-port";
import "./room.css";
import "./room-fixed.css";
import "./talk-place.css";

export interface Msg {
  id: string;
  who: "me" | "ai";
  time: string;
  body: ReactNode;
  /** 順番の案などの箇条 */
  list?: readonly string[];
  /** 「見たもの：…」の 1 行（AI の返事の下に小さく） */
  took?: string;
  /** 人の言葉の上に小さく出す「題名・本文（直した）を AI に渡しました」（人が欄を直したことを AI に伝えた印） */
  passed?: string;
  /** 途中で終わった返事の下の 1 行（止めた・切れた） */
  cut?: string;
  /** 人の言葉に付いた資料（K-2066） */
  files?: readonly TalkFileRef[];
}
export type Entry =
  | { kind: "day"; label: string }
  | { kind: "msg"; msg: Msg }
  /** ms＝始めてから経った時間 */
  | { kind: "work"; text: string; ms?: number }
  | { kind: "sys"; text: string }
  /** 書きながら返している途中の AI の返事 */
  | { kind: "stream"; text: string }
  /** 欄に入れられる AI の案（全部使う／選んで使う） */
  | { kind: "proposal"; proposal: Proposal };

/** 書く欄の状態：idle＝書ける／working＝AI が作業中（送れない・止める）／sending＝送っている／no-pc＝PC がまだで書けない */
export type ComposerMode = "idle" | "working" | "sending" | "no-pc";

/** 書く欄に渡す値と動き */
export interface RoomComposer {
  text?: string;
  mode?: ComposerMode;
  /** 書く欄の名前（「〈名〉のAI に話す」） */
  label?: string;
  placeholder?: string;
  /** 書けないとき（no-pc）の案内（PC がまだ／PC が閉じている） */
  offPlaceholder?: string | undefined;
  onText?: (text: string) => void;
  onSend?: (extra?: SeeingMark) => Promise<boolean> | void;
  /** 会話に付いた資料を開く（K-2066） */
  onOpenFile?: ((id: string) => void) | undefined;
  /** 話しかける例か、返事の「もう一度」を押した（その字で言う） */
  onStarter?: ((text: string, extra?: SeeingMark) => void) | undefined;
  onStop?: (() => void) | undefined;
  /** 止めている間（［止める］は押せない） */
  stopping?: boolean | undefined;
}

export interface ConvItem {
  id: string;
  title: string;
  sub: string;
  /** 日付のまとまり（「今日」「それ以前」）。前の行と違うところに見出しを出す */
  group?: string;
}

/** 左の会話の一覧。「＋ 新しく話す」は押せる・星と探すは、口（star・find）を渡した時だけ押せる（本番は渡す・K-2057）。current が null なら新しい会話を始めた状態 */
export function ConvList({
  items: all,
  current,
  onPick,
  onNew,
  star,
  find,
  note,
}: {
  items: readonly ConvItem[];
  current: string | null;
  onPick?: (id: string) => void;
  onNew?: () => void;
  star?: ConvStar;
  find?: ConvFind;
  /** 一覧の様子（探している・読めなかった・続きがある）。0 件の 1 行の代わりに、並びの下に出す */
  note?: ReactNode;
}) {
  const items = shownConvs(all, star, find);
  return (
    <nav aria-label="会話の一覧" className="k-room-convs">
      <Button variant="primary" size="sm" {...(onNew ? { onClick: () => onNew() } : {})}>
        ＋ 新しく話す
      </Button>
      <div className="k-room-convs-tools">
        {star ? <StarOnlyButton star={star} /> : <InertButton size="sm">星をつけた会話</InertButton>}
        {find ? <FindButton find={find} /> : <InertButton size="sm">会話を探す</InertButton>}
      </div>
      {find?.open ? <FindBox find={find} /> : null}
      {items.length === 0 && !note ? <NoConv star={star} find={find} /> : null}
      {current === null ? (
        <button type="button" className="k-room-conv" aria-current="true">
          <b>新しい会話</b>
          <span>まだ何も話していません</span>
        </button>
      ) : null}
      {items.map((c, i) => (
        <Fragment key={c.id}>
          {c.group && c.group !== items[i - 1]?.group ? <p className="k-room-conv-group">{c.group}</p> : null}
          <StarLine conv={c} star={star}>
            <button
              type="button"
              className="k-room-conv"
              {...(c.id === current ? { "aria-current": "true" } : {})}
              {...(onPick ? { onClick: () => onPick(c.id) } : {})}
            >
              <b>
                <ConvTitle title={c.title} find={find} />
              </b>
              <span>{c.sub}</span>
              {find ? <HitLine conv={c} find={find} /> : null}
            </button>
          </StarLine>
        </Fragment>
      ))}
      {note}
    </nav>
  );
}

const ROOM_ONLY = "チケットの中での相談は、そのチケットの右のパネルで続きます（ここには出ません）。";

/** 新しい会話（まだ何も話していない）の案内。PC がまだの時点では AI は話せない（時点の決まり）ので、話せるように見せない */
export const roomStart = (name: string, noPc: boolean): TalkStart =>
  noPc
    ? {
        title: ph("PC を", "つなぐと、", `${name}と`, "話せます"),
        text: "つなぐまでは話せません。つないだ後は、考えの整理・段取り・文章の下書きなどを一緒に考えます",
      }
    : {
        title: "何から始めますか",
        text: "考えの整理・段取り・文章の下書きなど、何でも話せます",
        picks: ["今週の段取りを一緒に考えて", "お礼のメールを下書きして"],
      };

/** 会話の上の 1 行：題（スマホでは ChatBar が出すので隠す）と、ここに出ない会話の案内。スレッドの頁ではチケットの相談も並ぶので、案内は出さない */
export function RoomTalkHead({ title, threads = false }: { title: string; threads?: boolean }) {
  return (
    <>
      <b className="k-room-talk-title" data-alone={threads || undefined}>
        {title}
      </b>
      {threads ? null : ROOM_ONLY}
    </>
  );
}

/** スマホの会話の頭：「‹」（一覧へ戻る）と会話の題。PC の幅では出さない */
export function ChatBar({ title, name, onBack }: { title: string; name: string; onBack?: () => void }) {
  return (
    <div className="k-room-chat-bar">
      <button
        type="button"
        className="k-room-back"
        aria-label="会話の一覧へ戻る"
        {...(onBack ? { onClick: () => onBack() } : {})}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <div className="k-room-chat-title">
        <b>{title}</b>
        <span>{`${name}との会話`}</span>
      </div>
      <AiDockSlot />
    </div>
  );
}

const nothing = () => undefined;

/** 話すタブの本体。entries が空なら新しい会話。mview はスマホでどちらの画面を出すか（list＝会話の一覧・chat＝会話） */
export function TalkBody({
  name,
  convs,
  current,
  entries,
  composer,
  notice,
  mview = "chat",
  view,
  older,
  notices,
  tools,
  startNoPc,
  onPick,
  onNew,
  onBack,
  star,
  find,
  shown,
  convNote,
  threads = false,
}: {
  name: string;
  convs: readonly ConvItem[];
  current: string | null;
  entries: readonly Entry[];
  composer: RoomComposer;
  /** 止まった理由・PC がまだ などの帯（書く欄の上） */
  notice?: ReactNode;
  mview?: "list" | "chat";
  /** 会話の場所の形（読み込み中・読めない・会話が無い）。一覧はどの形でも残す */
  view?: TalkView | undefined;
  /** 古い行（ボタンか、上の端まで送ると読む） */
  older?: TalkPort["older"];
  /** 書く欄の上の知らせ（読み直せなかった など。帯の部品は notice に渡す） */
  notices?: TalkPort["notices"];
  /** 書く欄で使える働き（渡さない物は出ない） */
  tools?: TalkTools | undefined;
  onPick?: (id: string) => void;
  onNew?: () => void;
  /** スマホの「‹」（一覧へ戻る） */
  onBack?: () => void;
  /** 空の会話の見出しを PC がまだの形にするか（渡さなければ書く欄の形から決める。K-2015） */
  startNoPc?: boolean;
  /** 会話の星・会話を探す（K-2057。渡さなければ押せない形＝下見の「今」） */
  star?: ConvStar;
  find?: ConvFind;
  /** 星か言葉で絞った時に、口が返した会話（convs の代わりに一覧に並べる） */
  shown?: readonly ConvItem[];
  /** 一覧の様子（ConvList の note） */
  convNote?: ReactNode;
  /** チケットから始まったスレッドも並べる頁か */
  threads?: boolean;
}) {
  const title =
    current === null ? "新しい会話" : ([...convs, ...(shown ?? [])].find((c) => c.id === current)?.title ?? "会話");
  const {
    text = "",
    mode = "idle",
    label = `${name} に話す`,
    placeholder,
    onText = nothing,
    onSend = nothing,
  } = composer;
  return (
    <div className="k-room-talk k-fixed" data-mview={mview}>
      <ConvList
        items={shown ?? convs}
        current={current}
        {...(onPick ? { onPick } : {})}
        {...(onNew ? { onNew } : {})}
        {...(star ? { star } : {})}
        {...(find ? { find } : {})}
        {...(convNote ? { note: convNote } : {})}
      />
      <section className="k-room-chat" aria-label="会話">
        <ChatBar title={title} name={name} {...(onBack ? { onBack } : {})} />
        <AiTalk
          port={roomPort({ ...composer, entries, text, mode, onText, onSend, view, older, notices })}
          label={label}
          head={<RoomTalkHead title={title} threads={threads} />}
          start={roomStart(name, startNoPc ?? mode === "no-pc")}
          notice={notice}
          {...(placeholder ? { placeholder } : {})}
          {...(tools ? { tools } : {})}
        />
      </section>
    </div>
  );
}

/** 止まった理由・つながっていない などの帯 */
export function TalkNotice({
  tone,
  title,
  children,
}: {
  tone: "warn" | "danger" | "info";
  title: string;
  children: ReactNode;
}) {
  return (
    <Callout tone={tone} title={title}>
      {children}
    </Callout>
  );
}
