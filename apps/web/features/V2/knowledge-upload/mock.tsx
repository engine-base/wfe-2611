// ナレッジ（作成でアップロード）の下絵（K-2005）。ナレッジの取り込みは別の画面にせず、本体の「作成」（木の「＋」＝ページかフォルダを足す）の中に
//   「ファイルをアップロードする」を置いた形（決める人 2026-12-27）。前の下絵 v2-knowledge-import「ナレッジ（取り込む）」（取り込んだものの表）はなくした。
//   外枠の「いまの場所」は本体のナレッジ（id を knowledge にして、左のメニューのナレッジに印が付く）。下絵の鍵は v2-knowledge-upload。
//   パンくずは、ページを開いている間「ナレッジ › その頁の見出し」（題とパンくずの終わりが同じ名前・入れ物 flow.tsx が足す）。左のメニューは「ナレッジ」。
//   状態：いつものナレッジ・作成の小窓・アップロードの小窓・自分のAI が読んでいる・案の入った下書き・書き終えた後・読めなかった・形式が合わない・AI が止まっている
import type { V2FrameIo, V2Screen } from "@/features/V2/types";
import { KnowledgeUploadFlow } from "./flow";
import { KU, KU_ADD, KU_CHECK, KU_DIALOG, KU_FAILED, KU_MISMATCH, KU_PUT, KU_READING, KU_STOPPED } from "./sample";

export const SCREEN: V2Screen = {
  id: "knowledge",
  frame: "work",
  crumbs: [{ label: "ナレッジ" }],
  states: [
    {
      key: "default",
      label: "いつものナレッジ（木の「＋」から作る。「自分」の棚に、アップロードした下書きが 3 枚）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="default" init={KU} io={io} />,
    },
    {
      key: "add",
      label: "作成の小窓（ページかフォルダを足す）の中に「ファイルをアップロードする」",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="add" init={KU_ADD} io={io} />,
    },
    {
      key: "dialog",
      label: "ファイルをアップロードする小窓（1 つ選んだ形）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="dialog" init={KU_DIALOG} io={io} />,
    },
    {
      key: "reading",
      label: "アップロードした下書きを 自分のAI が読んでいる",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="reading" init={KU_READING} io={io} />,
    },
    {
      key: "check",
      label: "読んだ案の入った下書きを確かめる（本体の書いている形）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="check" init={KU_CHECK} io={io} />,
    },
    {
      key: "put",
      label: "書き終えた後（木の下書きの印が取れ、読む形になる）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="put" init={KU_PUT} io={io} />,
    },
    {
      key: "failed",
      label: "読めなかった（下書きは残り、上に 1 行）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="failed" init={KU_FAILED} io={io} />,
    },
    {
      key: "mismatch",
      label: "形式が合わない（顧客リストは台帳へ。下書きの上に 1 行）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="mismatch" init={KU_MISMATCH} io={io} />,
    },
    {
      key: "stopped",
      label: "AI が止まっている（アップロードした 1 件が読むのを待っている）",
      render: (io?: V2FrameIo) => <KnowledgeUploadFlow key="stopped" init={KU_STOPPED} io={io} />,
    },
  ],
};
