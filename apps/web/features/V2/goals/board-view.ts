// 目標 /goals（K-2053）：口 listGoals の答え → 下絵の部品 GoalsView の props。決まりの関数だけ（口を呼ばない・React を描かない）
//   押した時の動きは入れ物（app/(work)/goals/goals-screen.tsx）が on で渡す。押せない物は出さない
import type { GoalBoard, GoalRow, GoalTrend, LooseA, ShowTo } from "./answer";
import { allocHref, editHref, flowOf, ganttOf, planDetails, planNodes, spentOf, trendOf } from "./board-parts";
import { byIdOf, goalDetail, goalNodes, goalTitle, numText } from "./goal-shape";
import type { NodeAct, TreeNode } from "./tree";
import type { GoalLink, GoalsAi, GoalsLoose, GoalsMore, GoalsTab, GoalsViewProps } from "./views";

export const SUB = "会社から自分まで、目標値と実績を同じ画面で見て、届くかを判断します。";
export const MENU = { fix: "直す", hand: "配る", show: "見せる相手を変える" } as const;
const GROUPS_PATH = "/workspace/members/groups";
const CONNECT_PATH = "/setup/bridge";
const HYPOTHESES_PATH = "/hypotheses";
const MY_PROGRESS_PATH = "/my-progress";

export interface BoardAsk {
  tab: GoalsTab;
  /** 選んでいる行（目標でない行の時もある） */
  selected: string | null;
  /** グラフの目標 */
  pick: string | null;
  trend: GoalTrend | null;
  built: (path: string) => boolean;
  busy: boolean;
}
export interface BoardOn {
  add: (parentId: string | null) => void;
  menu: (id: string, item: string) => void;
  select: (id: string) => void;
  pick: (id: string) => void;
  tab: (tab: GoalsTab) => void;
  entry: (id: string) => void;
  answer: (id: string, answer: "agree" | "decline") => void;
  link: (ticketId: string) => void;
  readLanding: () => void;
}

/** 配れる目標か：グループの目標と、自分の目標（自分のAI へ） */
export const canHand = (r: GoalRow): boolean =>
  r.can_edit && r.ended_at === null && (r.owner_kind === "scope" || (r.owner_kind === "member" && r.mine));
/** 受ける・断るを押せるか：配られた本人か、そのグループのマネージャー */
export const canAnswer = (r: GoalRow): boolean =>
  r.agreement === "waiting" && (r.owner_kind === "scope" ? r.can_edit : r.owner_kind === "member" && r.mine);
/** グラフに出す目標（目標値か実績が在る物） */
export const pickable = (rows: readonly GoalRow[]): GoalRow[] =>
  rows.filter((r) => r.target_value !== null || r.actual_value !== null);

function actsOf(r: GoalRow, ask: BoardAsk, on: BoardOn): NodeAct[] {
  const { busy } = ask;
  return [
    ...(canAnswer(r)
      ? ([
          { label: "受ける", variant: "primary", busy, onPress: () => on.answer(r.id, "agree") },
          { label: "断る", variant: "ghost", busy, onPress: () => on.answer(r.id, "decline") },
        ] as const)
      : []),
    ...(r.can_edit && r.actual_from === "manual" ? [{ label: "実績を入れる", onPress: () => on.entry(r.id) }] : []),
    ...(canHand(r) ? [{ label: "配る", href: allocHref(r.id), variant: "ghost" } as const] : []),
    ...(r.can_edit ? [{ label: "改訂する", href: editHref(r.id), variant: "ghost" } as const] : []),
    ...(r.mine && !r.can_edit && ask.built(MY_PROGRESS_PATH)
      ? [{ label: "自分の目標へ", href: MY_PROGRESS_PATH }]
      : []),
  ];
}

const WHY: Readonly<Record<LooseA["why"], string>> = {
  ended: "つないでいた目標が終わった",
  undecided: "目標が決まっていない",
  unset: "足したときに目標を決めなかった",
};
/** まだ配っていない目標値を持つ目標 */
const leftOf = (rows: readonly GoalRow[]): GoalRow[] => rows.filter((r) => (r.unallocated ?? 0) > 0);

function looseOf(board: GoalBoard, handHref: string | undefined, on: BoardOn): GoalsLoose {
  const byId = byIdOf(board.rows);
  const left = leftOf(board.rows);
  const more = board.loose_count - board.loose.length;
  return {
    numbers: left.map((r) => ({
      key: r.id,
      goal: goalTitle(r, r.parent_id ? byId.get(r.parent_id) : undefined, board.today),
      target: numText(r.target_value, r.unit, r.decimals),
      allocated: numText(r.allocated, r.unit, r.decimals),
      rest: numText(r.unallocated, r.unit, r.decimals),
    })),
    numbersNone: "ありません。下に配った目標は、配り切られています。",
    ...(left[0] && canHand(left[0])
      ? { allocHref: allocHref(left[0].id) }
      : handHref && left.length === 0
        ? { allocHref: handHref }
        : {}),
    tasks: board.loose.map((t) => ({
      key: t.id,
      title: `${t.number} ${t.title}`,
      why: WHY[t.why],
      owner: t.owner ?? "担当なし",
      ...(t.can_move ? {} : { fixed: true }),
    })),
    taskCount: board.loose_count,
    note: `${board.loose_count} 件。目標につながるか、やめるまで、ここに赤で残します。${more > 0 ? `期限の近い ${board.loose.length} 件を出しています。` : ""}`,
    onLink: on.link,
  };
}

/** 着地の読み：まだ・作っている・読めた・失敗。PC がつながっていなければ押す物を出さない */
export function landingOf(
  board: Pick<GoalBoard, "ai_name" | "landing" | "pc">,
  busy: boolean,
  read: () => void,
): GoalsAi {
  const { landing } = board;
  const text =
    landing?.state === "pending"
      ? "このままの着地を読んでいます。読み終わると、ここに出ます。"
      : landing?.state === "ready" && landing.body
        ? landing.body.text
        : landing?.state === "failed"
          ? "着地を読めませんでした。もう一度頼めます。"
          : "まだ着地を読んでいません。頼むと、目標と実績から、このままだとどこに着くかと、手を打つ所を書きます。";
  const act = !board.pc
    ? []
    : landing?.state === "pending"
      ? [{ label: "読んでいます", busy: true }]
      : [{ label: landing?.state === "ready" ? "もう一度読む" : "着地を読んでもらう", busy, onPress: read }];
  return { name: board.ai_name, text, acts: act };
}

function moreOf(
  board: GoalBoard,
  nodes: readonly TreeNode[],
  details: GoalsViewProps["tree"]["details"],
  handHref: string | undefined,
  ask: BoardAsk,
  on: BoardOn,
): GoalsMore {
  const byId = byIdOf(board.rows);
  const picks = pickable(board.rows);
  const picked = picks.find((r) => r.id === ask.pick) ?? picks[0];
  const names = picks.map((r) => goalTitle(r, r.parent_id ? byId.get(r.parent_id) : undefined, board.today));
  const graph =
    picked && ask.trend && ask.trend.goal_id === picked.id
      ? trendOf(picked, ask.trend)
      : {
          trend: null,
          bars: null,
          reading: picked ? "グラフを読んでいます。" : "目標値か実績のある目標が、まだありません。",
        };
  const gantt = ganttOf(board, nodes);
  return {
    flow: {
      title: "目標値の配り方と、実績の積み上がり方",
      sub: "左の箱の目標値を右の箱に配り、右の箱の実績が左の箱に積み上がります",
      board: {
        ...flowOf(board),
        note: "箱の頭の字は親とのつなぎ方です。単位が同じ親子は「そのまま足す」、単位が変わる親子は「変換して足す」か「足さない（つなぐだけ）」。未配分があれば点線の箱で出ます。",
        ...(handHref ? { allocHref: handHref } : {}),
      },
      picks: names,
      pick: picked ? (names[picks.indexOf(picked)] ?? "") : "",
      onPick: (i) => {
        const r = picks[i];
        if (r) on.pick(r.id);
      },
      ...graph,
    },
    timeline: gantt
      ? {
          label: "目標と施策のタイムライン",
          ...gantt,
          nodes,
          details,
          selectedId: gantt.rows.some((r) => r.id === ask.selected) ? (ask.selected ?? "") : (gantt.rows[0]?.id ?? ""),
          note: "目標（親）→ 仮説（子）→ 施策・タスク（孫）を、チケットと同じガントでたどります。棒か行を押すと、中身が横に出ます。",
        }
      : null,
    loose: looseOf(board, handHref, on),
    spent: spentOf(board.spend),
  };
}

const uniq = (names: readonly string[]): string[] => [...new Set(names)];

/** 目標が 1 本も無ければ null（空の画面を出す） */
export function boardView(board: GoalBoard, ask: BoardAsk, on: BoardOn): GoalsViewProps | null {
  if (board.rows.length === 0) return null;
  const { rows, today } = board;
  const byId = byIdOf(rows);
  const viewer = board.role === "viewer";
  const leads = board.groups.some((g) => g.can_edit);
  const nodes = [...goalNodes(rows, today), ...planNodes(board)];
  const shows = new Map(board.shows.map((s) => [s.goal_id, s.show_to ?? s.rule] as const satisfies [string, ShowTo]));
  const details = {
    ...Object.fromEntries(
      rows.map((r) => [r.id, goalDetail(r, rows, today, { tickets: board.tickets, shows, acts: actsOf(r, ask, on) })]),
    ),
    ...planDetails(board, ask.built(HYPOTHESES_PATH) ? HYPOTHESES_PATH : null),
  };
  const selectedId = nodes.some((n) => n.id === ask.selected)
    ? (ask.selected ?? "")
    : ((rows.find((r) => r.mine) ?? rows[0])?.id ?? "");
  const at = byId.get(selectedId);
  // 配る先：選んだ目標。まだ選んでいなければ、配り切れていない目標（最初に出す行は自分の目標なので使わない）
  const chosen = byId.get(ask.selected ?? "");
  const hand = chosen && canHand(chosen) ? chosen : (leftOf(rows).find(canHand) ?? rows.find(canHand));
  const left = leftOf(rows).filter((r) => r.can_edit);
  const primary: GoalLink | undefined = viewer
    ? undefined
    : leads && hand
      ? { label: left.length > 0 ? "配分する" : "配分を見直す", href: allocHref(hand.id) }
      : { label: leads ? "目標を足す" : "自主目標を足す", onPress: () => on.add(null) };
  const secondary: GoalLink[] = viewer
    ? []
    : [
        ...(primary?.href ? [{ label: "目標を足す", onPress: () => on.add(null) }] : []),
        ...(board.role === "admin" && ask.built(GROUPS_PATH) ? [{ label: "グループを足す", href: GROUPS_PATH }] : []),
        ...(at?.can_edit ? [{ label: "改訂する", href: editHref(at.id) }] : []),
      ];
  const names = uniq(nodes.filter((n) => n.kind === "goal").map((n) => n.layer));
  const units = uniq(rows.map((r) => r.unit ?? "").filter(Boolean));
  return {
    tab: ask.tab,
    sub: SUB,
    ...(primary ? { primary } : {}),
    secondary,
    onTab: on.tab,
    tree: {
      title: leads ? "会社から自分まで" : "あなたに見える目標",
      sub: `目標 ${rows.length} 本 · ${today.replaceAll("-", "/")} 時点`,
      layers: names,
      groups: uniq(
        rows.filter((r) => r.owner_kind === "scope" && r.parent_id !== null).map((r) => r.owner_name ?? ""),
      ).filter(Boolean),
      nodes,
      details,
      selectedId,
      closedIds: [],
      ...(units.length > 1
        ? {
            foot: "単位は目標ごとに違います。親子で単位が変わるところは「変換して足す」か「足さない（つなぐだけ）」でつないでいます。",
          }
        : {}),
      acts: {
        menuOf: (n) => {
          const r = byId.get(n.id);
          return r ? [MENU.fix, ...(canHand(r) ? [MENU.hand] : []), MENU.show] : [];
        },
        onAdd: (n) => on.add(n.id),
        onMenu: (n, item) => on.menu(n.id, item),
        onSelect: on.select,
      },
    },
    ...(leads ? { more: moreOf(board, nodes, details, hand ? allocHref(hand.id) : undefined, ask, on) } : {}),
    ...(leads
      ? {}
      : {
          notice:
            "層ごとの「見せる相手」の決まりで、あなたに見える目標だけが出ています。グループに配られた目標と、自分の分が見えます。",
        }),
    ...(left.length > 0
      ? {
          unallocatedAlert: `${left.map((r) => `${r.title} ${numText(r.unallocated, r.unit, r.decimals)}`).join("・")}が誰にも配られていません。未配分は赤で出し、配り終わるまで消えません。`,
        }
      : {}),
    ...(viewer ? {} : { ai: landingOf(board, ask.busy, on.readLanding) }),
    ...(viewer || board.pc ? {} : { stoppedRepairHref: CONNECT_PATH }),
  };
}
