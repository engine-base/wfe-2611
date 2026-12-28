"use client";
// 自分の目標 /my-progress の見た目だけの部品（K-2001）。入力は props だけ（口を呼ばない）。仮の値は sample.ts
//   本文は共通の部品（features/V2/goals/tree の TreeSplit）：左に 1 本の木（ほかの人の分は薄く・自分の分に「あなた」の札）、右の細い面に選んだ行の中身。
//   この画面が足す物：木の上の自分の数の要約・木の上の道具（全員／自分の分だけ・期・検索）・右の面の「自分の AI社員への配分」。
import { Target } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Badge, Button, Callout, Empty, PageBody, PageHeader, SearchField, Section } from "@/components/k";
import { TextLink } from "@/components/k";
import { TreeSplit, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Bar, Card, Grid, Note, Stack, Stat } from "@/features/V2/parts";

const TITLE_ID = "my-progress-title";

type Scope = "all" | "mine";

/** 本体の動き（下見は渡さない）。渡すと、押す物が本当に動く */
export interface MyProgressLive {
  /** 自主目標を足す小窓を開く */
  onAdd: () => void;
  /** いま足した目標の id。変わると木がその行を選んだ形で開き直す */
  created?: string;
  /** 選んだ行の操作（右の面の頭に出す） */
  ops: (node: TreeNode) => ReactNode;
}

/** 木の上に出す、自分の数の要約の 1 つ */
export interface SummaryStatData {
  id: string;
  label: string;
  value: string;
  note?: string;
  tone?: "danger" | "success" | "warning";
}
/** 自分の AI社員に配った 1 行 */
export interface AiStaffShareData {
  id: string;
  name: string;
  goal: string;
  target: string;
  actual: string;
}
/** 右の面に足す「自分の AI社員への配分」（行の id ごと）。rows が空なら empty の説明を出す */
export interface AiShareData {
  rows: readonly AiStaffShareData[];
  /** 配り直す先（本物の道）。行けない時は渡さない */
  href?: string;
  /** 自分の AI社員がいない時の説明 */
  empty: string;
}
export interface MyProgressViewProps {
  /** 見ている人の立場の説明 */
  lead: string;
  /** 自分の分だけを出している時の説明（無ければ lead のまま） */
  leadMine?: string;
  /** 期の字（「今期 2026 年 7〜9月 · 9/10 時点」） */
  period: string;
  /** 最初に木に載せる範囲：全員の分／自分の分だけ */
  scope: Scope;
  summary: readonly SummaryStatData[];
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  /** 最初に選ばれている行 */
  selectedId: string;
  /** 最初に閉じている親 */
  closedIds: readonly string[];
  /** 行の「…」の中身（下見だけ） */
  rowMenu?: readonly string[];
  aiShares: Readonly<Record<string, AiShareData>>;
  /** AI が止まっている時の知らせ */
  stopped?: { text: string; link: { label: string; href: string } };
  live?: MyProgressLive;
}

/** 範囲と言葉に合う行と、その上の目標だけを残す（木は親の後に子が並ぶ） */
export function narrowed(nodes: readonly TreeNode[], scope: Scope, query: string): readonly TreeNode[] {
  const q = query.trim().toLowerCase();
  if (scope === "all" && q === "") return nodes;
  const parent = new Map(nodes.map((n) => [n.id, n.parentId] as const));
  const keep = new Set<string>();
  for (const n of nodes) {
    if (scope === "mine" && !n.mine) continue;
    if (q !== "" && ![n.title, n.layer, n.owner.name].some((s) => s.toLowerCase().includes(q))) continue;
    for (let at: string | null | undefined = n.id; at && !keep.has(at); at = parent.get(at)) keep.add(at);
  }
  return nodes.filter((n) => keep.has(n.id));
}

const AI_COLS: ListColumn<AiStaffShareData>[] = [
  { key: "name", header: "AI社員", cell: (r) => r.name },
  { key: "goal", header: "目標", wrap: true, cell: (r) => r.goal },
  { key: "target", header: "目標値", cell: (r) => r.target, num: true },
  { key: "actual", header: "実績", cell: (r) => r.actual, num: true },
];

/** 右の面に足す：自分の AI社員への配分（表と「配り直す」。いなければ説明） */
function AiShare({ share }: { share: AiShareData }) {
  if (share.rows.length === 0)
    return (
      <Card tone="quiet" title="自分の AI社員はまだいません">
        <Note>{share.empty}</Note>
      </Card>
    );
  return (
    <Card
      title="自分の AI社員への配分"
      {...(share.href ? { acts: <TextLink href={share.href}>配り直す</TextLink> } : {})}
    >
      <ListTable label="自分の AI社員に配った分" columns={AI_COLS} rows={[...share.rows]} rowKey={(r) => r.id} />
    </Card>
  );
}

const SCOPES: readonly { key: Scope; label: string }[] = [
  { key: "all", label: "全員" },
  { key: "mine", label: "自分の分だけ" },
];

/** 木の上の道具：全員／自分の分だけ・期・検索 */
function Tools(p: {
  scope: Scope;
  period: string;
  query: string;
  none: boolean;
  onScope: (s: Scope) => void;
  onQuery: (q: string) => void;
}) {
  return (
    <>
      <Bar
        left={
          <>
            {SCOPES.map((s) => (
              <Button
                key={s.key}
                size="sm"
                variant={p.scope === s.key ? "secondary" : "ghost"}
                aria-pressed={p.scope === s.key}
                onClick={() => p.onScope(s.key)}
              >
                {s.label}
              </Button>
            ))}
            <Note>{p.period}</Note>
          </>
        }
        right={<SearchField label="目標・チケットを探す" value={p.query} onChange={(e) => p.onQuery(e.target.value)} />}
      />
      <div role="status">{p.none ? <Note>条件に合う目標・チケットがありません</Note> : null}</div>
    </>
  );
}

/** 自分の目標：1 本の木の中の自分の分（配られた分・月のゴール・自主目標・AI社員への配分・タスク）と、選んだ行の中身 */
export function MyProgressView(p: MyProgressViewProps) {
  const cols = p.summary.length >= 4 ? 4 : p.summary.length === 3 ? 3 : 2;
  const [scope, setScope] = useState<Scope>(p.scope);
  const [query, setQuery] = useState("");
  const nodes = useMemo(() => narrowed(p.nodes, scope, query), [p.nodes, scope, query]);
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="自分の目標"
        sub="配られた分の進み・自主目標・自分の AI社員への配分を、本人がここで管理します"
        actions={<Button onClick={() => p.live?.onAdd()}>自主目標を足す</Button>}
      />
      <Stack gap="lg">
        {p.stopped ? (
          <Callout tone="warn" title="AI は止まっています">
            {p.stopped.text} <TextLink href={p.stopped.link.href}>{p.stopped.link.label}</TextLink>
          </Callout>
        ) : null}
        <Stack gap="sm">
          {p.summary.length > 0 ? (
            <Card label="自分の数の要約">
              <Grid cols={cols}>
                {p.summary.map((s) => (
                  <Stat
                    key={s.id}
                    label={s.label}
                    value={s.value}
                    {...(s.note ? { note: s.note } : {})}
                    {...(s.tone ? { tone: s.tone } : {})}
                  />
                ))}
              </Grid>
            </Card>
          ) : null}
          <Note>{scope === "mine" ? (p.leadMine ?? p.lead) : p.lead}</Note>
        </Stack>
        <TreeSplit
          key={p.live?.created ?? ""}
          label="自分の目標の木"
          nodes={nodes}
          details={p.details}
          selectedId={p.selectedId}
          closedIds={p.closedIds}
          dimOthers
          tools={
            <Tools
              scope={scope}
              period={p.period}
              query={query}
              none={nodes.length === 0}
              onScope={setScope}
              onQuery={setQuery}
            />
          }
          {...(p.live ? {} : { rowMenu: p.rowMenu ?? [], addLabel: "下に足す" })}
          extra={(node) => {
            const share = p.aiShares[node.id];
            return (
              <>
                {p.live?.ops(node)}
                {share ? <AiShare share={share} /> : null}
              </>
            );
          }}
        />
      </Stack>
    </PageBody>
  );
}

export interface SharedDealData {
  id: string;
  deal: string;
  stage: string;
  next: string;
}

/** 閲覧のみの人：共有された案件の進みだけ（目標・タスク・金額は出ない） */
export function MyProgressViewerView({
  deals,
  note,
  nextLabel = "次の予定",
}: {
  deals: readonly SharedDealData[];
  note: string;
  /** 3 列目の見出し（本体は台帳の日付を出す） */
  nextLabel?: string;
}) {
  const cols: ListColumn<SharedDealData>[] = [
    { key: "deal", header: "案件", wrap: true, cell: (r) => r.deal },
    { key: "stage", header: "段階", cell: (r) => r.stage },
    { key: "next", header: nextLabel, cell: (r) => r.next },
  ];
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" actions={<Badge>閲覧のみ</Badge>} />
      <Section title={`共有された案件の進み（${deals.length}件）`}>
        <ListTable label="共有された案件の進み" columns={cols} rows={[...deals]} rowKey={(r) => r.id} />
        <Note>{note}</Note>
      </Section>
    </PageBody>
  );
}

/** まだ配分が無い（本番のデータが入る前） */
export function MyProgressEmptyView({ body, onAdd }: { body: string; onAdd?: () => void }) {
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader id={TITLE_ID} title="自分の目標" />
      <Empty
        title="まだ配分がありません"
        icon={<Target aria-hidden="true" size={24} />}
        action={<Button onClick={() => onAdd?.()}>自主目標を足す</Button>}
      >
        {body}
      </Empty>
    </PageBody>
  );
}
