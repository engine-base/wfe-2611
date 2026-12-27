"use client";
// タスクの画面で、行き先の無い押す物（送る・終わりにする・足す など）を押した時の受け口（K-2001）。
//   見た目だけの部品（rows.tsx の Acts・views.tsx・day.tsx）は、押された字をここへ渡すだけ。何が起きるかは入れ物（flow.tsx）が決める。
//   受け口が無い所（入れ物の外）では、前と同じく描くだけ
import { createContext, useContext } from "react";

/** 押された物の字を受ける */
export type TaskActFn = (label: string) => void;

const TaskActContext = createContext<TaskActFn | null>(null);

export const TaskActProvider = TaskActContext.Provider;

/** 押された字を渡す先（入れ物の外では null） */
export function useTaskAct(): TaskActFn | null {
  return useContext(TaskActContext);
}
