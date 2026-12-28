"use client";
// タスク /tasks の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts・sample-day.ts。
//   前の「今日」の画面はここにまとめた（申し送り・朝の計画・朝の候補・夕方の整理・承認待ちの群は一覧の中・day.tsx）。
//   動かない段：見出し（タスクと補足の行）・道しるべ・知らせ・見え方の切り替え（リスト／カンバン／ガント）。その下だけが流れる（PageBody fixed・k-fixed）。
//   リスト：見え方のタブのすぐ下に、区画のタブ（今日のタスク・承認待ち・高本のAIの候補 など。件数つき・同じ Tabs）。選んだ区画の表だけを出す。
//     その下が三画面（左に一覧・右に選んだ 1 件・列ごとに別々に流れる・1023 以下は一覧 → 行を押すと中身 →「一覧へ」）
//   カンバン：状態の一覧から列を描く（features/V2/kanban.tsx）／ガント：チケットのガントと同じ部品（features/F7/gantt の GanttChart）。
//   767 以下はガントを出さず「リストかカンバンで見てください」の案内を出す（この画面にカレンダーは無い）
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button, Callout, Dialog, PageBody, PageHeader } from "@/components/k";
import { Radio, RadioGroup, Select, Tabs } from "@/components/k";
import { TextArea, TextField, TextLink, type TabItem } from "@/components/k";
import { GanttChart, type GanttRow } from "@/features/F7/gantt/views";
import { type GanttScale, type LegendStage } from "@/features/F7/gantt/views";
import { Panes } from "@/features/V2/detail";
import { Kanban, type KanbanCardData, type KanbanLaneData } from "@/features/V2/kanban";
import { ListBand } from "@/features/V2/list-table";
import { Bar, Note, Stack } from "@/features/V2/parts";
import { TabsScroll } from "@/features/V2/tabs-scroll";
import { DayAfter, DayHead, DayTop, type TaskDayParts } from "./day";
import { TaskDetail } from "./detail";
import { narrowGroups, taskBand, useTaskFilter } from "./filter";
import { TaskGroupBody, type TaskDayData } from "./list";
import { soon } from "@/features/V2/soon";
import { useTaskAct } from "./act";
import { TITLE_ID, TasksNav, type TasksNavData, type TasksNavHrefs } from "./nav";
import { AiBox } from "./rows";
import { type AiSayData, type TaskDetailData } from "./rows";
import { type TaskGroupData } from "./rows";
import "./tasks.css";

export type TasksViewKey = "list" | "board" | "gantt";
/** カンバンの中身：列になる状態の一覧（会社の設定の並び）と、カード */
export interface TasksBoardData {
  lanes: readonly KanbanLaneData[];
  cards: readonly KanbanCardData[];
  note: string;
}
/** ガントの中身（チケットのガントの部品にそのまま渡す） */
export interface TasksGanttData {
  rows: readonly GanttRow[];
  stages: readonly LegendStage[];
  range: { start: Date; end: Date };
  today: Date;
  /** 期限なしの件数 */
  noDateCount: number;
  summary: string;
}
export interface TaskAddData {
  title: string;
  nextMove: string;
  goals: readonly { value: string; label: string; hint?: string }[];
  goal: string;
  owners: readonly { value: string; label: string }[];
  owner: string;
  estimate: string;
  due: string;
  /** 自分のAIの候補の文（在る時だけ出す） */
  ai?: string;
}
/** 足す小窓で入れた値（goal・owner は選んだ value） */
export interface TaskAddValues {
  title: string;
  nextMove: string;
  goal: string;
  owner: string;
  estimate: string;
  due: string;
}
/** 引き継いでもらう小窓で入れた値（to は選んだ相手の value） */
export interface TaskHandoverValues {
  to: string;
  word: string;
}
export interface TaskHandoverData {
  target: string;
  /** load・free・how＝今週の負荷・手が空く時・渡り方（3 つとも在る人だけ、名前の下に出す） */
  people: readonly { value: string; label: string; load?: string; free?: string; how?: string }[];
  to: string;
  word: string;
  note: string;
}
export interface TasksViewProps {
  aiName: string;
  nav: TasksNavData;
  view: TasksViewKey;
  /** day＝日中に片づける／morning＝朝に候補から決める／evening＝夕方に残りを整理する */
  mode: "day" | "morning" | "evening";
  /** いつの分を出すか（今日のほか、日を選べる） */
  day: TaskDayData;
  onDay?: (ymd: string | null) => void;
  /** 一日の流れで一覧に足す物（申し送り・朝の計画・昨日の会話・見込みと使える時間・夕方） */
  parts: TaskDayParts;
  groups: readonly TaskGroupData[];
  detail?: TaskDetailData;
  board: TasksBoardData;
  gantt: TasksGanttData;
  /** 1023 以下でどちらを出すか（一覧 → 行を押すと中身）。広い幅は両方出る */
  mview: "list" | "detail";
  /** 選んだ行を押して中身を開く先・中身から一覧へ戻る先（1023 以下） */
  openHref: string;
  backHref: string;
  /** 前の「今日」の画面から来た時の知らせ（今日はタスクにまとめた） */
  moved?: string;
  /** AI が止まっている時の知らせ（人の分はそのまま進められる。直すのは運営なので、直す画面への入口は置かない） */
  stopped?: string;
  /** 終わりにした直後の知らせと、自分のAIが出す次の案 */
  finished?: { text: string; ai?: AiSayData };
  add?: TaskAddData;
  handover?: TaskHandoverData;
  /** 小窓（足す・引き継いでもらう）を閉じる（×・Esc・外を押した時） */
  onClose?: () => void;
  /** 道しるべの行き先（渡さなければ下絵の道） */
  hrefs?: TasksNavHrefs;
  /** 足す小窓の［足す］（ai＝false）・［<AI>にやらせる］（ai＝true）を押した時。渡さなければ、押された字を受け口へ渡すだけ */
  onAdd?: (v: TaskAddValues, ai: boolean) => void;
  /** 引き継いでもらう小窓の［引き継いでもらう］（pass）・［担当だけ変える（指示）］（distribute）を押した時 */
  onHandover?: (v: TaskHandoverValues, kind: "pass" | "distribute") => void;
  /** 小窓の欄の下に出す訳（欄の name → 文） */
  errors?: Readonly<Record<string, string>>;
  /** 答えを待っている間（見出しの右と小窓の押す物を押せなくする） */
  busy?: boolean;
  /** 朝の計画の［直す］を押した時（渡した時は押せる） */
  onFix?: () => void;
  /** 行の無い区画に出す字（区画の鍵 → 文。無い区画は「いまは 0 件です。」） */
  empties?: Readonly<Record<string, string>>;
}

/** 小窓に渡す、本体の頁からの受け口 */
type DialogHooks = Pick<TasksViewProps, "onClose" | "onAdd" | "onHandover" | "errors" | "busy">;
const errOf = (errors: DialogHooks["errors"], name: string): { error?: string } => {
  const e = errors?.[name];
  return e ? { error: e } : {};
};

/** 足す小窓（一覧の外＝まだ 1 件も無い画面からも、本体の頁がこれを開く） */
export function TaskAddDialog({ aiName, a, h }: { aiName: string; a: TaskAddData; h: DialogHooks }) {
  const act = useTaskAct();
  const { onClose, onAdd, errors, busy = false } = h;
  const [v, setV] = useState<TaskAddValues>({
    title: a.title,
    nextMove: a.nextMove,
    goal: a.goal,
    owner: a.owner,
    estimate: a.estimate,
    due: a.due,
  });
  const set = (patch: Partial<TaskAddValues>) => setV((prev) => ({ ...prev, ...patch }));
  const press = (label: string, ai: boolean) => () => {
    if (onAdd) onAdd(v, ai);
    else act?.(label);
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      title="タスクを足す"
      subtitle="必ず目標か自主目標に紐づけます"
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={press(`${aiName}にやらせる`, true)}>
            {`${aiName}にやらせる`}
          </Button>
          <Button disabled={busy} onClick={press("足す", false)}>
            足す
          </Button>
        </>
      }
    >
      <Stack>
        <TextField
          label="やること"
          name="title"
          required
          value={v.title}
          onChange={(e) => set({ title: e.target.value })}
          {...errOf(errors, "title")}
        />
        <TextField
          label="次の一手"
          name="next"
          value={v.nextMove}
          onChange={(e) => set({ nextMove: e.target.value })}
        />
        <RadioGroup legend="どの目標に" name="goal" value={v.goal} onValueChange={(goal) => set({ goal })}>
          {a.goals.map((g) => (
            <Radio key={g.value} value={g.value} {...(g.hint ? { description: g.hint } : {})}>
              {g.label}
            </Radio>
          ))}
        </RadioGroup>
        <Select
          label="担当"
          name="owner"
          options={[...a.owners]}
          value={v.owner}
          onValueChange={(owner) => set({ owner: owner ?? a.owner })}
        />
        <TextField
          label="見込み時間"
          name="estimate"
          value={v.estimate}
          onChange={(e) => set({ estimate: e.target.value })}
          {...errOf(errors, "estimate")}
        />
        <TextField
          label="期限"
          name="due"
          required
          value={v.due}
          onChange={(e) => set({ due: e.target.value })}
          {...errOf(errors, "due")}
        />
        {a.ai ? (
          <AiBox name={aiName} kicker="候補">
            {a.ai}
          </AiBox>
        ) : null}
      </Stack>
    </Dialog>
  );
}

function HandoverDialog({ h, hooks }: { h: TaskHandoverData; hooks: DialogHooks }) {
  const act = useTaskAct();
  const { onClose, onHandover, errors, busy = false } = hooks;
  const [v, setV] = useState<TaskHandoverValues>({ to: h.to, word: h.word });
  const press = (label: string, kind: "pass" | "distribute") => () => {
    if (onHandover) onHandover(v, kind);
    else act?.(label);
  };
  const toError = errors?.["to"];
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      size="connect"
      title="引き継いでもらう"
      subtitle="誰の目標かは変わりません。実績は元の人の目標に積みます"
      target={h.target}
      actions={
        <>
          <Button variant="outlined" disabled={busy} onClick={press("担当だけ変える（指示）", "distribute")}>
            担当だけ変える（指示）
          </Button>
          <Button disabled={busy} onClick={press("引き継いでもらう", "pass")}>
            引き継いでもらう
          </Button>
        </>
      }
    >
      <Stack>
        <RadioGroup
          legend={h.people.some((p) => p.load) ? "誰に（今週の負荷を見てから）" : "誰に"}
          name="to"
          value={v.to}
          onValueChange={(to) => setV((prev) => ({ ...prev, to }))}
        >
          {h.people.map((p) => (
            <Radio
              key={p.value}
              value={p.value}
              {...(p.load && p.free && p.how
                ? { description: `今週 ${p.load} · 手が空くのは ${p.free} · ${p.how}` }
                : {})}
            >
              {p.label}
            </Radio>
          ))}
        </RadioGroup>
        {toError ? <Note>{toError}</Note> : null}
        <TextArea
          label="ひとこと"
          name="word"
          value={v.word}
          onChange={(e) => setV((prev) => ({ ...prev, word: e.target.value }))}
          {...errOf(errors, "word")}
        />
        <Note>{h.note}</Note>
      </Stack>
    </Dialog>
  );
}

/** 見出しの右の押す物：日中＝足す／朝＝今日を確定する／夕方＝1 件ずつ・案どおりに整理する。押された字は受け口（act.tsx）へ渡す */
function HeadActions({ mode, aiName, busy }: { mode: TasksViewProps["mode"]; aiName: string; busy: boolean }) {
  const act = useTaskAct();
  const on = (label: string) => (act ? () => act(label) : undefined);
  if (mode === "morning")
    return (
      <Button disabled={busy} onClick={on("今日を確定する")}>
        今日を確定する
      </Button>
    );
  if (mode === "evening")
    return (
      <>
        <Button variant="outlined" disabled={busy} onClick={on("1 件ずつ")}>
          1 件ずつ
        </Button>
        <Button disabled={busy} onClick={on(`${aiName}の案どおりに整理する`)}>
          {`${aiName}の案どおりに整理する`}
        </Button>
      </>
    );
  return (
    <Button icon={<Plus aria-hidden="true" size={16} />} disabled={busy} onClick={on("タスクを足す")}>
      タスクを足す
    </Button>
  );
}

/** 選んだ行に、行を押して中身を開く先を付ける */
function withOpen(groups: readonly TaskGroupData[], href: string): TaskGroupData[] {
  return groups.map((g) => ({ ...g, rows: g.rows.map((r) => (r.selected ? { ...r, href } : r)) }));
}

/** ガント：チケットのガントと同じ部品。目盛り（日・週・月）はその場で替えられる */
function GanttPanel({ g }: { g: TasksGanttData }) {
  const [scale, setScale] = useState<GanttScale>("day");
  return (
    <GanttChart
      rows={g.rows}
      stages={g.stages}
      scale={scale}
      onScale={setScale}
      range={g.range}
      today={g.today}
      groupBy="親子"
      noDateCount={g.noDateCount}
      summary={g.summary}
    />
  );
}

/** リスト：区画のタブ（見え方のタブと同じ部品）→ 選んだ区画の三画面（左に表・右に選んだ 1 件）。絞り込みはここで持つ（タブを替えても残る）。
 *  最初に開くタブ：選んだ行の在る区画（承認待ちの行を開いた状態なら「承認待ち」）。無ければ先頭の区画 */
function ListPanel({ p }: { p: TasksViewProps }) {
  const f = useTaskFilter();
  const all = withOpen(p.groups, p.openHref);
  const groups = narrowGroups(all, f.query, f.pick);
  const first = all.find((g) => g.rows.some((r) => r.selected)) ?? all[0];
  const detail = p.detail ? (
    <TaskDetail aiName={p.aiName} d={p.detail} />
  ) : (
    <Note>行を選ぶと、ここに中身が出ます。</Note>
  );
  const items: TabItem[] = groups.map((g, i) => ({
    value: g.key,
    label: `${g.title} ${g.count}`,
    panel: (
      <div className="k-fixed">
        <Panes
          label={g.title}
          wide="half"
          mview={p.mview}
          back={p.backHref}
          head={
            <>
              <DayHead
                aiName={p.aiName}
                day={p.day}
                parts={p.parts}
                {...(p.onDay ? { onDay: p.onDay } : {})}
                {...(p.onFix ? { onFix: p.onFix } : {})}
              />
              <div className="k-v2task-band">
                <ListBand
                  searchLabel="番号・題名で探す"
                  band={taskBand(f, g.rows.length, all[i]?.rows.length ?? g.rows.length)}
                  acts={g.link ? <TextLink href={g.link.href}>{g.link.label}</TextLink> : null}
                />
              </div>
            </>
          }
          list={
            <div className="k-v2task-tabbody">
              {i === 0 ? <DayTop parts={p.parts} /> : null}
              {g.rows.length === 0 && !f.narrowed && p.empties?.[g.key] ? (
                <Note>{p.empties[g.key]}</Note>
              ) : (
                <TaskGroupBody group={g} narrowed={f.narrowed} />
              )}
              {i === 0 ? <DayAfter parts={p.parts} /> : null}
            </div>
          }
          detail={detail}
        />
      </div>
    ),
  }));
  if (!first) return <Note>いまは 0 件です。</Note>;
  return (
    <div className="k-fixed k-v2task-secs" data-mview={p.mview}>
      <TabsScroll>
        {/* 区画の組が替わったら（朝 → 日中 → 夕方）、選んでいるタブを作り直す（前の区画の鍵が残らないように） */}
        <Tabs key={all.map((g) => g.key).join("|")} label="区画" defaultValue={first.key} items={items} />
      </TabsScroll>
    </div>
  );
}

/** 小窓に渡す受け口だけを抜き出す（渡されていない物は鍵ごと付けない） */
const hooksOf = (p: TasksViewProps): DialogHooks => ({
  ...(p.onClose ? { onClose: p.onClose } : {}),
  ...(p.onAdd ? { onAdd: p.onAdd } : {}),
  ...(p.onHandover ? { onHandover: p.onHandover } : {}),
  ...(p.errors ? { errors: p.errors } : {}),
  ...(p.busy !== undefined ? { busy: p.busy } : {}),
});

/** タスク（リスト／カンバン／ガント）。小窓（足す・引き継いでもらう）は開いた形を props で渡す */
export function TasksView(p: TasksViewProps) {
  const act = useTaskAct();
  const list = (
    <div className="k-fixed">
      <ListPanel p={p} />
    </div>
  );
  const board = (
    <div className="k-fixed k-v2task-panel">
      <Bar
        left={
          <>
            <Note>列</Note>
            <Button variant="outlined" size="sm" aria-pressed="true">
              状態
            </Button>
            <Button variant="ghost" size="sm" aria-pressed="false" {...soon("担当ごとの列")}>
              担当
            </Button>
          </>
        }
        right={<Note>{p.board.note}</Note>}
      />
      <Kanban label="カンバン" lanes={p.board.lanes} cards={p.board.cards} />
    </div>
  );
  const gantt = (
    <div className="k-fixed k-v2task-panel">
      <div className="k-fixed-scroll k-v2task-gantt">
        <GanttPanel g={p.gantt} />
      </div>
      {/* 767 以下はガントを出さず、この案内だけを出す（tasks.css で出し分ける。共通の部品の案内はカレンダーを指すので使わない） */}
      <p className="k-v2task-gantt-phone">スマホではガントを出しません。リストかカンバンで見てください</p>
    </div>
  );
  return (
    <PageBody labelledBy={TITLE_ID} fixed>
      <PageHeader
        id={TITLE_ID}
        title="タスク"
        sub="人と AI の分を同じ一覧で片づけます。どのタスクも目標に紐づきます"
        actions={<HeadActions mode={p.mode} aiName={p.aiName} busy={p.busy ?? false} />}
      />
      <div className="k-v2task-top">
        <TasksNav nav={p.nav} {...(p.hrefs ? { hrefs: p.hrefs } : {})} />
        {p.moved ? <Callout title="「今日」はタスクにまとめました">{p.moved}</Callout> : null}
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            {p.stopped}
          </Callout>
        ) : null}
        {p.finished ? (
          <>
            <Callout title="終わりにしました">
              {p.finished.text}{" "}
              <Button variant="ghost" size="sm" onClick={act ? () => act("取り消す") : undefined}>
                取り消す
              </Button>
            </Callout>
            {p.finished.ai ? (
              <AiBox name={p.aiName} acts={p.finished.ai.acts}>
                {p.finished.ai.text}
              </AiBox>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="k-fixed k-v2task-views">
        <Tabs
          label="見え方"
          defaultValue={p.view}
          items={[
            { value: "list", label: "リスト", panel: list },
            { value: "board", label: "カンバン", panel: board },
            { value: "gantt", label: "ガント", panel: gantt },
          ]}
        />
      </div>
      {p.add ? <TaskAddDialog aiName={p.aiName} a={p.add} h={hooksOf(p)} /> : null}
      {p.handover ? <HandoverDialog h={p.handover} hooks={hooksOf(p)} /> : null}
    </PageBody>
  );
}
