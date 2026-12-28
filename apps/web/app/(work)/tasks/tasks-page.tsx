"use client";
// タスク /tasks（K-2017）：下絵 v2-tasks の部品に、口の値と押した時の動きを渡す入れ物。
//   道：?date=（日・形が違えば無い物）・?open=（開いている 1 件）・?view=（blocked・pool・orphan・digest）・?from=today（前の「今日」から来た）・?add=1（足す小窓）。
//   日を替える・1 件を開くは道を書き換えるだけ（頁ごと読み直さない）。選び・行き先は日ごとに作り直す（key＝日）。
//   どの形で出すかは screenOf（見られない・設定前・空・配られた分だけ・全部）。読む口は use-tasks.ts・書く口は use-task-acts.ts
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { LoadingBody, PageBody, PageHeader, notify } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ErrorState } from "@/components/k/states";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import { ApproveConfirm } from "@/features/F5/approve-complete/approve-confirm";
import { ReturnDialog } from "@/features/F5/approve-complete/return-dialog";
import { TaskActProvider } from "@/features/V2/tasks/act";
import { CapacityDialog, GoalDialog, LearnedDialog, RaiseDialog, type TaskChoice } from "@/features/V2/tasks/dialogs";
import { TITLE_ID, type TasksNavData, type TasksNavHrefs } from "@/features/V2/tasks/nav";
import {
  TasksDigestView,
  TasksEmptyView,
  TasksNoAccessView,
  TasksQueueView,
  TasksSetupView,
} from "@/features/V2/tasks/others";
import {
  approvalDetailOf,
  boardOf,
  detailOf,
  digestOf,
  dueText,
  findItem,
  ganttOf,
  groupsOf,
  leftOf,
  minutesText,
  modeOf,
  navOf,
  partsOf,
  queueOf,
  rowsOf,
  screenOf,
} from "@/features/V2/tasks/task-data";
import type { AiRow, QueueViewKey, TaskDay, TaskUi } from "@/features/V2/tasks/task-data";
import { TaskAddDialog, TasksView, type TaskAddData, type TaskHandoverData } from "@/features/V2/tasks/views";
import { refusalText, usePeople, useTasks, type People, type TasksApi } from "./use-tasks";
import {
  GOAL_NONE,
  GOAL_OWN,
  GOAL_PREFIX,
  MY_AI,
  isYmd,
  useDayActs,
  useDigestActs,
  useQueueActs,
  useRowId,
  useTaskDom,
  type DayActs,
} from "./use-task-acts";

const PATH = "/tasks";
const LABEL = "タスク";
const MOVED = "申し送り・朝の計画・夕方の整理・承認待ちは、この一覧の中にあります。";
/** 直すのは運営。1 件の中の知らせと同じ文を重ねない */
const STOPPED = "人が見る・押す物はそのままです。AI が拾う・配る・一次確認する部分だけが止まっています。";
const EMPTY_BODY =
  "最初の 1 件を足すと、ここに並びます。人の分も AI の分も同じ一覧に出て、どのタスクも目標か自主目標に紐づきます。";
const SETUP_BODY = "PC をつないで、自分のAIと話して、たたき台を作るところからです。10 分ほどで終わります。";
const WAIT_FAILED = "承認待ちを読み込めませんでした";
const PEOPLE_FAILED = "相手を読み込めませんでした。小窓を開き直してください";
const HANDOVER_NOTE = "引き継いでもらうと、相手に合意待ちが届きます。受けるまで、このタスクはあなたの分のままです。";
const DIGEST_EMPTY = {
  none: "まだまとめていません。タスクの一覧の［まとめる］から頼めます",
  pending: "まとめています。あなたの PC で読んでいるので、少し待つと出ます",
  failed: "まとめられませんでした。タスクの一覧の［まとめる］から、もう一度頼めます",
  unread: "まとめを読み込めませんでした。開き直してください",
} as const;
const MEMBER_COLS = [
  { key: "number", label: "番号" },
  { key: "title", label: "題名" },
  { key: "stage", label: "状態" },
  { key: "due", label: "期限" },
  { key: "time", label: "見込み" },
] as const;
const NAV_HREFS: TasksNavHrefs = {
  all: PATH,
  blocked: `${PATH}?view=blocked`,
  pool: `${PATH}?view=pool`,
  orphan: `${PATH}?view=orphan`,
};

type Params = Readonly<Partial<Record<"date" | "open" | "view", string | null>>>;
function hrefOf(p: Params): string {
  const q = new URLSearchParams();
  for (const k of ["date", "view", "open"] as const) {
    const v = p[k];
    if (v) q.set(k, v);
  }
  const s = q.toString();
  return s ? `${PATH}?${s}` : PATH;
}

/** 題だけの頁（読み中・読めない時） */
function Frame({ children }: { children: ReactNode }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title={LABEL} />
      {children}
    </PageBody>
  );
}
const LOADING = (
  <Frame>
    <LoadingBody shape="list" />
  </Frame>
);
/** 読めない時：正本の文と［もう一度］。読み直している間は押せない */
function Failed({ code, onReload }: { code: string; onReload: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const again = (): void => {
    setBusy(true);
    void onReload().finally(() => setBusy(false));
  };
  return (
    <Frame>
      <ErrorState code={code} acts={[again]} busy={busy} />
    </Frame>
  );
}

/** 選べる目標：自主目標・まだ決めない・道しるべの行に在る目標 */
function goalsOf(api: TasksApi): TaskChoice[] {
  const rows = api.queue?.q.rows ?? [];
  const found = new Map(rows.flatMap((r) => (r.goal ? [[r.goal.id, r.goal.title] as const] : [])));
  return [...found].map(([id, label]) => ({ value: `${GOAL_PREFIX}${id}`, label }));
}
const OWN: TaskChoice = { value: GOAL_OWN, label: "自主目標にする", hint: "上と関係なく自分で決める" };
const NONE: TaskChoice = { value: GOAL_NONE, label: "まだ決めない", hint: "行き先のないタスクとして赤で残ります" };

function navData(api: TasksApi, current: TasksNavData["current"]): TasksNavData {
  return api.queue ? navOf(api.queue.q.counts, current) : { current, blocked: null, pool: null, orphan: null };
}
function addDataOf(api: TasksApi, d: TaskDay, aiName: string, people: People | undefined): TaskAddData {
  const me = api.shell?.member;
  const others = (people ?? []).filter((p) => p.id !== me?.id).map((p) => ({ value: p.id, label: p.display_name }));
  const ai = api.notes?.letter.body?.asides?.add;
  return {
    title: "",
    nextMove: "",
    goals: [...goalsOf(api), OWN, NONE],
    goal: GOAL_NONE,
    owners: [{ value: me?.id ?? "", label: me?.name ?? "自分" }, ...others, { value: MY_AI, label: aiName }],
    owner: me?.id ?? "",
    estimate: "",
    due: d.date > d.today ? d.date : d.today,
    ...(ai ? { ai } : {}),
  };
}
function handoverDataOf(
  api: TasksApi,
  d: TaskDay,
  id: string,
  people: People | undefined,
): TaskHandoverData | undefined {
  const t = findItem(d, id);
  if (!t) return undefined;
  const due = dueText(t.due_on, d.today);
  const parts = [
    `${t.number} ${t.title}`,
    ...(due ? [`期限 ${due}`] : []),
    ...(t.estimate_minutes !== null ? [`見込み ${minutesText(t.estimate_minutes)}`] : []),
  ];
  const me = api.shell?.member.id;
  return {
    target: parts.join(" · "),
    people: (people ?? []).filter((p) => p.id !== me).map((p) => ({ value: p.id, label: p.display_name })),
    to: "",
    word: "",
    note: people === null ? PEOPLE_FAILED : HANDOVER_NOTE,
  };
}

/** 一日の流れの小窓（足す・引き継いでもらうは一覧の部品が持つ）：使える時間・取り消せない承認の確かめ・AI に戻す */
function DayDialogs({ api, acts, capacity }: { api: TasksApi; acts: DayActs; capacity: number | null }) {
  const { dialog, busy, errors, openDialog } = acts;
  const close = (): void => openDialog(null);
  if (dialog?.kind === "capacity")
    return (
      <CapacityDialog
        value={capacity === null ? "" : String(capacity)}
        busy={busy}
        onGo={acts.onCapacity}
        onClose={close}
        {...(errors["capacity"] ? { error: errors["capacity"] } : {})}
      />
    );
  if (dialog?.kind === "approve")
    return (
      <ApproveConfirm
        open
        irreversible
        cautions={[]}
        busy={busy}
        onOpenChange={(o) => {
          if (!o && !busy) close();
        }}
        onConfirm={() => void acts.sendApproval(dialog.id, dialog.said)}
      />
    );
  if (dialog?.kind !== "return") return null;
  const row = api.wait?.find((w) => w.id === dialog.id);
  return (
    <ReturnDialog
      approvalId={dialog.id}
      screenId="approvals"
      open
      onOpenChange={(o) => {
        if (!o) close();
      }}
      onDone={async () => {
        close();
        await api.reloadWait();
      }}
      onFailed={async (r) => {
        if (r.kind !== "unauthenticated") notify(refusalText(r), { type: "error" });
        await api.reloadWait();
      }}
      {...(row ? { target: [row.ticket_number, row.title].filter(Boolean).join(" ") } : {})}
    />
  );
}

interface BodyProps {
  api: TasksApi;
  d: TaskDay;
  /** 道の ?date=（今日なら null） */
  date: string | null;
  open: string | null;
  moved: boolean;
  addFirst: boolean;
  go: (href: string) => void;
  push: (href: string) => void;
}

/** 右の 1 件：承認待ちの行か、チケット */
function openedOf(p: BodyProps, ui: TaskUi, mode: ReturnType<typeof modeOf>) {
  const { api, d, open } = p;
  const x = { aiName: api.aiName, today: d.today };
  const row = open ? api.wait?.find((w) => w.id === open) : undefined;
  if (row) return approvalDetailOf(row, api.approval, x);
  const t = findItem(d, open);
  if (!t) return undefined;
  return detailOf(t, mode, ui, {
    ...x,
    me: api.shell?.member.name ?? "自分",
    timeline: api.timeline,
    run: t.delegated_to_clone ? api.run : null,
  });
}
const aiRowsOf = (d: TaskDay): AiRow[] => [...d.items, ...d.candidates].filter((t) => t.delegated_to_clone && !t.done);

/** 一覧（リスト・カンバン・ガント）。日ごとに作り直す */
function DayBody(p: BodyProps) {
  const { api, d, date, open, go } = p;
  const aiName = api.aiName ?? "AI";
  const link = (id: string): string => hrefOf({ date, open: id });
  const toOpen = (id: string | null): void => go(hrefOf({ date, open: id }));
  const rowOf = useRowId();
  const acts = useDayActs({
    api,
    d,
    aiName,
    open,
    rowOf,
    addFirst: p.addFirst,
    onOpen: toOpen,
    onDigest: () => p.push(hrefOf({ view: "digest" })),
  });
  useTaskDom({
    onCheck: (id, on) => (on ? acts.complete(id) : acts.undo(id)),
    onLink: (to) => {
      if (to.searchParams.has("add")) acts.openDialog({ kind: "add", parent: null });
      else (to.searchParams.has("view") ? p.push : go)(to.pathname + to.search);
    },
  });
  const { dialog, edit, errors, busy } = acts;
  const people = usePeople(dialog?.kind === "add" || dialog?.kind === "handover");
  const add = dialog?.kind === "add" ? addDataOf(api, d, aiName, people) : undefined;
  const hooks = { onClose: () => acts.openDialog(null), onAdd: acts.onAdd, onHandover: acts.onHandover, errors, busy };

  const screen = screenOf({
    forbidden: false,
    view: d.view,
    setupLeft: api.shell?.setup_left ?? 0,
    any: api.any ?? true,
  });
  if (screen === "setup") return <TasksSetupView body={SETUP_BODY} />;
  if (screen === "empty")
    return (
      <>
        <TasksEmptyView body={EMPTY_BODY} addHref={`${PATH}?add=1`} />
        {add ? <TaskAddDialog aiName={aiName} a={add} h={hooks} /> : null}
      </>
    );
  if (screen === "member") {
    // 確定する前は候補・確定した後は今日の分の残り
    const mine = d.plan.state === "open" ? d.candidates : leftOf(d);
    return (
      <TasksQueueView
        aiName={aiName}
        sub="あなたに配られたタスクを片づけます。次の一手を見て、終わったら終わりにします"
        {...(api.shell?.member.name ? { who: api.shell.member.name } : {})}
        badge="配られた分だけ"
        title="今日のタスク"
        rows={rowsOf(mine, { today: d.today, hrefOf: (id) => `/tickets/${id}` })}
        cols={MEMBER_COLS}
        search="番号・題名・次の一手で探す"
      />
    );
  }

  const mode = modeOf(d, edit);
  const ui: TaskUi = { picked: acts.picked, moves: acts.moves, open };
  const planned: TaskDay =
    acts.capacity === undefined ? d : { ...d, plan: { ...d.plan, capacity_minutes: acts.capacity } };
  const detail = openedOf(p, ui, mode);
  const who = { me: api.shell?.member.name ?? "自分", aiName };
  const handover = dialog?.kind === "handover" ? handoverDataOf(api, d, dialog.id, people) : undefined;
  const stopped = api.queueView === "blocked" && (api.queue?.q.rows ?? []).some((r) => r.reason?.kind === "stopped");
  return (
    <TaskActProvider value={acts.act}>
      <TasksView
        aiName={aiName}
        nav={navData(api, "all")}
        hrefs={NAV_HREFS}
        view="list"
        mode={mode}
        day={{ value: d.date, today: d.today }}
        onDay={(ymd) => go(hrefOf({ date: ymd && ymd !== d.today ? ymd : null }))}
        parts={partsOf(planned, api.notes, mode, ui, aiName)}
        groups={groupsOf(d, mode, ui, { aiName: api.aiName, wait: api.wait ?? [], ai: aiRowsOf(d), hrefOf: link })}
        {...(detail ? { detail } : {})}
        board={boardOf(d, api.stages, { ...who, open, hrefOf: (id) => `/tickets/${id}` })}
        gantt={ganttOf(d, api.stages, who)}
        mview={detail ? "detail" : "list"}
        openHref={open ? link(open) : hrefOf({ date })}
        backHref={hrefOf({ date })}
        {...(p.moved ? { moved: MOVED } : {})}
        {...(stopped ? { stopped: STOPPED } : {})}
        {...(acts.finished ? { finished: { text: `${acts.finished.number} ${acts.finished.title}` } } : {})}
        {...(add ? { add } : {})}
        {...(handover ? { handover } : {})}
        {...hooks}
        onFix={acts.onFix}
        {...(api.wait === null ? { empties: { wait: WAIT_FAILED } } : {})}
      />
      <DayDialogs api={api} acts={acts} capacity={planned.plan.capacity_minutes} />
    </TaskActProvider>
  );
}

/** 頁の中のリンクだけを拾う見え方（行の頭の印は出ないか、押しても口を呼ばない） */
const NO_CHECK = (): Promise<boolean> => Promise.resolve(false);

/** 詰まっている・引き継げる仕事・行き先のないタスク */
function QueueBody({
  api,
  today,
  view,
  go,
}: {
  api: TasksApi;
  today: string;
  view: QueueViewKey;
  go: (href: string) => void;
}) {
  const rowOf = useRowId();
  useTaskDom({ onCheck: NO_CHECK, onLink: (to) => go(to.pathname + to.search) });
  const acts = useQueueActs(api, rowOf);
  if (api.queue === undefined) return LOADING;
  if (api.queue === null) return <Failed code={PAGE_ERROR.loadFailed} onReload={api.reloadQueue} />;
  const { q, at } = api.queue;
  const aside = api.notes?.letter.body?.asides?.[view] ?? null;
  const target = q.rows.find((r) => r.id === acts.goalOf);
  return (
    <TaskActProvider value={acts.act}>
      <TasksQueueView
        key={view}
        aiName={api.aiName ?? "AI"}
        nav={navData(api, view)}
        hrefs={NAV_HREFS}
        {...queueOf(view, q, { aiName: api.aiName, today, now: at, aside })}
      />
      {target ? (
        <GoalDialog
          target={`${target.number} ${target.title}`}
          choices={[...goalsOf(api), OWN]}
          busy={acts.busy}
          onGo={acts.onGoal}
          onClose={acts.closeGoal}
          {...(acts.error ? { error: acts.error } : {})}
        />
      ) : null}
    </TaskActProvider>
  );
}

/** 昨日の会話から覚えたこと */
function DigestBody({ api, go }: { api: TasksApi; go: (href: string) => void }) {
  useTaskDom({ onCheck: NO_CHECK, onLink: (to) => go(to.pathname + to.search) });
  const acts = useDigestActs(api);
  if (!api.notesRead) return LOADING;
  const note = api.notes?.digest;
  if (!note || note.state !== "ready" || !note.body) {
    const empty = !note ? DIGEST_EMPTY.unread : note.state === "ready" ? DIGEST_EMPTY.failed : DIGEST_EMPTY[note.state];
    return <TasksDigestView range="" groups={[]} backHref={PATH} empty={empty} />;
  }
  const { dialog } = acts;
  const base = { busy: acts.busy, onClose: acts.close, ...(acts.error ? { error: acts.error } : {}) };
  return (
    <>
      <TasksDigestView {...digestOf(note.body, note.done_at)} backHref={PATH} onItem={acts.onItem} />
      {dialog?.kind === "fix" ? (
        <LearnedDialog {...base} title={dialog.item.title} note={dialog.item.note} onGo={acts.onFix} />
      ) : null}
      {dialog?.kind === "raise" ? (
        <RaiseDialog
          {...base}
          target={dialog.item.title}
          choices={(api.shell?.groups ?? []).map((g) => ({ value: g.id, label: g.name }))}
          value={dialog.item.raise_group_id ?? ""}
          onGo={acts.onRaise}
        />
      ) : null}
    </>
  );
}

function Body() {
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("date");
  const date = isYmd(asked) ? asked : null;
  const view = params.get("view");
  const open = params.get("open");
  const api = useTasks({ date, view, open });
  const go = useCallback((href: string) => router.replace(href as Route, { scroll: false }), [router]);
  const push = useCallback((href: string) => router.push(href as Route), [router]);

  const read = api.day;
  if (!read || read.kind === "wait") return LOADING;
  if (read.kind === "forbidden") return <TasksNoAccessView />;
  if (read.kind === "failed") return <Failed code={read.code} onReload={api.reloadDay} />;
  const d = read.data;
  if (view === "digest") return <DigestBody api={api} go={push} />;
  if (d.view !== "member" && (view === "blocked" || view === "pool" || view === "orphan"))
    return <QueueBody api={api} today={d.today} view={view} go={push} />;
  if (api.any === undefined) return LOADING;
  return (
    <DayBody
      key={d.date}
      api={api}
      d={d}
      date={date}
      open={open}
      moved={params.get("from") === "today"}
      addFirst={params.has("add")}
      go={go}
      push={push}
    />
  );
}

export function TasksPage() {
  return (
    <ShellFrame screen="tasks" crumbs={[{ label: LABEL }]}>
      <Body />
    </ShellFrame>
  );
}
