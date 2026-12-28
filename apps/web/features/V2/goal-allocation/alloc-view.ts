// 目標の配分 /goals/:id/allocation（K-2053）：口 getGoalAllocation の答え ⇄ 下絵の部品の props。決まりの関数だけ
import type { GoalAllocation, GoalRow, ReceiverA } from "@/features/V2/goals/answer";
import { readNumber } from "@/features/V2/goals/goal-form";
import { numText, ownerName, rollupText } from "@/features/V2/goals/goal-shape";
import { MODE_TEXT } from "./edit";
import type { AllocOn, AllocRow, AllocStatus, AllocTotal, GoalAllocationViewProps, UnassignedRow } from "./views";

export const GOALS_PATH = "/goals";
const MEMBERS_PATH = "/members";
const CONNECT_PATH = "/setup/bridge";

/** 配る目標の名前（「営業 › 受注 10 件」） */
export const goalName = (g: GoalRow): string =>
  `${ownerName(g)} › ${g.title}${g.target_value === null ? "" : ` ${numText(g.target_value, g.unit, g.decimals)}`}`;

const statusOf = (r: ReceiverA, solo: boolean): AllocStatus => {
  if (r.child_goal_id === null) return { label: "まだ配っていない", tone: "neutral" };
  if (r.agreement === "waiting") return { label: "合意待ち", tone: "warning" };
  if (r.agreement === "declined") return { label: "断られた", tone: "danger" };
  return { label: solo ? "確定" : "成立", tone: "success" };
};
/** 自分と自分のAI のほかに配る先が無い（層も人もいない） */
export const isSolo = (a: Pick<GoalAllocation, "receivers">): boolean =>
  a.receivers.every((r) => r.owner_kind === "ai" || r.me);

const who = (r: ReceiverA): string => r.name ?? "名前なし";
function rowOf(r: ReceiverA, a: GoalAllocation, solo: boolean): AllocRow {
  const unit = r.unit ?? "";
  const amount = r.value === null ? "" : String(r.value);
  return {
    id: r.key,
    layer: r.me && r.owner_kind === "member" ? `${r.layer}（あなた）` : r.layer,
    who: who(r),
    amount,
    unit,
    done: r.actual ?? 0,
    target: r.value ?? a.goal.target_value ?? 1,
    doneText: r.child_goal_id === null ? "—" : `${numText(r.actual, null)} ／ ${numText(r.value, r.unit)}`,
    status: statusOf(r, solo),
  };
}

const asked = (a: GoalAllocation, state: ReceiverA["agreement"]): ReceiverA[] =>
  a.receivers.filter((r) => r.agreement === state);

function totalsOf(a: GoalAllocation): AllocTotal[] {
  const g = a.goal;
  const num = (v: number | null): string => numText(v, g.unit, g.decimals);
  const left = g.unallocated ?? 0;
  const waiting = asked(a, "waiting");
  const middle: AllocTotal =
    left > 0
      ? { label: "未配分", value: num(left), note: "配り切るまで赤で残ります", tone: "danger" }
      : waiting.length > 0
        ? {
            label: "合意待ち",
            value: `${waiting.length} 件`,
            note: `${waiting.map(who).join("・")}が受けるまで赤で残ります`,
            tone: "danger",
          }
        : { label: "未配分", value: num(g.unallocated ?? 0), note: "残っている分はありません", tone: "success" };
  return [
    { label: "配った", value: `${num(g.allocated ?? 0)} ／ ${num(g.target_value)}`, note: `${goalName(g)} のうち` },
    middle,
    { label: "積み上がり", value: num(g.actual_value), note: "下の目標の実績から" },
  ];
}

function unassignedOf(a: GoalAllocation): UnassignedRow[] {
  const g = a.goal;
  const given = a.receivers.filter((r) => r.child_goal_id !== null && r.value !== null);
  return [
    ...((g.unallocated ?? 0) > 0
      ? [
          {
            id: g.id,
            title: goalName(g),
            note:
              given.length === 0
                ? "まだ誰にも配っていません"
                : `${given.map((r) => `${who(r)} ${numText(r.value, r.unit)}`).join(" ＋ ")} を配っています`,
            amount: numText(g.unallocated, g.unit, g.decimals),
          },
        ]
      : []),
    ...[...asked(a, "waiting"), ...asked(a, "declined")].map((r) => ({
      id: r.key,
      title: `${who(r)} › ${g.title} ${numText(r.value, r.unit)}`,
      note:
        r.agreement === "waiting"
          ? "合意待ち。受けるまで未配分と同じ扱いです"
          : "断られました。数を直すか、ほかの人に配り直してください",
      amount: numText(r.value, r.unit),
    })),
  ];
}

export function allocationView(
  a: GoalAllocation,
  o: { on: AllocOn; busy: boolean; error?: string | undefined },
): GoalAllocationViewProps {
  const g = a.goal;
  const solo = isSolo(a);
  const waiting = asked(a, "waiting").map(who);
  return {
    goal: goalName(g),
    sub: solo
      ? "配る先は あなた と 自分のAI です"
      : g.owner_kind === "scope"
        ? "配れる人：グループのマネージャーと管理者"
        : "自分の目標を、自分のAI に配ります",
    primary: solo ? "この配分で確定する" : "配る",
    goalsHref: `${GOALS_PATH}?goal=${g.id}`,
    membersHref: MEMBERS_PATH,
    repairHref: CONNECT_PATH,
    rows: a.receivers.map((r) => rowOf(r, a, solo)),
    totals: totalsOf(a),
    unassigned: unassignedOf(a),
    visibility: a.visibility.map((v) => ({
      id: v.key,
      layer: v.label,
      showTo: v.show_to,
      down: v.down,
      side: v.side,
      editable: v.can_edit,
    })),
    // 単位が違うか、足すほかのつなぎ方をしている下の目標
    conversions: a.children
      .filter((c) => c.unit !== g.unit || c.rollup_kind !== "sum")
      .map((c) => ({
        id: c.id,
        from: goalName(g),
        to: goalName(c),
        how: rollupText(c),
        roll: c.rollup_kind ?? "none",
        factor: c.rollup_spec?.factor === undefined ? "" : String(c.rollup_spec.factor),
        note: c.rollup_spec?.note ?? "",
        editable: c.can_edit,
      })),
    modes: a.modes.map((m) => ({
      id: m.key,
      path: m.path,
      base: m.base,
      thisGoal: `${MODE_TEXT[a.hand_mode ?? m.base]}${m.key === "member" && waiting.length > 0 ? `（${waiting.join("・")}は合意待ち）` : ""}`,
      editable: m.can_edit,
    })),
    thisGoalMode: a.hand_mode,
    linkable: a.linkable.map((l) => ({ value: l.id, label: goalName(l) })),
    editable: a.can_edit,
    canLayers: a.can_layers,
    solo,
    on: o.on,
    busy: o.busy,
    ...(o.error ? { error: o.error } : {}),
  };
}

export type AllocBody = { ok: true; rows: { key: string; value: number | null }[] } | { ok: false; who: string };
/** 入れた数 → 口に送る行。変わった行と、断られた行（もう一度頼む）だけ。数でない字が在れば、その人の名前を返す */
export function allocRows(a: GoalAllocation, amounts: Readonly<Record<string, string>>): AllocBody {
  const rows: { key: string; value: number | null }[] = [];
  for (const r of a.receivers) {
    const text = amounts[r.key];
    const value = text === undefined ? r.value : readNumber(text);
    if (value === undefined || (value !== null && value < 0)) return { ok: false, who: who(r) };
    if (value !== r.value || (r.agreement === "declined" && value !== null)) rows.push({ key: r.key, value });
  }
  return { ok: true, rows };
}
