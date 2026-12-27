// ナレッジ（取り込む）の下絵（K-2005）。管理の「取り込み」の画面（v2-import）をなくし、ナレッジの画面に「取り込む」を置いた形（決める人 2026-12-27）。
//   外枠の「いまの場所」は本体のナレッジ（id を knowledge にして、左のメニューのナレッジに印が付く）。下絵の鍵は v2-knowledge-import。
//   状態：いつもの形（確認待ち 3・取り込み済み 2）・取り込む小窓・自分のAI が読んでいる・案を確かめる・入れた後・読めなかった／形式が合わない・空・AI が止まっている
import type { V2Screen } from "@/features/V2/types";
import { KnowledgeImportFlow } from "./flow";
import { KI, KI_CHECK, KI_DIALOG, KI_EMPTY, KI_FAILED, KI_PUT, KI_READING, KI_STOPPED } from "./sample";

export const SCREEN: V2Screen = {
  id: "knowledge",
  frame: "work",
  crumbs: [{ label: "ナレッジ" }],
  states: [
    {
      key: "default",
      label: "読んだ結果が 3 件（確認待ち＝下書きのページ）・取り込み済みが 2 件",
      render: () => <KnowledgeImportFlow key="default" init={KI} />,
    },
    {
      key: "dialog",
      label: "取り込む（ファイルを入れる小窓・1 つ選んだ形）",
      render: () => <KnowledgeImportFlow key="dialog" init={KI_DIALOG} />,
    },
    {
      key: "reading",
      label: "自分のAI が読んでいる",
      render: () => <KnowledgeImportFlow key="reading" init={KI_READING} />,
    },
    {
      key: "check",
      label: "読んだ結果を確かめる（ページの案・下書き）",
      render: () => <KnowledgeImportFlow key="check" init={KI_CHECK} />,
    },
    {
      key: "put",
      label: "ナレッジに入れた後（下書きの印が取れ、取り込み済みに並ぶ）",
      render: () => <KnowledgeImportFlow key="put" init={KI_PUT} />,
    },
    {
      key: "failed",
      label: "読めなかった・形式が合わない（顧客リストは台帳へ）",
      render: () => <KnowledgeImportFlow key="failed" init={KI_FAILED} />,
    },
    { key: "empty", label: "まだ何も入れていない", render: () => <KnowledgeImportFlow key="empty" init={KI_EMPTY} /> },
    {
      key: "stopped",
      label: "AI が止まっている（入れた 1 件が読むのを待っている）",
      render: () => <KnowledgeImportFlow key="stopped" init={KI_STOPPED} />,
    },
  ],
};
