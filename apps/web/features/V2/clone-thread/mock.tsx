// 会話（スレッド）の下絵（K-2006）。本番の会話（/ai/talk）と同じ形の中に、チケットから始まったやりとりをスレッドとして置く（決める人 2026-12-27）。
//   題とパンくずは本番の会話に合わせる（題＝「高本のAI」・パンくず＝高本のAI › 話す）。スマホ幅（767 以下）は 会話の一覧 → 行を押すと中身 →「‹」で一覧へ
import type { V2Screen } from "@/features/V2/types";
import { THREAD, THREAD_ASK, THREAD_EMPTY, THREAD_MEMBER } from "./sample";
import { THREAD_OPEN, THREAD_STOPPED, THREAD_TALK } from "./sample";
import { CloneThreadView } from "./views";

export const SCREEN: V2Screen = {
  id: "clone-thread",
  frame: "work",
  crumbs: [{ label: "高本のAI" }, { label: "話す" }],
  states: [
    {
      key: "default",
      label:
        "会話の一覧（ふつうの会話とスレッドが同じ並び）と、開いたスレッド（EG-152：2 回直して承認待ちへ・最後に覚えた事の 1 行）。スマホ幅は一覧だけ",
      render: () => <CloneThreadView {...THREAD} />,
    },
    {
      key: "member",
      label: "メンバーの見え方：自分のAI（佐藤のAI）との会話とスレッドだけ",
      render: () => <CloneThreadView {...THREAD_MEMBER} />,
    },
    {
      key: "talk",
      label: "ふつうの会話を開いた所（スレッドと同じ一覧・同じ吹き出しの並び）",
      render: () => <CloneThreadView {...THREAD_TALK} />,
    },
    {
      key: "ask",
      label: "スレッドの中で、自分のAI が判断できず人に聞いている",
      render: () => <CloneThreadView {...THREAD_ASK} />,
    },
    { key: "empty", label: "会話もスレッドもまだ無い", render: () => <CloneThreadView {...THREAD_EMPTY} /> },
    { key: "stopped", label: "AI が止まっている", render: () => <CloneThreadView {...THREAD_STOPPED} /> },
    {
      key: "open",
      label: "スマホ幅：スレッドの行を押して中身を開いた所",
      render: () => <CloneThreadView {...THREAD_OPEN} />,
    },
  ],
};
