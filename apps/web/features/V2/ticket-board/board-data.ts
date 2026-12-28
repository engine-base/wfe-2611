// チケットの「カンバン」（K-2050・D-207.1）：一覧の口の行と、会社の状態の一覧を、共通の部品 Kanban（features/V2/kanban.tsx）の列とカードに直す。純な関数だけ。
//   列は状態の一覧の並び（position）・名前・色（color_key）のとおり。固定で書かない。
//   一覧に無い状態の行（開いている間に状態が消えた・足された）と状態の無い行は、後ろに列を足して出す（カードを落とさない）。
//   今日は渡された日付で決まる（自分の時計を読まない）
import { colorOf } from "@/components/k/color-of";
import type { ListItem } from "@/features/F4/ticket-list/use-ticket-list";
import { stuckOf, stuckText } from "@/features/F7/due/stuck";
import type { StageItem } from "@/features/F7/saved/use-list-names";
import type { KanbanCardData, KanbanDueData, KanbanLaneData } from "@/features/V2/kanban";
import { dueText } from "@/features/V2/today/today-text";

/** 列になる状態（マスタの 1 行のうち使う所） */
export type BoardStage = Pick<StageItem, "id" | "name" | "key" | "color_key" | "position">;

const DONE = "done";
/** 状態の無い行の列 */
const NO_STAGE = { id: "no-stage", name: "状態なし", key: null } as const;
const stageOf = (r: ListItem): NonNullable<ListItem["stage"]> => r.stage ?? NO_STAGE;

const laneOf = (s: NonNullable<ListItem["stage"]>): KanbanLaneData => ({
  id: s.id,
  name: s.name,
  color: colorOf(s),
  ...(s.key === DONE ? { done: true } : {}),
});

/** 列：状態の一覧の並び。その後ろに、一覧に無い状態の列（行に在る順） */
export function lanesOf(stages: readonly BoardStage[], rows: readonly ListItem[]): KanbanLaneData[] {
  const master = [...stages].sort((a, b) => a.position - b.position).map(laneOf);
  const known = new Set(master.map((l) => l.id));
  const others = new Map(
    rows
      .map(stageOf)
      .filter((s) => !known.has(s.id))
      .map((s) => [s.id, laneOf(s)] as const),
  );
  return [...master, ...others.values()];
}

function dueOf(r: ListItem, today: string): KanbanDueData | undefined {
  const day = dueText(r.due_on, today);
  if (day === undefined) return undefined;
  return {
    label: r.due_time ? `${day} ${r.due_time}` : day,
    ...(r.overdue ? { late: true } : {}),
    ...(r.due_on === today ? { today: true } : {}),
  };
}

function tagsOf(r: ListItem, stuck: boolean): NonNullable<KanbanCardData["tags"]> {
  const from = r.handed?.from.display_name.trim();
  return [
    ...(r.handed ? [{ label: from ? `渡された：${from}` : "渡された", tone: "progress" as const }] : []),
    ...(stuck ? [{ label: "詰まっています", tone: "danger" as const }] : []),
  ];
}

/** 行 → カード。openNumber＝窓に開いている番号 */
export function cardOf(r: ListItem, today: string, openNumber: string | null): KanbanCardData {
  const due = dueOf(r, today);
  const stuck = stuckOf(r.stuck);
  const reason = stuck ? stuckText(stuck) : "";
  const tags = tagsOf(r, stuck !== null);
  return {
    id: r.id,
    laneId: stageOf(r).id,
    number: r.number,
    title: r.title,
    href: `/tickets/${encodeURIComponent(r.id)}`,
    ...(due ? { due } : {}),
    ...(r.assignee
      ? {
          owner: {
            id: r.assignee.id,
            name: r.assignee.display_name,
            ...(r.delegated_to_clone ? { ai: true } : {}),
          },
        }
      : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(reason ? { line: reason } : {}),
    ...(stuck ? { alert: true } : {}),
    ...(r.number === openNumber ? { selected: true } : {}),
  };
}
