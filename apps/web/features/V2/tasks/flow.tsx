"use client";
// タスク /tasks の下絵の入れ物（K-2001）：押したら次が出る形にする。見た目だけの部品（views.tsx・others.tsx）に、いまの値と受け口を渡すだけ。
//   持つ物：開いている小窓（足す・引き継いでもらう）・終わりにした直後かどうか・いつの分を出すか。
//   ?state=add・handover・finished・date などの入口は、ここの最初の値として残す（mock.tsx が init で渡す）
import { useState, type ReactNode } from "react";
import { notify } from "@/components/k";
import { TaskActProvider } from "./act";
import { TASKS, TASKS_ADD, TASKS_FINISHED, TASKS_HANDOVER } from "./sample-day";
import { TasksView, type TasksViewProps } from "./views";

/** 押した後に出す知らせ（字ごと）。ここに無い字は「…を受けました」 */
const SAID: Readonly<Record<string, string>> = {
  送る: "送りました",
  承認して送る: "承認して送りました",
  直してから送る: "直す欄はまだありません。文面はそのままです",
  消す: "消しました",
  戻す: "戻しました",
  拾い直す: "拾い直しました",
  明日へ: "明日に回しました",
  来期に回す: "来期に回しました",
  今日に入れる: "今日のタスクに入れました",
  今日はやらない: "今日のタスクから外しました",
  今日はここまで: "今日はここまでにしました",
  起きたら続き: "次に開いた時に続きを出します",
  自分でやる: "あなたの分にしました",
  引き継ぐ: "引き継ぎました",
  今日を確定する: "今日のタスクを確定しました",
  まとめて反映: "まとめて反映しました",
  まとめる: "昨日の会話をまとめ始めました",
  今すぐ整理する: "残りの振り分け案を出しました",
};

const said = (label: string): void => {
  notify(SAID[label] ?? `「${label}」を受けました`, { description: "下絵なので、一覧の中身は変わりません。" });
};

/** 小窓を持たない見え方（詰まっている・引き継げる仕事・昨日の会話 など）：押したら知らせだけを出す */
export function TaskActs({ children }: { children: ReactNode }) {
  return <TaskActProvider value={said}>{children}</TaskActProvider>;
}

type Open = "add" | "handover" | null;

export function TasksFlow({ init }: { init: TasksViewProps }) {
  const [open, setOpen] = useState<Open>(init.add ? "add" : init.handover ? "handover" : null);
  const [done, setDone] = useState<boolean>(Boolean(init.finished));
  const [day, setDay] = useState(init.day);

  const act = (label: string): void => {
    if (open === "add") {
      setOpen(null);
      notify(label === "足す" ? "タスクを足しました" : `${init.aiName}に頼みました`, {
        description: "下絵なので、一覧の行は増えません。",
      });
      return;
    }
    if (open === "handover") {
      setOpen(null);
      notify(label === "引き継いでもらう" ? "引き継ぎを頼みました" : "担当を変えました", {
        description: "相手が受けるまで、このタスクはあなたの分のままです。",
      });
      return;
    }
    if (label === "タスクを足す" || label === "足す") return setOpen("add");
    if (label === "引き継いでもらう") return setOpen("handover");
    if (label === "終わりにする") {
      setDone(true);
      notify("終わりにしました");
      return;
    }
    if (label === "取り消す" && done) {
      setDone(false);
      notify("終わりを取り消しました");
      return;
    }
    said(label);
  };

  // 終わりにした直後：いつもの 1 件（見本の 1 件目）なら、行も完了の区画へ移した形を出す。ほかの 1 件は知らせだけ
  const fin = init.finished ?? TASKS_FINISHED.finished;
  const moved = done && !init.finished && init.detail === TASKS.detail;
  const view: TasksViewProps = {
    ...init,
    ...(moved ? { groups: TASKS_FINISHED.groups, detail: TASKS_FINISHED.detail } : {}),
    day,
    finished: done ? fin : undefined,
    add: open === "add" ? (init.add ?? TASKS_ADD.add) : undefined,
    handover: open === "handover" ? (init.handover ?? TASKS_HANDOVER.handover) : undefined,
  };
  return (
    <TaskActProvider value={act}>
      <TasksView
        {...view}
        onDay={(ymd) => {
          if (ymd) setDay({ value: ymd, today: init.day.today });
        }}
        onClose={() => setOpen(null)}
      />
    </TaskActProvider>
  );
}
