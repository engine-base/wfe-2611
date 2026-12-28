// 目標を改訂する /goals/:id/edit（K-2053）：口 getGoalRevision の答え → 下絵の部品の props と、口に送る体。決まりの関数だけ
import type { GoalRevision, GoalRow, GoalVersionA, LinkedTicketA } from "@/features/V2/goals/answer";
import { allocHref } from "@/features/V2/goals/board-parts";
import { readNumber } from "@/features/V2/goals/goal-form";
import { byIdOf, layerText, numText, ownerName, termText } from "@/features/V2/goals/goal-shape";
import type { CascadeRow, EditOn, GoalEditViewProps, HistoryRow, LinkedRow, ReviseDraft } from "./views";

const CONNECT_PATH = "/setup/bridge";
export const CHANGED = "目標が変わった";

const nameOf = (r: GoalRow): string => `${ownerName(r)} › ${r.title}`;
const layerOf = (r: GoalRow, rows: ReadonlyMap<string, GoalRow>, today: string): string =>
  layerText(r, r.parent_id ? rows.get(r.parent_id) : undefined, today);
/** まだ行き先を決めていないチケット（終えていない・この目標に結んでいるか、結んでいた物） */
export const undecided = (v: GoalRevision): LinkedTicketA[] => v.tickets.filter((t) => !t.done);

function cascadeRows(v: GoalRevision, today: string): CascadeRow[] {
  const byId = byIdOf(v.rows);
  const g = v.goal;
  const text = (r: GoalRow, n: number | null): string => numText(n, r.unit, r.decimals);
  if (v.cascade.length === 0) return [];
  return [
    {
      id: g.id,
      layer: layerOf(g, byId, today),
      changes: [
        v.target === g.target_value
          ? `${nameOf(g)} ${text(g, g.target_value)}`
          : `${nameOf(g)} ${text(g, g.target_value)} → ${text(g, v.target)}`,
      ],
      who: v.can_edit ? "あなたが決める" : "持ち主とマネージャーが決める",
    },
    ...v.cascade.flatMap((c): CascadeRow[] => {
      const r = byId.get(c.goal_id);
      if (!r) return [];
      return [
        {
          id: r.id,
          layer: layerOf(r, byId, today),
          changes: [`${nameOf(r)} ${text(r, c.from)} → ${text(r, c.to)}`],
          who: r.mine
            ? "あなたが持つ"
            : r.owner_kind === "scope"
              ? "グループに配り直す（合意を取る決まりなら、マネージャーが受けるまで合意待ち）"
              : "本人に配り直す（合意を取る決まりなら、受けるまで合意待ち）",
        },
      ];
    }),
  ];
}

const verText = (x: GoalVersionA): string => numText(x.target_value, x.unit);
/** 前の版との違い */
function whatOf(x: GoalVersionA, before: GoalVersionA | undefined, today: string): string {
  const term = (y: GoalVersionA): string => termText(y.period_start, y.period_end, today) || "期間なし";
  const reason = x.reason ? `（${x.reason}）` : "";
  if (!before) return `初版 ${verText(x)}${reason}`;
  const parts = [
    ...(x.title !== before.title ? [`題 ${before.title ?? "—"} → ${x.title ?? "—"}`] : []),
    ...(verText(x) !== verText(before) ? [`${verText(before)} → ${verText(x)}`] : []),
    ...(term(x) !== term(before) ? [`期間 ${term(before)} → ${term(x)}`] : []),
  ];
  return `${parts.join("・") || "中身の直し"}${reason}`;
}
const DAY = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});
function historyRows(versions: readonly GoalVersionA[], today: string): HistoryRow[] {
  return versions.map((x, i) => ({
    id: `v${x.version}`,
    version: `第 ${x.version} 版`,
    at: DAY.format(new Date(x.changed_at)),
    what: whatOf(x, versions[i + 1], today),
    by: x.by ?? "—",
    tasks:
      x.marked + x.looked === 0
        ? "—"
        : [x.marked > 0 ? `${x.marked} 件に印` : "", x.looked > 0 ? `${x.looked} 件は見直し済み` : ""]
            .filter(Boolean)
            .join(" · "),
  }));
}

const PLAN = { need: "課題", hypothesis: "仮説", measure: "施策" } as const;
function linkedRows(v: GoalRevision, today: string): LinkedRow[] {
  const byId = byIdOf(v.rows);
  return [
    ...undecided(v).map((t): LinkedRow => ({
      id: t.id,
      kind: "タスク",
      title: `${t.number} ${t.title}`,
      owner: t.owner ?? "担当なし",
      moves: t.can_move ? (v.targets.length > 0 ? ["retarget", "self", "stop"] : ["self", "stop"]) : [],
      dest: "担当の人が決める",
    })),
    ...v.rows
      .filter((r) => r.id !== v.goal.id && r.ended_at === null)
      .map((r) => ({
        id: r.id,
        kind: layerOf(r, byId, today),
        title: `${r.title} ${numText(r.target_value, r.unit, r.decimals)}`,
        owner: ownerName(r),
        moves: [],
        dest: "終了と同時に閉じる",
      })),
    ...v.plan.map((p) => ({
      id: p.id,
      kind: PLAN[p.kind],
      title: p.title,
      owner: p.owner_name ?? "—",
      moves: [],
      dest: "仮説と施策に残る",
    })),
  ];
}

/** 逆算の案の下の訳 */
function cascadeNoteOf(v: GoalRevision, canApply: boolean): string {
  if (v.cascade.length === 0)
    return "下に配った目標が無いので、逆算する物がありません。配ると、ここに配り直しの案が出ます。";
  if (!v.can_edit) return "この数を下に割り振った時の案です。";
  return canApply
    ? "いまの配り方の割合で割り直した案です。「この案で配る」を押すまで、下の数字は変わりません。"
    : "入れた数で割り直した案です。先に改訂すると、この案で配れます。";
}

export function editView(
  v: GoalRevision,
  o: { today: string; on: EditOn; busy: boolean; error?: string | undefined },
): GoalEditViewProps {
  const g = v.goal;
  const left = undecided(v);
  const byId = byIdOf(v.rows);
  const canApply = v.can_edit && v.cascade.length > 0 && v.target === g.target_value;
  const note = v.cascade_note;
  const settle = v.settle_note;
  const ended = v.ended_at !== null;
  const num = (r: GoalRow, n: number | null): string => numText(n, r.unit, r.decimals);
  return {
    goal: nameOf(g),
    sub: ended ? "この目標は終えています" : `次は第 ${v.version + 1} 版 · 前の版は残る`,
    aiName: v.ai_name,
    goalsHref: `/goals?goal=${g.id}`,
    allocationHref: allocHref(g.id),
    repairHref: CONNECT_PATH,
    today: o.today,
    draft: {
      amount: g.target_value === null ? "" : String(g.target_value),
      unit: g.unit ?? "",
      reason: "",
      term: { from: g.period_start, to: g.period_end },
    },
    primary: "改訂する",
    reviseNote: ended
      ? "この目標は終えています。数は直せません。"
      : v.can_edit
        ? "下の数字は自動では変わりません。改訂した後に、逆算の案で配り直せます。合意を取る相手は、受けるまで赤で残ります。"
        : "見るだけです。直せるのは、持ち主とグループのマネージャー、管理者です。",
    cascadeNote: cascadeNoteOf(v, canApply),
    ...(note?.state === "ready" && note.body
      ? { cascadeSay: `${v.ai_name}の案：${note.body.text}` }
      : note?.state === "failed"
        ? { cascadeSay: `${v.ai_name}は案を作れませんでした。もう一度頼めます。` }
        : {}),
    cascadeWait: note?.state === "pending",
    cascade: cascadeRows(v, o.today),
    impactAllocs: v.cascade.flatMap((c) => {
      const r = byId.get(c.goal_id);
      return r
        ? [{ id: r.id, layer: layerOf(r, byId, o.today), who: ownerName(r), now: num(r, c.from), next: num(r, c.to) }]
        : [];
    }),
    impactTasks: left
      .filter((t) => t.goal_id !== null)
      .map((t) => ({
        id: t.id,
        title: `${t.number} ${t.title}`,
        owner: t.owner ?? "担当なし",
        mark: t.changed ? CHANGED : "改訂すると印が付く",
      })),
    impactNote:
      "改訂すると、結んだタスクに「目標が変わった」の印が付きます。印は、そのタスクの目標を決め直すと消えます。下の数字は、逆算の案で配るか自分で配り直すまで変わりません。",
    end: {
      title: `${g.title} ${num(g, g.target_value)}`,
      note: [
        ownerName(g),
        termText(g.period_start, g.period_end, o.today) || "期間なし",
        `実績 ${num(g, g.actual_value)}`,
        ...(ended ? ["終えています"] : []),
      ].join(" · "),
      orphans: left.length,
    },
    linked: linkedRows(v, o.today),
    history: historyRows(v.versions, o.today),
    settle: {
      say:
        settle?.state === "ready" && settle.body
          ? settle.body.text
          : settle?.state === "failed"
            ? "振り分けの案を作れませんでした。もう一度頼めます。"
            : "",
      ready: settleItems(v).length > 0,
      wait: settle?.state === "pending",
    },
    on: o.on,
    busy: o.busy,
    editable: v.can_edit,
    canApply,
    aiStopped: !v.pc,
    ...(o.error ? { error: o.error } : {}),
  };
}

/** 振り分けの案のうち、まだ行き先を決めていなくて自分が動かせるチケットの分 */
export function settleItems(v: GoalRevision): { ticket_id: string; to: string; goal_id?: string }[] {
  const body = v.settle_note?.state === "ready" ? v.settle_note.body : null;
  const open = new Set(
    undecided(v)
      .filter((t) => t.can_move)
      .map((t) => t.id),
  );
  const targets = new Set(v.targets.map((t) => t.id));
  return (body?.items ?? [])
    .filter((i) => open.has(i.ticket_id) && (i.to !== "retarget" || (i.goal_id !== null && targets.has(i.goal_id))))
    .map((i) => ({ ticket_id: i.ticket_id, to: i.to, ...(i.goal_id ? { goal_id: i.goal_id } : {}) }));
}

/** 改訂の欄 → 口の体。変えた物だけ。数でない・終わりが先なら訳を返す */
export function reviseBody(
  v: GoalRevision,
  d: ReviseDraft,
): { ok: true; body: { version: number; [k: string]: unknown } } | { ok: false; text: string } {
  const g = v.goal;
  const target = readNumber(d.amount);
  if (target === undefined || (target !== null && target < 0))
    return { ok: false, text: "目標は 0 以上の数で入れてください" };
  const from = d.term?.from ?? null;
  const to = d.term?.to ?? null;
  if (from && to && to < from) return { ok: false, text: "終わりは始まりより後の日にしてください" };
  const unit = d.unit.trim();
  const change = {
    ...(target === g.target_value ? {} : { target_value: target }),
    ...(unit === (g.unit ?? "") ? {} : { unit: unit || null }),
    ...(from === g.period_start ? {} : { period_start: from }),
    ...(to === g.period_end ? {} : { period_end: to }),
  };
  if (Object.keys(change).length === 0)
    return { ok: false, text: "前の版と同じです。数か期間を直してから押してください" };
  return { ok: true, body: { version: v.version, ...change, ...(d.reason.trim() ? { reason: d.reason.trim() } : {}) } };
}
