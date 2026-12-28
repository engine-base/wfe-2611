"use client";
// 目標 /goals（K-2053）の口。読む口は listGoals を 1 回と、グラフ・実績の小窓を開いた時の getGoalTrend（目標ごとに 1 回）。
//   自分のAI が着地を読んでいる間だけ 3 秒おきに読み直す。書く口は 1 度に 1 本（use-goal-write）
import { useCallback, useState } from "react";
import {
  isBoard,
  isTrend,
  type GoalBoard,
  type GoalRow,
  type GoalTrend,
  type ShowTo,
} from "@/features/V2/goals/answer";
import { createBody, updateBody, type GoalForm } from "@/features/V2/goals/goal-form";
import { readGoal, useGoalRead, useGoalWrite, type GoalRead } from "@/features/V2/goals/use-goal-write";
import { GOAL_OWN, GOAL_PREFIX } from "@/features/F4/ticket-list/use-today-acts";

export const SCREEN = "goals";

/** 開いている小窓 */
export type GoalWindow =
  | { kind: "add"; parent: string | null }
  | { kind: "fix" | "entry" | "show"; goal: string }
  | { kind: "link"; ticket: string };

export const useBoard = (): GoalRead<GoalBoard> | undefined =>
  useGoalRead(
    ["board"],
    () => readGoal("listGoals", { screenId: SCREEN }, isBoard),
    (b) => b.landing?.state === "pending",
  );

/** 目標 1 本の実績のグラフと記録。id が無い間は読まない */
export function useTrend(id: string | null): GoalTrend | null {
  const read = useGoalRead<GoalTrend | null>(["trend", id], async () =>
    id === null ? { kind: "ok", data: null } : readGoal("getGoalTrend", { params: { id }, screenId: SCREEN }, isTrend),
  );
  return read?.kind === "ok" ? read.data : null;
}

export function useGoalActs(onMade: (id: string) => void) {
  const write = useGoalWrite();
  const { run, clear } = write;
  const [open, setOpen] = useState<GoalWindow | null>(null);
  const show = useCallback(
    (w: GoalWindow | null) => {
      clear();
      setOpen(w);
    },
    [clear],
  );
  const close = useCallback(() => show(null), [show]);
  /** 小窓から送る：通ったら閉じる */
  const sendFrom = async (sent: ReturnType<typeof run>): Promise<Record<string, unknown> | null> => {
    const done = await sent;
    if (done) setOpen(null);
    return done;
  };
  return {
    ...write,
    open,
    show,
    close,
    add: async (f: GoalForm): Promise<void> => {
      const made = await sendFrom(
        run("createGoal", { body: createBody(f), screenId: SCREEN }, { say: "目標を足しました", inDialog: true }),
      );
      if (typeof made?.["id"] === "string") onMade(made["id"]);
    },
    fix: (f: GoalForm, r: GoalRow) =>
      void sendFrom(
        run(
          "updateGoal",
          { params: { id: r.id }, body: updateBody(f, r), screenId: SCREEN },
          { say: "目標を直しました", inDialog: true },
        ),
      ),
    showTo: (r: GoalRow, to: ShowTo | null) =>
      void sendFrom(
        run(
          "updateGoal",
          { params: { id: r.id }, body: { version: r.version, show_to: to }, screenId: SCREEN },
          { say: "見せる相手を変えました", inDialog: true },
        ),
      ),
    entry: (r: GoalRow, body: { occurred_on: string; value: number; note?: string }) =>
      void sendFrom(
        run(
          "recordGoalActual",
          { params: { id: r.id }, body, screenId: SCREEN },
          { say: "実績を入れました", inDialog: true },
        ),
      ),
    unentry: (id: string) =>
      void run("removeGoalActual", { params: { id }, screenId: SCREEN }, { say: "取り消しました", inDialog: true }),
    answer: (id: string, answer: "agree" | "decline") =>
      void run(
        "answerGoalAllocation",
        { params: { id }, body: { answer }, screenId: SCREEN },
        { say: answer === "agree" ? "目標を受けました" : "断りました。配った人の画面に出ます" },
      ),
    link: (ticket: string, value: string) =>
      void sendFrom(
        run(
          "setTicketTaskMark",
          {
            params: { id: ticket },
            body: value.startsWith(GOAL_PREFIX)
              ? { goal_state: "goal", goal_id: value.slice(GOAL_PREFIX.length) }
              : { goal_state: GOAL_OWN },
            screenId: SCREEN,
          },
          { say: "目標を決めました", inDialog: true },
        ),
      ),
    readLanding: () =>
      void run(
        "requestGoalNote",
        { body: { kind: "goal_landing" }, screenId: SCREEN },
        { say: "着地を読むのを頼みました" },
      ),
  };
}
export type GoalActs = ReturnType<typeof useGoalActs>;
