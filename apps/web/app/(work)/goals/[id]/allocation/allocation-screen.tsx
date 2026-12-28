"use client";
// 目標の配分 /goals/:id/allocation（K-2053）：下絵 v2-goal-allocation の部品に、口の答えと押した時の動きを渡す入れ物。
//   読む口は getGoalAllocation を 1 回。書いたら読み直す（配った数・合計・状態はサーバーが数え直す）
import { notify } from "@/components/k";
import { isAllocation, type GoalAllocation } from "@/features/V2/goals/answer";
import { readGoal, useGoalRead, useGoalWrite } from "../../use-goal-write";
import { allocRows, allocationView } from "@/features/V2/goal-allocation/alloc-view";
import { GoalAllocationView, type AllocOn } from "@/features/V2/goal-allocation/views";
import { GoalFrame } from "../../goal-frame";

const SCREEN = "goal-allocation";
const IN_DIALOG = { inDialog: true } as const;

function Opened({ a }: { a: GoalAllocation }) {
  const write = useGoalWrite();
  const { run, clear } = write;
  const params = { id: a.goal_id };
  const on: AllocOn = {
    send: async (amounts) => {
      const body = allocRows(a, amounts);
      if (!body.ok) {
        notify(`${body.who} に配る数を、0 以上の数で入れてください`, { type: "error" });
        return false;
      }
      if (body.rows.length === 0) {
        notify("変えた数がありません。配る数を直してから押してください", { type: "error" });
        return false;
      }
      const sent = await run("allocateGoal", {
        params,
        // 契約の型は並びの中身の形を持たない（rows の 1 行の形は口が確かめる）
        body: { alloc_version: a.alloc_version, rows: body.rows } as never,
        screenId: SCREEN,
      });
      return sent !== null;
    },
    visibility: async (row) => {
      const v = a.visibility.find((x) => x.key === row.id);
      const body = {
        key: row.id,
        version: v?.version ?? 0,
        show_to: row.showTo,
        ...(row.down ? { down: row.down } : {}),
        ...(row.side ? { side: row.side } : {}),
      };
      return (
        (await run("setGoalLayerRule", { body, screenId: SCREEN }, { say: "見せる範囲を変えました", ...IN_DIALOG })) !==
        null
      );
    },
    link: async (d) => {
      const known = [...a.children, ...a.linkable].find((g) => g.id === d.goal);
      const body = {
        version: known?.version ?? 1,
        ...(known?.parent_id === a.goal_id ? {} : { parent_id: a.goal_id }),
        rollup_kind: d.roll,
        ...(d.factor === null ? {} : { factor: d.factor }),
        note: d.note,
      };
      const args = { params: { id: d.goal }, body, screenId: SCREEN };
      return (await run("updateGoal", args, { say: "つなぎ方を決めました", ...IN_DIALOG })) !== null;
    },
    mode: async (row, v) => {
      const m = a.modes.find((x) => x.key === row.id);
      if (v.base !== row.base) {
        const body = { key: row.id, version: m?.version ?? 0, hand_mode: v.base };
        if (!(await run("setGoalLayerRule", { body, screenId: SCREEN }, IN_DIALOG))) return false;
      }
      if (v.thisGoal !== a.hand_mode) {
        const body = { version: a.version, hand_mode: v.thisGoal };
        if (!(await run("updateGoal", { params, body, screenId: SCREEN }, IN_DIALOG))) return false;
      }
      notify("配り方を決めました");
      return true;
    },
    layer: async (label) =>
      (await run("createLayer", { body: { label }, screenId: SCREEN }, { say: "層を足しました", ...IN_DIALOG })) !==
      null,
    unit: async (u) => {
      const body = { label: u.label, decimals: u.decimals, ...(u.symbol ? { symbol: u.symbol } : {}) };
      return (
        (await run("createGoalUnit", { body, screenId: SCREEN }, { say: "単位を作りました", ...IN_DIALOG })) !== null
      );
    },
    clear,
  };
  return (
    <GoalAllocationView {...allocationView(a, { on, busy: write.busy, error: write.error?.text })} aiStopped={!a.pc} />
  );
}

export function AllocationScreen({ id }: { id: string }) {
  const read = useGoalRead(["allocation", id], () =>
    readGoal("getGoalAllocation", { params: { id }, screenId: SCREEN }, isAllocation),
  );
  return (
    <GoalFrame
      screen={SCREEN}
      path={`/goals/${id}/allocation`}
      title="目標の配分"
      titleId="goal-allocation-title"
      read={read}
    >
      {(a) => <Opened a={a} />}
    </GoalFrame>
  );
}
