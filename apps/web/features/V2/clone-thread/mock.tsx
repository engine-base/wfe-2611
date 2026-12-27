// 会話（スレッド）の下絵（K-2006）。本番の会話（/ai/talk）と同じ形の中に、チケットから始まったやりとりをスレッドとして置く（決める人 2026-12-27）。
//   題・左のメニューのいまの場所・パンくずは同じ名前「高本のAI」（決める人 2026-12-27）。「話す」は頁の中のタブのいまの場所で、パンくずには足さない
//   （本体の /ai/talk は 題「高本のAI」・パンくず「高本のAI › 話す」。本体は変えていない）。メンバーの見え方は 3 つとも「佐藤のAI」。スマホ幅（767 以下）は 会話の一覧 → 行を押すと中身 →「‹」で一覧へ
import type { V2Screen } from "@/features/V2/types";
import { THREAD, THREAD_ASK, THREAD_EMPTY, THREAD_MEMBER } from "./sample";
import { THREAD_OPEN, THREAD_STOPPED, THREAD_TALK } from "./sample";
import { CloneThreadFlow } from "./flow";
import type { CloneThreadViewProps } from "./views";

/** 一覧の行を押した時に開く会話の中身（EG-152 のスレッド・EG-149 のスレッド・ふつうの会話） */
const ROOMS: readonly CloneThreadViewProps[] = [THREAD_OPEN, THREAD_ASK, THREAD_TALK];

export const SCREEN: V2Screen = {
  id: "clone-thread",
  frame: "work",
  crumbs: [{ label: "高本のAI" }],
  states: [
    {
      key: "default",
      label:
        "会話の一覧（ふつうの会話とスレッドが同じ並び）と、開いたスレッド（EG-152：2 回直して承認待ちへ・最後に覚えた事の 1 行）。スマホ幅は一覧だけ",
      render: () => <CloneThreadFlow key="THREAD" init={THREAD} rooms={ROOMS} />,
    },
    {
      key: "member",
      label: "メンバーの見え方：自分のAI（佐藤のAI）との会話とスレッドだけ",
      render: () => <CloneThreadFlow key="THREAD_MEMBER" init={THREAD_MEMBER} rooms={ROOMS} />,
      // 見ている人が佐藤なので、左のメニューとパンくずも「佐藤のAI」（題と同じ名前）
      viewer: { name: "佐藤", initial: "佐", id: "sato" },
      crumbs: [{ label: THREAD_MEMBER.name }],
    },
    {
      key: "talk",
      label: "ふつうの会話を開いた所（スレッドと同じ一覧・同じ吹き出しの並び）",
      render: () => <CloneThreadFlow key="THREAD_TALK" init={THREAD_TALK} rooms={ROOMS} />,
    },
    {
      key: "ask",
      label: "スレッドの中で、自分のAI が判断できず人に聞いている",
      render: () => <CloneThreadFlow key="THREAD_ASK" init={THREAD_ASK} rooms={ROOMS} />,
    },
    {
      key: "empty",
      label: "会話もスレッドもまだ無い",
      render: () => <CloneThreadFlow key="THREAD_EMPTY" init={THREAD_EMPTY} rooms={ROOMS} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている",
      render: () => <CloneThreadFlow key="THREAD_STOPPED" init={THREAD_STOPPED} rooms={ROOMS} />,
    },
    {
      key: "open",
      label: "スマホ幅：スレッドの行を押して中身を開いた所",
      render: () => <CloneThreadFlow key="THREAD_OPEN" init={THREAD_OPEN} rooms={ROOMS} />,
    },
  ],
};
