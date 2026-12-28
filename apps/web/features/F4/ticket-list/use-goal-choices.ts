"use client";
// チケットに結ぶ目標の選び方（K-2053・D-032.6）：見える目標の全部（会社・グループ・自分）と、自主目標。
//   「今日やること」の［目標を選ぶ］と、目標の画面の「目標のないタスク」が同じ並びを使う。
//   口 listGoals は小窓を開いた時だけ読む。読めない時は知らせを出し、画面に在る目標だけを並べる
import { useQuery } from "@tanstack/react-query";
import { notify } from "@/components/k";
import { isBoard, type GoalBoard } from "@/features/V2/goals/answer";
import { byIdOf, goalTitle } from "@/features/V2/goals/goal-shape";
import type { GoalChoice } from "@/features/V2/today/dialogs";
import { ONCE } from "@/lib/api/once";
import { refusalText, send } from "./use-today";
import { GOAL_OWN, GOAL_PREFIX } from "./use-today-acts";

const OWN: GoalChoice = { value: GOAL_OWN, label: "自主目標にする", hint: "上と関係なく自分で決める" };

/** 目標の並び → 小窓の選ぶ物。最後に自主目標 */
export function goalChoicesOf(goals: readonly { id: string; title: string }[]): GoalChoice[] {
  return [...goals.map((g) => ({ value: `${GOAL_PREFIX}${g.id}`, label: g.title })), OWN];
}
/** 目標の画面の答え → 名前つきの並び（同じ題でも持ち主と期で見分けられる） */
export function namedGoals(board: Pick<GoalBoard, "rows" | "today">): { id: string; title: string }[] {
  const byId = byIdOf(board.rows);
  return board.rows.map((r) => ({
    id: r.id,
    title: goalTitle(r, r.parent_id ? byId.get(r.parent_id) : undefined, board.today),
  }));
}

/** 小窓を開いている間の選ぶ物。答えが来るまでと、読めない時は seen（画面に在る目標）を出す */
export function useGoalChoices(open: boolean, seen: readonly { id: string; title: string }[]): GoalChoice[] {
  const q = useQuery({
    queryKey: ["k2053", "choices"],
    enabled: open,
    queryFn: async () => {
      const r = await send("listGoals", { screenId: "tickets" });
      if (r.ok) return isBoard(r.data) ? namedGoals(r.data) : null;
      if (r.kind !== "unauthenticated") notify(refusalText(r), { type: "error" });
      return null;
    },
    ...ONCE,
    gcTime: 0,
  });
  return goalChoicesOf(q.data ?? seen);
}
