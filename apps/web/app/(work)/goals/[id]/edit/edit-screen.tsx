"use client";
// 目標を改訂する /goals/:id/edit（K-2053）：下絵 v2-goal-edit の部品に、口の答えと押した時の動きを渡す入れ物。
//   読む口は getGoalRevision。数を書き替えると、少し待ってその数の逆算の案を読み直す（書かない）。自分のAI が案を作る間だけ 3 秒おきに読む。
//   終了・やめる（チケットを消す）は確かめの小窓を挟む
import { useEffect, useRef, useState } from "react";
import { Confirm } from "@/components/k";
import { isRevision, type GoalRevision } from "@/features/V2/goals/answer";
import { readNumber } from "@/features/V2/goals/goal-form";
import { readGoal, useGoalRead, useGoalWrite } from "../../use-goal-write";
import { editView, reviseBody, settleItems, undecided } from "@/features/V2/goal-edit/edit-view";
import { GoalEditView, type EditOn } from "@/features/V2/goal-edit/views";
import { GoalDialog } from "@/features/V2/today/dialogs";
import { todayJst } from "@/features/V2/records/answer";
import { GoalFrame } from "../../goal-frame";

const SCREEN = "goal-edit";
/** 数を打ち終わったとみなすまで */
const WAIT_MS = 400;
const TARGET_MAX = 1e15;

type Asking = { kind: "retarget" | "stop"; ticket: string } | { kind: "end" | "settle" };

function Opened({ v, preview }: { v: GoalRevision; preview: (target: string | null) => void }) {
  const { run, busy, error, clear } = useGoalWrite();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [bad, setBad] = useState<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const params = { id: v.goal_id };
  const close = () => {
    clear();
    setBad(undefined);
    setAsking(null);
  };
  const move = async (items: ReturnType<typeof settleItems>, say: string) => {
    // 契約の型は並びの中身の形を持たない（items の 1 つの形は口が確かめる）
    const body = { items } as never;
    const done = await run("moveGoalLinks", { params, body, screenId: SCREEN }, { say });
    if (done) setAsking(null);
  };
  const askAi = (kind: "goal_cascade" | "goal_settle") =>
    void run("requestGoalNote", { body: { kind, goal_id: v.goal_id }, screenId: SCREEN }, { say: "案を頼みました" });
  const on: EditOn = {
    preview: (amount) => {
      clearTimeout(timer.current);
      const n = readNumber(amount);
      const ok = typeof n === "number" && n >= 0 && n < TARGET_MAX;
      timer.current = setTimeout(
        () => preview(ok && n !== v.goal.target_value ? String(Number(n.toFixed(6))) : null),
        WAIT_MS,
      );
    },
    revise: (draft) => {
      const r = reviseBody(v, draft);
      setBad(r.ok ? undefined : r.text);
      if (!r.ok) return;
      void run(
        "reviseGoal",
        { params, body: r.body, screenId: SCREEN },
        { say: `第 ${v.version + 1} 版として残しました`, inDialog: true },
      ).then((done) => {
        if (done) preview(null);
      });
    },
    apply: () =>
      void run(
        "applyGoalCascade",
        { params, body: { version: v.version }, screenId: SCREEN },
        { say: "逆算の案で配りました。合意を取る相手は、受けるまで合意待ちで残ります" },
      ),
    askCascade: () => askAi("goal_cascade"),
    move: (id, to) => {
      if (to === "retarget" || to === "stop") return setAsking({ kind: to, ticket: id });
      if (to === "self") void move([{ ticket_id: id, to }], "自主のタスクにしました");
    },
    end: () => setAsking({ kind: "end" }),
    settle: () => (settleItems(v).length > 0 ? setAsking({ kind: "settle" }) : askAi("goal_settle")),
  };
  const ticket = asking && "ticket" in asking ? undecided(v).find((t) => t.id === asking.ticket) : undefined;
  const items = settleItems(v);
  const stops = items.filter((i) => i.to === "stop").length;
  const onOpenChange = (open: boolean) => (open ? undefined : close());
  return (
    <>
      <GoalEditView {...editView(v, { today: todayJst(), on, busy, error: bad ?? error?.text })} />
      {asking?.kind === "retarget" && ticket ? (
        <GoalDialog
          target={`${ticket.number} ${ticket.title}`}
          choices={v.targets.map((t) => ({ value: t.id, label: t.label }))}
          busy={busy}
          {...(bad ? { error: bad } : {})}
          onGo={(goal) => {
            if (goal === "") return setBad("目標を 1 つ選んでください");
            setBad(undefined);
            void move([{ ticket_id: ticket.id, to: "retarget", goal_id: goal }], "付け替えました");
          }}
          onClose={close}
        />
      ) : null}
      {asking?.kind === "stop" && ticket ? (
        <Confirm
          open
          onOpenChange={onOpenChange}
          busy={busy}
          title={`${ticket.number} ${ticket.title} をやめますか`}
          description="タスクを消します。30 日のあいだは、管理者がチケットの画面から戻せます。"
          confirmLabel="やめる（消す）"
          cancelLabel="もどる"
          onConfirm={() => void move([{ ticket_id: ticket.id, to: "stop" }], "やめました")}
        />
      ) : null}
      {asking?.kind === "settle" ? (
        <Confirm
          open
          onOpenChange={onOpenChange}
          busy={busy}
          tone={stops > 0 ? "danger" : "primary"}
          title={`${items.length} 件の行き先をまとめて決めますか`}
          description={`付け替え ${items.filter((i) => i.to === "retarget").length} 件・自主 ${items.filter((i) => i.to === "self").length} 件・やめる ${stops} 件です。`}
          {...(stops > 0 ? { caution: ["「やめる」のタスクは消えます（30 日のあいだは戻せます）"] } : {})}
          confirmLabel="まとめて決める"
          onConfirm={() => void move(items, "まとめて決めました")}
        />
      ) : null}
      {asking?.kind === "end" ? (
        <Confirm
          open
          onOpenChange={onOpenChange}
          busy={busy}
          title={`${v.goal.title} を終了しますか`}
          description="消さずに、終了日を付けて残します。下に配った目標も一緒に終わります。"
          {...(undecided(v).length > 0
            ? { caution: [`行き先を決めていないタスク ${undecided(v).length} 件は、決めるまで赤で残ります`] }
            : {})}
          confirmLabel="終了する"
          onConfirm={() =>
            void run(
              "endGoal",
              { params, body: { version: v.version }, screenId: SCREEN },
              { say: "目標を終えました" },
            ).then(() => setAsking(null))
          }
        />
      ) : null}
    </>
  );
}

export function EditScreen({ id }: { id: string }) {
  const [target, setTarget] = useState<string | null>(null);
  const read = useGoalRead(
    ["revision", id, target],
    () =>
      readGoal(
        "getGoalRevision",
        { params: { id }, ...(target === null ? {} : { query: { target } }), screenId: SCREEN },
        isRevision,
      ),
    (v) => v.cascade_note?.state === "pending" || v.settle_note?.state === "pending",
    true,
  );
  return (
    <GoalFrame screen={SCREEN} path={`/goals/${id}/edit`} title="目標を改訂する" titleId="goal-edit-title" read={read}>
      {(v) => <Opened key={v.version} v={v} preview={setTarget} />}
    </GoalFrame>
  );
}
