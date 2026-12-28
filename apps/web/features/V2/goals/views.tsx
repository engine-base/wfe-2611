"use client";
// 目標 /goals の見た目（K-2002）。入力は props だけ（口を呼ばない）。
//   見方は 5 つ：階層で見る（共通の木と右の面 tree.tsx）・配分と実績（flow.tsx と chart.tsx）・タイムライン（今のチケットのガント＝hypotheses/goal-gantt）・
//   目標につながっていないもの（まだ配っていない目標値と、どの目標にもつながっていないタスク）・投資と成果。
//   その場の切り替え（見方＝Tabs・木の行を選ぶ・開け閉め）は部品が持つ。
import { useMemo, useState } from "react";
import { Layers, Plus, Sparkles, Target } from "lucide-react";
import { Badge, Button, Callout, Empty, SearchField, Tabs } from "@/components/k";
import { PageBody, PageHeader, Row, Section, TextLink } from "@/components/k";
import { type BadgeTone, type TabItem } from "@/components/k";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Bar, Card, Grid, Meter, Note, Stack, Stat, Text } from "@/features/V2/parts";
import { HeadActs } from "@/features/V2/head-acts";
import { TabsScroll } from "@/features/V2/tabs-scroll";
import { GoalGantt, type GoalGanttProps } from "@/features/V2/hypotheses/goal-gantt";
import { MonthBars, TrendChart, type MonthBar, type TrendData } from "./chart";
import { FlowBoard, type FlowBoardProps } from "./flow";
import { keepUp } from "./goal-shape";
import { TreeSplit, type NodeDetail, type TreeNode, type TreeSplitProps } from "./tree";
import "./goals.css";

export type GoalsTab = "tree" | "flow" | "timeline" | "loose" | "spent";
export type GoalTone = "success" | "warning" | "danger";

export interface GoalLink {
  label: string;
  /** 行き先。無ければ onPress（その場の小窓を開く） */
  href?: string;
  onPress?: () => void;
}

export interface GoalsAi {
  /** 「高本AI」のように本人の名前＋AI */
  name: string;
  text: string;
  acts: readonly { label: string; href?: string; onPress?: () => void; busy?: boolean }[];
}

/** 階層で見る：共通の木と右の面 */
export interface GoalsTree {
  title: string;
  sub: string;
  /** 層の並び（上から）と、その説明 */
  layers: readonly string[];
  layerNote?: string;
  /** 絞り込みの「絞る」（グループ）。無ければ出さない */
  groups: readonly string[];
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  selectedId: string;
  closedIds: readonly string[];
  foot?: string;
  /** 行の「＋」「…」を押した時と、行ごとの「…」の中身。無ければ全部の行に同じ物を出す（下絵） */
  acts?: Pick<TreeSplitProps, "onAdd" | "onMenu" | "onSelect"> & { menuOf: (node: TreeNode) => readonly string[] };
}

/** 配分と実績：図と、選んだ目標 1 本のグラフ */
export interface GoalsFlow {
  title: string;
  sub: string;
  board: FlowBoardProps;
  /** グラフの目標（選ぶ欄の並びと、いま選んでいる物）。onPick は並びの番号で返す */
  picks: readonly string[];
  pick: string;
  onPick?: (index: number) => void;
  /** 出せる線が無い時（期が無い・実績が無い）は null。訳は reading に出す */
  trend: TrendData | null;
  bars: { title: string; unit: string; max: number; bars: readonly MonthBar[] } | null;
  /** グラフの読み（1〜2 行） */
  reading: string;
}

/** まだ配っていない目標値の 1 行 */
export interface LooseNumber {
  key: string;
  goal: string;
  target: string;
  allocated: string;
  rest: string;
}
/** どの目標にもつながっていないタスクの 1 行 */
export interface LooseTask {
  key: string;
  title: string;
  why: string;
  owner: string;
  /** つなげない（自分が直せないタスク）。「目標につなぐ」を出さない */
  fixed?: boolean;
}
export interface GoalsLoose {
  /** 0 件なら「ありません」の文を出す */
  numbers: readonly LooseNumber[];
  numbersNone: string;
  /** 「配る」の行き先。配れる目標が無ければ出さない */
  allocHref?: string;
  tasks: readonly LooseTask[];
  /** 全部の件数（並びは先頭だけを持つ）。無ければ並びの数 */
  taskCount?: number;
  note: string;
  onLink?: (key: string) => void;
}

export interface SpentStat {
  label: string;
  value: string;
  note: string;
  meter?: { value: number; tone?: GoalTone };
}
export interface SpentRow {
  key: string;
  measure: string;
  budget: string;
  cost: string;
  hours: string;
  out: string;
  verdict: string;
  tone: BadgeTone;
}
export interface GoalsSpent {
  title: string;
  stats: readonly SpentStat[];
  rows: readonly SpentRow[];
  note: string;
  /** 「経費を紐づける」を出す（下絵だけ。経費の台帳とつなぐ口はまだ無い） */
  linkable?: boolean;
}

/** 管理者・一人社長が見る、木のほかの見方 */
export interface GoalsMore {
  flow: GoalsFlow;
  /** 期を決めた行が 1 つも無い時は null */
  timeline: GoalGanttProps | null;
  loose: GoalsLoose;
  spent: GoalsSpent;
}

export interface GoalsViewProps {
  tab: GoalsTab;
  sub: string;
  /** 見方を替えた時（道に残す） */
  onTab?: (tab: GoalsTab) => void;
  /** 主の操作（1 画面に 1 つ）。できる事が無い人には出さない */
  primary?: GoalLink;
  secondary: readonly GoalLink[];
  tree: GoalsTree;
  more?: GoalsMore;
  /** 役ごとの見え方の知らせ（担当者：会社の目標は見えない など） */
  notice?: string;
  /** 未配分がある時の赤い知らせ */
  unallocatedAlert?: string;
  ai?: GoalsAi;
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
}

function Pressed({
  label,
  items,
  at,
  onPick,
}: {
  label: string;
  items: readonly string[];
  /** 押してある札の番号 */
  at: number;
  onPick: (index: number) => void;
}) {
  return (
    <span className="k-v2goals-press" role="group" aria-label={label}>
      <span className="k-v2goals-sub">{label}</span>
      {items.map((it, i) => (
        <Button
          key={`${it}-${i}`}
          size="sm"
          variant={i === at ? "secondary" : "ghost"}
          aria-pressed={i === at}
          onClick={() => onPick(i)}
        >
          {it}
        </Button>
      ))}
    </span>
  );
}

/** 木の絞り込み：層・グループ・言葉。当たった行と、その上の行を残す */
function useTreeFilter(t: GoalsTree) {
  const [layer, setLayer] = useState(0);
  const [group, setGroup] = useState(0);
  const [query, setQuery] = useState("");
  const nodes = useMemo(() => {
    const layerName = layer > 0 ? t.layers[layer - 1] : undefined;
    const groupName = group > 0 ? t.groups[group - 1] : undefined;
    const word = query.normalize("NFKC").trim().toLowerCase();
    if (!layerName && !groupName && !word) return t.nodes;
    const inside = new Set<string>();
    if (groupName)
      for (const n of t.nodes)
        if (n.owner.name === groupName || (n.parentId !== null && inside.has(n.parentId))) inside.add(n.id);
    const hit = t.nodes.filter(
      (n) =>
        (!layerName || n.layer === layerName) &&
        (!groupName || inside.has(n.id)) &&
        (!word || `${n.title} ${n.owner.name}`.normalize("NFKC").toLowerCase().includes(word)),
    );
    return keepUp(t.nodes, new Set(hit.map((n) => n.id)));
  }, [t, layer, group, query]);
  const tools = (
    <Bar
      left={
        <>
          <Pressed label="層" items={["全部", ...t.layers]} at={layer} onPick={setLayer} />
          {t.groups.length > 0 ? (
            <Pressed label="絞る" items={["全員", ...t.groups]} at={group} onPick={setGroup} />
          ) : null}
        </>
      }
      right={<SearchField label="目標を探す" value={query} onChange={(e) => setQuery(e.target.value)} />}
    />
  );
  return { nodes, tools };
}

const ROW_MENU = ["直す", "配る", "見せる相手を変える"];

function TreePanel({ t }: { t: GoalsTree }) {
  const f = useTreeFilter(t);
  return (
    <Stack>
      <Stack gap="sm">
        <h2 className="k-v2goals-h">{t.title}</h2>
        <Note>{t.sub}</Note>
        {t.layerNote ? <Note>{t.layerNote}</Note> : null}
      </Stack>
      <TreeSplit
        label="目標の木"
        nodes={f.nodes}
        details={t.details}
        selectedId={t.selectedId}
        closedIds={t.closedIds}
        tools={f.tools}
        rowMenu={t.acts?.menuOf ?? ROW_MENU}
        addLabel="下に足す"
        none="当てはまる目標がありません"
        {...(t.acts?.onAdd ? { onAdd: t.acts.onAdd } : {})}
        {...(t.acts?.onMenu ? { onMenu: t.acts.onMenu } : {})}
        {...(t.acts?.onSelect ? { onSelect: t.acts.onSelect } : {})}
      />
      {t.foot ? <Note>{t.foot}</Note> : null}
    </Stack>
  );
}

function FlowPanel({ f }: { f: GoalsFlow }) {
  return (
    <Stack gap="lg">
      <Stack>
        <Stack gap="sm">
          <h2 className="k-v2goals-h">{f.title}</h2>
          <Note>{f.sub}</Note>
        </Stack>
        <FlowBoard {...f.board} />
      </Stack>
      <Stack>
        <Bar
          left={<h2 className="k-v2goals-h">実績のグラフ</h2>}
          right={<Pressed label="目標" items={f.picks} at={f.picks.indexOf(f.pick)} onPick={(i) => f.onPick?.(i)} />}
        />
        <Grid cols={2}>
          {f.trend ? (
            <Card title={`${f.pick}：期の頭からの累計`}>
              <TrendChart d={f.trend} />
            </Card>
          ) : null}
          {f.bars ? (
            <Card title={`${f.pick}：月ごと`}>
              <MonthBars {...f.bars} />
            </Card>
          ) : null}
        </Grid>
        <Note>{f.reading}</Note>
      </Stack>
    </Stack>
  );
}

const LOOSE_NUMBER_COLUMNS: ListColumn<LooseNumber>[] = [
  { key: "goal", header: "目標", cell: (r) => r.goal },
  { key: "target", header: "目標値", num: true, cell: (r) => r.target },
  { key: "allocated", header: "配った合計", num: true, cell: (r) => r.allocated },
  { key: "rest", header: "まだ配っていない", num: true, cell: (r) => <Badge tone="danger">{r.rest}</Badge> },
];
const looseTaskColumns = (onLink: GoalsLoose["onLink"]): ListColumn<LooseTask>[] => [
  { key: "title", header: "タスク", cell: (r) => r.title },
  { key: "why", header: "なぜつながっていないか", wrap: true, cell: (r) => r.why },
  { key: "owner", header: "担当", cell: (r) => r.owner },
  {
    key: "act",
    header: "操作",
    cell: (r) =>
      r.fixed ? (
        "見るだけ"
      ) : (
        <Button size="sm" variant="ghost" aria-label={`${r.title} を目標につなぐ`} onClick={() => onLink?.(r.key)}>
          目標につなぐ
        </Button>
      ),
  },
];

/** 目標につながっていないもの：数字（まだ配っていない目標値）と、仕事（どの目標にもつながっていないタスク）を分けて出す */
function LoosePanel({ l }: { l: GoalsLoose }) {
  const columns = useMemo(() => looseTaskColumns(l.onLink), [l.onLink]);
  const count = l.taskCount ?? l.tasks.length;
  return (
    <Stack gap="lg">
      <Card
        title={`数字：まだ配っていない目標値（${l.numbers.length} 件）`}
        {...(l.allocHref
          ? {
              acts: (
                <a className="k-btn" data-variant="outlined" data-size="sm" href={l.allocHref}>
                  {l.numbers.length > 0 ? "配る" : "配分を見る"}
                </a>
              ),
            }
          : {})}
      >
        <Note>上の目標値のうち、まだ下の誰にも配っていない分です（目標値 − 配った合計）。</Note>
        {l.numbers.length > 0 ? (
          <ListTable
            label="まだ配っていない目標値"
            columns={LOOSE_NUMBER_COLUMNS}
            rows={[...l.numbers]}
            rowKey={(r) => r.key}
          />
        ) : (
          <Text>{l.numbersNone}</Text>
        )}
      </Card>
      <Card
        title={`仕事：どの目標にもつながっていないタスク（${count} 件）`}
        acts={
          <a className="k-btn" data-variant="outlined" data-size="sm" href="/tickets?view=today">
            タスクで整理
          </a>
        }
      >
        <Note>やる事は在るのに、どの目標のためかが決まっていないタスクです。</Note>
        {l.tasks.length > 0 ? (
          <>
            <ListTable
              label="どの目標にもつながっていないタスク"
              columns={columns}
              rows={[...l.tasks]}
              rowKey={(r) => r.key}
            />
            <Callout tone="danger">{l.note}</Callout>
          </>
        ) : (
          <Text>ありません。まだ終えていないタスクは、全部どれかの目標か自主につながっています。</Text>
        )}
      </Card>
    </Stack>
  );
}

const SPENT_COLUMNS: ListColumn<SpentRow>[] = [
  { key: "measure", header: "施策", cell: (r) => r.measure },
  { key: "budget", header: "予算", num: true, cell: (r) => r.budget },
  { key: "cost", header: "実コスト", num: true, cell: (r) => r.cost },
  { key: "hours", header: "時間", num: true, cell: (r) => r.hours },
  { key: "out", header: "成果", num: true, cell: (r) => r.out },
  { key: "verdict", header: "費用対効果", cell: (r) => <Badge tone={r.tone}>{r.verdict}</Badge> },
];

function SpentPanel({ s }: { s: GoalsSpent }) {
  return (
    <Stack>
      <Bar
        left={<h2 className="k-v2goals-h">{s.title}</h2>}
        {...(s.linkable ? { right: <Button variant="ghost">経費を紐づける</Button> } : {})}
      />
      <Grid cols={3}>
        {s.stats.map((x) => (
          <Card key={x.label} label={x.label}>
            <Stat label={x.label} value={x.value} note={x.note} />
            {x.meter ? (
              <Meter
                label={`${x.label}の進み`}
                value={x.meter.value}
                text={`${x.meter.value}%`}
                {...(x.meter.tone ? { tone: x.meter.tone } : {})}
              />
            ) : null}
          </Card>
        ))}
      </Grid>
      {s.rows.length > 0 ? (
        <ListTable label="施策ごとの投資と成果" columns={SPENT_COLUMNS} rows={[...s.rows]} rowKey={(r) => r.key} />
      ) : null}
      <Callout tone="info">{s.note}</Callout>
    </Stack>
  );
}

function AiCard({ ai }: { ai: GoalsAi }) {
  return (
    <Card tone="ai" title={ai.name} acts={<Sparkles aria-hidden="true" size={16} />}>
      <Text>{ai.text}</Text>
      <Row>
        {ai.acts.map((a, i) =>
          a.href ? (
            <a
              key={a.label}
              className="k-btn"
              data-variant={i === 0 ? "outlined" : "ghost"}
              data-size="md"
              href={a.href}
            >
              {a.label}
            </a>
          ) : (
            <Button
              key={a.label}
              variant={i === 0 ? "outlined" : "ghost"}
              loading={a.busy ?? false}
              onClick={a.onPress}
            >
              {a.label}
            </Button>
          ),
        )}
      </Row>
    </Card>
  );
}

function HeaderAct({ act, main }: { act: GoalLink; main?: boolean }) {
  const body = (
    <>
      {main ? <Layers aria-hidden="true" size={16} /> : null}
      {act.label}
    </>
  );
  const look = { className: "k-btn", "data-variant": main ? "primary" : "ghost", "data-size": "md" };
  return act.href ? (
    <a {...look} href={act.href}>
      {body}
    </a>
  ) : (
    <button {...look} type="button" onClick={act.onPress}>
      {body}
    </button>
  );
}

function HeaderActs({ primary, secondary }: { primary: GoalLink | undefined; secondary: readonly GoalLink[] }) {
  return (
    <HeadActs>
      {primary ? <HeaderAct act={primary} main /> : null}
      {secondary.map((s) => (
        <HeaderAct key={s.label} act={s} />
      ))}
    </HeadActs>
  );
}

function tabsOf(tree: GoalsTree, m: GoalsMore): TabItem[] {
  const loose = m.loose.numbers.length + (m.loose.taskCount ?? m.loose.tasks.length);
  return [
    { value: "tree", label: "階層で見る", panel: <TreePanel t={tree} /> },
    { value: "flow", label: "配分と実績", panel: <FlowPanel f={m.flow} /> },
    {
      value: "timeline",
      label: "タイムライン",
      panel: m.timeline ? (
        <GoalGantt {...m.timeline} />
      ) : (
        <Text>期（始まりと終わり）を決めた目標がまだありません。目標に期を入れると、ここに棒が出ます。</Text>
      ),
    },
    {
      value: "loose",
      label: loose > 0 ? `目標につながっていないもの（${loose}）` : "目標につながっていないもの",
      panel: <LoosePanel l={m.loose} />,
    },
    { value: "spent", label: "投資と成果", panel: <SpentPanel s={m.spent} /> },
  ];
}

export function GoalsView(p: GoalsViewProps) {
  return (
    <PageBody labelledBy="goals-title">
      <PageHeader
        id="goals-title"
        title="目標"
        sub={p.sub}
        actions={<HeaderActs primary={p.primary} secondary={p.secondary} />}
      />
      {p.stoppedRepairHref ? (
        <Callout tone="warn" title="自分のAIは止まっています">
          目標と数はそのまま見られます。自分のAIが着地を読む・配り方を提案する部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stoppedRepairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      {p.notice ? <Callout tone="info">{p.notice}</Callout> : null}
      <Section label="目標の中身">
        <Stack>
          {p.unallocatedAlert ? <Callout tone="danger">{p.unallocatedAlert}</Callout> : null}
          {p.more ? (
            <TabsScroll>
              <Tabs
                label="見方"
                defaultValue={p.tab}
                items={tabsOf(p.tree, p.more)}
                onValueChange={(v) => p.onTab?.(v as GoalsTab)}
              />
            </TabsScroll>
          ) : (
            <TreePanel t={p.tree} />
          )}
          {p.ai ? <AiCard ai={p.ai} /> : null}
        </Stack>
      </Section>
    </PageBody>
  );
}

export interface GoalsEmptyViewProps {
  aiName: string;
  sub: string;
  /** 目標を足す小窓を開く。渡すと主の操作になる（下絵は自分のAI との会話へ） */
  onCreate?: () => void;
  /** 作れない人（閲覧のみ）：押す物を出さない */
  readOnly?: boolean;
}

/** 目標がまだ 1 つも無い */
export function GoalsEmptyView({ aiName, sub, onCreate, readOnly }: GoalsEmptyViewProps) {
  return (
    <PageBody labelledBy="goals-title">
      <PageHeader id="goals-title" title="目標" sub={sub} />
      <Empty
        title="まだ目標がありません"
        icon={<Target size={24} />}
        action={
          readOnly ? undefined : (
            <Row>
              {onCreate ? (
                <Button icon={<Plus size={16} />} onClick={onCreate}>
                  目標を作る
                </Button>
              ) : null}
              <a className="k-btn" data-variant={onCreate ? "ghost" : "primary"} data-size="md" href="/ai/talk">
                {`${aiName}と目標を作る`}
              </a>
            </Row>
          )
        }
      >
        会社から自分まで、目標値と実績を同じ画面で見て、届くかを判断します。最初の目標が入るとここに木が出ます。
      </Empty>
    </PageBody>
  );
}
