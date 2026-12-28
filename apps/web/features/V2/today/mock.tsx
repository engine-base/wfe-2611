// 「今日やること」の下絵（K-2037）。「タスク」と「今日」の画面はやめ、チケットの画面の見え方のタブにまとめた（決める人 2026-12-29・D-202.1）。
//   本体と同じ部品に仮の値（sample.ts）を渡すだけ。押したら次が出る所は flow.tsx が持つ
import { NoAccess } from "@/components/k";
import type { V2Screen } from "@/features/V2/types";
import { DigestFlow, EmptyFlow, QueueFlow, TicketsFrame, TodayFlow } from "./flow";
import { CLOSED, DAY, EVENING, MEMBER, MORNING, OTHER } from "./sample";

export const SCREEN: V2Screen = {
  id: "today",
  frame: "work",
  crumbs: [{ label: "チケット" }, { label: "今日やること" }],
  states: [
    { key: "default", label: "日中：今日やること", render: () => <TodayFlow key="day" init={DAY} /> },
    { key: "morning", label: "朝：今日やるチケットを選ぶ", render: () => <TodayFlow key="morning" init={MORNING} /> },
    {
      key: "evening",
      label: "残りを整理する",
      render: () => <TodayFlow key="evening" init={EVENING} edit="close" />,
    },
    { key: "closed", label: "今日を締めた後", render: () => <TodayFlow key="closed" init={CLOSED} /> },
    { key: "date", label: "別の日を選んだ所（9/11）", render: () => <TodayFlow key="date" init={OTHER} /> },
    { key: "member", label: "配られた分だけの人", render: () => <TodayFlow key="member" init={MEMBER} /> },
    { key: "blocked", label: "詰まっている", render: () => <QueueFlow key="blocked" part="blocked" /> },
    { key: "pool", label: "引き継げる仕事", render: () => <QueueFlow key="pool" part="pool" /> },
    { key: "orphan", label: "目標が決まっていないチケット", render: () => <QueueFlow key="orphan" part="orphan" /> },
    { key: "digest", label: "昨日の会話のまとめ", render: () => <DigestFlow /> },
    { key: "empty", label: "チケットがまだ 1 件も無い", render: () => <EmptyFlow /> },
    { key: "setup", label: "はじめの設定の前", render: () => <EmptyFlow setup /> },
    {
      key: "noaccess",
      label: "見られない人（タブは残る）",
      render: () => (
        <TicketsFrame>
          <NoAccess />
        </TicketsFrame>
      ),
    },
  ],
};
