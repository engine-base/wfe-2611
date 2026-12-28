// チケットの「カンバン」の下絵（K-2050・D-207.1）。中身は flow.tsx（本体 /tickets?view=board と同じ部品に仮の値を渡す）
import type { V2Screen } from "@/features/V2/types";
import { BoardFlow, EmptyFlow, FailedFlow } from "./flow";

export const SCREEN: V2Screen = {
  id: "ticket-board",
  frame: "work",
  crumbs: [{ label: "チケット" }, { label: "カンバン" }],
  states: [
    { key: "default", label: "状態ごとの列", render: () => <BoardFlow /> },
    { key: "opened", label: "カードを開いている所（今の印）", render: () => <BoardFlow openNumber="EG-204" /> },
    { key: "more", label: "続きが在る", render: () => <BoardFlow hasMore /> },
    { key: "more-failed", label: "続きが読めない", render: () => <BoardFlow hasMore failed /> },
    { key: "none", label: "絞って 0 件", render: () => <BoardFlow rows={[]} /> },
    { key: "empty", label: "チケットがまだ 1 件も無い", render: () => <EmptyFlow canCreate /> },
    { key: "viewer", label: "見るだけの人で 0 件", render: () => <EmptyFlow canCreate={false} /> },
    { key: "failed", label: "読めない", render: () => <FailedFlow /> },
  ],
};
