"use client";
// 自分の目標 /my-progress（K-2054）の口を呼ぶ。読むのは getMyProgress 1 本。書くのは K-2053 の口（自主目標を足す・実績を入れる・配られた目標に答える）で、通ったら 1 回読み直す
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { notify } from "@/components/k";
import type { GoalRow } from "@/features/V2/goals/goal-shape";
import { isObj } from "@/features/V2/hypotheses/answer";
import type { Body } from "@/features/V2/hypotheses/form-kit";
import type { ProgressForm } from "@/features/V2/my-progress/ops";
import { isMyProgress, type MyProgress } from "@/features/V2/my-progress/progress-shape";
import type { Read } from "@/features/F4/create-ticket/ledger-defs";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import { readOne, refusedText, useAiStopped, useFormWindow, useWrite, type FormWindow } from "../hypotheses/goal-api";

export const SCREEN = "my-progress";
const DONE: Readonly<Record<ProgressForm["kind"], string>> = {
  goal: "自主目標を足しました",
  entry: "実績を入れました",
  decline: "断りました",
};

function send(form: ProgressForm, body: Body) {
  const b = body as never;
  if (form.kind === "goal") return call("createGoal", { body: b, screenId: SCREEN });
  const params = { id: form.goal.id };
  return form.kind === "entry"
    ? call("recordGoalActual", { params, body: b, screenId: SCREEN })
    : call("answerGoalAllocation", { params, body: b, screenId: SCREEN });
}

export interface MyProgressApi extends FormWindow<ProgressForm> {
  read: Read<MyProgress> | undefined;
  repairHref: string | undefined;
  created: string | undefined;
  busy: boolean;
  submit: (body: Body) => void;
  agree: (g: GoalRow) => void;
}

export function useMyProgress(): MyProgressApi {
  const q = useQuery({
    queryKey: ["k2054", "my-progress"],
    queryFn: () => readOne(() => call("getMyProgress", { screenId: SCREEN }), isMyProgress),
    ...ONCE,
    gcTime: 0,
  });
  const ai = useAiStopped(SCREEN);
  const { busy, write } = useWrite();
  const [forms, setForm] = useFormWindow<ProgressForm>();
  const { form } = forms;
  const [created, setCreated] = useState<string>();
  const { refetch } = q;

  const submit = (body: Body): void => {
    if (!form) return;
    const { of } = form;
    void write(() => send(of, body)).then(async (w) => {
      if (!w) return;
      if (!w.ok) return setForm({ of, error: w });
      setForm(null);
      notify(DONE[of.kind]);
      await refetch();
      const id = of.kind === "goal" && isObj(w.data) ? w.data["id"] : undefined;
      if (typeof id === "string") setCreated(id);
    });
  };
  const agree = (g: GoalRow): void => {
    const body = { answer: "agree" } as never;
    void write(() => call("answerGoalAllocation", { params: { id: g.id }, body, screenId: SCREEN })).then((w) => {
      if (!w) return;
      if (w.ok) notify("この目標を受けました");
      else notify(refusedText(w), { type: "error" });
      void refetch();
    });
  };
  return {
    read: ai.pending ? undefined : q.data,
    repairHref: ai.repairHref,
    created,
    busy,
    ...forms,
    submit,
    agree,
  };
}
