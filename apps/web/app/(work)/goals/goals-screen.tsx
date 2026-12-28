"use client";
// 目標 /goals（K-2053）：下絵 v2-goals の部品 GoalsView に、口の答えと押した時の動きを渡す入れ物。
//   読み込み中・読めない時も題は出したまま（左のメニューは外枠が持つ）。見方と選んだ目標は道の ?tab= ?goal= に残す（読み直しても同じ所に戻る）
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorState, LoadingBody, NoAccess, PageBody, PageHeader } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { GOAL_OWN, GOAL_PREFIX } from "@/features/F4/ticket-list/use-today-acts";
import type { GoalBoard, GoalRow } from "@/features/V2/goals/answer";
import { allocHref } from "@/features/V2/goals/board-parts";
import { MENU, SUB, boardView, pickable, type BoardOn } from "@/features/V2/goals/board-view";
import { EntryDialog, GoalFormDialog, ShowDialog } from "@/features/V2/goals/dialogs";
import { formOf, newForm, ownerChoices, parentChoices } from "@/features/V2/goals/goal-form";
import { byIdOf, goalTitle } from "@/features/V2/goals/goal-shape";
import { GoalsEmptyView, GoalsView, type GoalsTab } from "@/features/V2/goals/views";
import { GoalDialog, type GoalChoice } from "@/features/V2/today/dialogs";
import { getToken } from "@/lib/api/client";
import { isBuilt } from "@/lib/built-routes";
import { SCREEN, useBoard, useGoalActs, useTrend, type GoalActs } from "./use-goals";

const PATH = "/goals";
const LABEL = "目標";
const TABS: readonly GoalsTab[] = ["tree", "flow", "timeline", "loose", "spent"];
const OWN: GoalChoice = { value: GOAL_OWN, label: "自主目標にする", hint: "上と関係なく自分で決める" };
const CHOOSE = "目標を 1 つ選んでください";

/** 道の ?tab= ?goal= を書き替える（口は呼び直さない） */
function keep(key: "tab" | "goal", value: string): void {
  const u = new URL(window.location.href);
  u.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", `${u.pathname}${u.search}`);
}

const nameOf = (board: GoalBoard, r: GoalRow): string =>
  goalTitle(r, r.parent_id ? byIdOf(board.rows).get(r.parent_id) : undefined, board.today);

function LinkWindow({ board, acts, ticket }: { board: GoalBoard; acts: GoalActs; ticket: string }) {
  const [unset, setUnset] = useState(false);
  const t = board.loose.find((x) => x.id === ticket);
  if (!t) return null;
  const error = unset ? CHOOSE : acts.error?.text;
  return (
    <GoalDialog
      target={`${t.number} ${t.title}`}
      choices={[...board.rows.map((r) => ({ value: `${GOAL_PREFIX}${r.id}`, label: nameOf(board, r) })), OWN]}
      busy={acts.busy}
      onGo={(v) => {
        setUnset(v === "");
        if (v !== "") acts.link(ticket, v);
      }}
      onClose={acts.close}
      {...(error ? { error } : {})}
    />
  );
}

/** 開いている小窓 1 つ */
function Windows({ board, acts }: { board: GoalBoard; acts: GoalActs }) {
  const { open } = acts;
  const entryId = open?.kind === "entry" ? open.goal : null;
  const trend = useTrend(entryId);
  if (!open) return null;
  const base = { busy: acts.busy, error: acts.error?.text, onClose: acts.close };
  if (open.kind === "link") return <LinkWindow key={open.ticket} board={board} acts={acts} ticket={open.ticket} />;
  if (open.kind === "add")
    return (
      <GoalFormDialog
        {...base}
        title="目標を足す"
        init={newForm(board, open.parent)}
        owners={ownerChoices(board)}
        parents={parentChoices(board.rows, board.today)}
        units={board.units}
        today={board.today}
        onGo={(f) => void acts.add(f)}
      />
    );
  const row = board.rows.find((r) => r.id === open.goal);
  if (!row) return null;
  const target = nameOf(board, row);
  if (open.kind === "fix")
    return (
      <GoalFormDialog
        {...base}
        title="目標を直す"
        target={target}
        init={formOf(row)}
        parents={parentsFor(board, row)}
        units={board.units}
        today={board.today}
        onGo={(f) => acts.fix(f, row)}
      />
    );
  if (open.kind === "entry")
    return (
      <EntryDialog
        {...base}
        row={row}
        today={board.today}
        entries={trend?.goal_id === row.id ? trend.entries : undefined}
        onGo={(v) => acts.entry(row, v)}
        onRemove={acts.unentry}
      />
    );
  const show = board.shows.find((s) => s.goal_id === row.id);
  return show ? (
    <ShowDialog {...base} target={target} now={show.show_to} rule={show.rule} onGo={(to) => acts.showTo(row, to)} />
  ) : null;
}
/** 直す小窓の上の目標：いまの上の目標が自分で直せない物でも、並びに残す（黙って外さない） */
function parentsFor(board: GoalBoard, row: GoalRow) {
  const all = parentChoices(board.rows, board.today, row.id);
  const up = board.rows.find((r) => r.id === row.parent_id);
  if (!row.parent_id || all.some((c) => c.value === row.parent_id)) return all;
  return [...all, { value: row.parent_id, label: up ? nameOf(board, up) : "いまの上の目標（あなたには見えません）" }];
}

function Opened({ board, tab: tab0, goal }: { board: GoalBoard; tab: GoalsTab; goal: string | null }) {
  const router = useRouter();
  const [tab, setTab] = useState(tab0);
  const [selected, setSelected] = useState(goal);
  const [pick, setPick] = useState(goal);
  const select = useCallback((id: string) => {
    setSelected(id);
    keep("goal", id);
  }, []);
  const acts = useGoalActs(select);
  const leads = board.groups.some((g) => g.can_edit);
  const picks = pickable(board.rows);
  const picked = tab === "flow" && leads ? ((picks.find((r) => r.id === pick) ?? picks[0])?.id ?? null) : null;
  const trend = useTrend(picked);
  const { show, answer, readLanding } = acts;
  const on: BoardOn = {
    add: (parent) => show({ kind: "add", parent }),
    menu: (id, item) => {
      if (item === MENU.hand) router.push(allocHref(id));
      else show({ kind: item === MENU.fix ? "fix" : "show", goal: id });
    },
    select,
    pick: setPick,
    tab: (t) => {
      setTab(t);
      keep("tab", t);
    },
    entry: (id) => show({ kind: "entry", goal: id }),
    answer,
    link: (ticket) => show({ kind: "link", ticket }),
    readLanding,
  };
  const view = boardView(board, { tab, selected, pick: picked, trend, built: isBuilt, busy: acts.busy }, on);
  return (
    <>
      {view ? (
        <GoalsView {...view} />
      ) : (
        <GoalsEmptyView
          aiName={board.ai_name}
          sub={SUB}
          onCreate={() => on.add(null)}
          readOnly={board.role === "viewer"}
        />
      )}
      <Windows board={board} acts={acts} />
    </>
  );
}

function Body({ tab, goal }: { tab: GoalsTab; goal: string | null }) {
  const read = useBoard();
  if (read?.kind === "ok") return <Opened board={read.data} tab={tab} goal={goal} />;
  if (read?.kind === "failed" && read.code === PAGE_ERROR.forbidden) return <NoAccess />;
  return (
    <PageBody labelledBy="goals-title">
      <PageHeader id="goals-title" title={LABEL} sub={SUB} />
      {read?.kind === "failed" ? <ErrorState code={read.code} /> : <LoadingBody />}
    </PageBody>
  );
}

export function GoalsScreen({ tab, goal }: { tab: string | null; goal: string | null }) {
  useEffect(() => {
    if (!getToken()) window.location.replace(`/login?next=${encodeURIComponent(PATH)}`);
  }, []);
  const first = useMemo(() => TABS.find((t) => t === tab) ?? "tree", [tab]);
  return (
    <ShellFrame screen={SCREEN} crumbs={[{ label: LABEL }]}>
      <Body tab={first} goal={goal} />
    </ShellFrame>
  );
}
