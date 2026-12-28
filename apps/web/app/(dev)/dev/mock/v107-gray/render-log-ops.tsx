"use client";
// 記録の札「運営がしたこと」の下絵の描き手（K-1964・Kaname の中のチケット DEV-89）：本番の部品 LogPage に見本の値を渡すだけ（口は呼ばない）
import type { ReactNode } from "react";
import { LogPage, type LogEntry } from "@/features/F10/ws/log";

const WHO = "佐藤（Kaname の運営）";
const ENTRIES: readonly LogEntry[] = [
  { id: "1", when: "12/06 10:20", who: WHO, text: "ワークスペースの中を見るのを終えた" },
  {
    id: "2",
    when: "12/06 10:05",
    who: WHO,
    text: "ワークスペースの中を見た",
    reason: "問い合わせの調べ（一覧が開かない）",
  },
  { id: "3", when: "12/01 09:00", who: WHO, text: "入金を記録した（11 月分 ¥9,800）" },
  { id: "4", when: "11/20 14:12", who: WHO, text: "代わりにプランを変えた（無料 → チーム）" },
];

export function LogOps(): ReactNode {
  return (
    <main>
      <LogPage entries={ENTRIES} tab="ops" onTab={() => undefined} />
    </main>
  );
}
