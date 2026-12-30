"use client";
// ふりかえり /review の見た目（K-2002）。入力は props だけ（口を呼ばない）。
//   本文は共通の部品「ゴールの木と右の詳細」（features/V2/goals/tree.tsx の TreeSplit）。期間（月次・四半期・繰り越し）を替えると、木の行の札と数がその期間の結果に替わる。
//   木の頭＝その期間のまとめ（達成・未達の数と自分のAIの読み）。右の面＝選んだ行の「数の差」「自分のAIの読み」「要因の候補」。
//   「見せる相手」の小窓：いつ＝管理者が頭の「見せる相手」を押した時／形＝期間 × 役の表とチェック／押した後＝「保存する」で閉じ、次に開いた人から効く。
import { useState } from "react";
import { ClipboardList, Eye, FlaskConical, Sparkles } from "lucide-react";
import {
  Dialog,
  Badge,
  Button,
  Callout,
  Checkbox,
  Empty,
  NoAccess,
  PageBody,
  PageHeader,
  Section,
  Tabs,
  TextLink,
  type BadgeTone,
} from "@/components/k";
import { TreeSplit, type NodeDetail, type TreeNode } from "@/features/V2/goals/tree";
import { ListTable, type ListColumn } from "@/features/V2/list-table";
import { Card, Item, KV, List, Note, Stat, Text } from "@/features/V2/parts";
import { onClosed } from "@/features/V2/soon";
import "./review.css";

/** 期間の鍵。種類と数は会社の設定（口の periods）が決める */
export type ReviewTab = string;
export type DiffTone = "danger" | "success";
export type TallyTone = "danger" | "success" | "warning";

/** 選んだ行の数の差（目標値・実績・差） */
export interface RowDiff {
  target: string;
  actual: string;
  diff: string;
  tone: DiffTone;
}

export interface Factor {
  key: string;
  verdict: string;
  tone: BadgeTone;
  title: string;
  note: string;
}

/** 繰り越しの列の見出し（前の月・今月・来月） */
export interface CarryHeads {
  prev: string;
  next: string;
  rest: string;
}

/** 未達の繰り越しの 1 行（木の下の表と、右の面の値の並びが同じ物を使う） */
export interface CarryRow {
  key: string;
  goal: string;
  prev: string;
  short: string;
  next: string;
  rest: string;
  outlook: string;
  tone: BadgeTone;
}

/** 右の面に足す、行ごとのふりかえりの中身 */
export interface RowReview {
  diff?: RowDiff;
  carry?: CarryRow;
  /** 自分のAIの読み（題と文） */
  reading?: { title: string; text: string };
  factors?: readonly Factor[];
}

export interface Tally {
  key: string;
  label: string;
  value: number;
  tone?: TallyTone;
}

/** 1 つの期間（月次・四半期・繰り越し）のふりかえり */
export interface PeriodReview {
  tab: ReviewTab;
  /** タブの字（「月次」） */
  tabLabel: string;
  /** 木の頭の題（「8月のふりかえり」） */
  title: string;
  writtenBy: string;
  /** 達成・未達の数 */
  tally: readonly Tally[];
  /** 自分のAIの読みの 1〜2 行。まだ無ければ渡さない */
  summary?: string;
  /** 読みを頼む押す物の字。無ければ出さない */
  ask?: string;
  /** 読みを書いている間（押せない） */
  asking?: boolean;
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  rows: Readonly<Record<string, RowReview>>;
  selectedId: string;
  /** 数の列の見出し */
  numbersLabel: string;
  carryHeads?: CarryHeads;
  /** 繰り越しの一覧（木の下の表）。無ければ出さない */
  carryTable?: { note: string; rows: readonly CarryRow[] };
}

export interface ShareCell {
  on: boolean;
  /** 見せる時の範囲（「全部」「自分のグループ」「自分の分だけ」）。入れていない時は「見せない」と出す */
  scope: string;
  /** 変えられない（管理者はいつも見える） */
  locked: boolean;
}

export interface ShareRow {
  key: string;
  label: string;
  /** roles と同じ順 */
  cells: readonly ShareCell[];
}

/** 期間の鍵 → 入れたか（roles と同じ順） */
export type ShareChoice = Readonly<Record<string, readonly boolean[]>>;

/** 「見せる相手」の設定 */
export interface ShareSettings {
  /** まだ決まっていない時の帯（下見だけ） */
  draftTitle?: string;
  draftNote?: string;
  roles: readonly string[];
  rows: readonly ShareRow[];
  notes: readonly string[];
  /** 保存する。通ったら true（小窓を閉じる） */
  onSave?: (choice: ShareChoice) => Promise<boolean>;
  busy?: boolean;
  /** 断りの文 */
  error?: string;
}

export interface ReviewViewProps {
  tab: ReviewTab;
  /** 「高本AI」のように本人の名前＋AI */
  aiName: string;
  /** 見せる期間（その人に見せてよい物だけ） */
  periods: readonly PeriodReview[];
  /** 自分のAIが止まっている時の「直す」画面の道。無ければ帯を出さない */
  stoppedRepairHref?: string;
  /** 「見せる相手」の設定。管理者にだけ渡す（無ければボタンを出さない） */
  share?: ShareSettings;
  /** 「見せる相手」の小窓を開いた形 */
  shareOpen?: boolean;
  /** まだ決まっていない見え方の帯（「仮の案」） */
  draft?: { title: string; text: string };
  /** 読みを頼む（期間の鍵を渡す） */
  onAsk?: (tab: ReviewTab) => void;
  /** 「仮説を見る」を出すか。仮説を見られない役の人には出さない（渡さなければ出す） */
  seeHypotheses?: boolean;
}

function sub(aiName: string) {
  return `なぜ届いた／届かなかったかを、${aiName}が書いた差分と要因で読みます。`;
}

function SeeHypotheses() {
  return (
    <a className="k-btn" data-variant="primary" data-size="md" href="/hypotheses">
      <FlaskConical aria-hidden="true" size={16} />
      仮説を見る
    </a>
  );
}

/** 木の頭：その期間のまとめ（題・書いた人・達成と未達の数・自分のAIの読み） */
function Summary({ r, aiName, onAsk }: { r: PeriodReview; aiName: string; onAsk: ReviewViewProps["onAsk"] }) {
  return (
    <div className="k-v2rev-sum">
      <div className="k-v2rev-sum-head">
        <h2 className="k-v2rev-sum-title">{r.title}</h2>
        <Note>{r.writtenBy}</Note>
        {r.ask ? (
          <Button variant="outlined" size="sm" disabled={r.asking ?? false} onClick={() => onAsk?.(r.tab)}>
            {r.ask}
          </Button>
        ) : null}
      </div>
      <div className="k-v2rev-tally">
        {r.tally.map((t) => (
          <Stat key={t.key} label={t.label} value={t.value} {...(t.tone ? { tone: t.tone } : {})} />
        ))}
      </div>
      {r.summary ? (
        <p className="k-v2rev-sum-read">
          <Sparkles aria-hidden="true" size={16} />
          <span>
            <strong>{aiName}</strong>
            {r.summary}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function Diffs({ d }: { d: RowDiff }) {
  return (
    <div className="k-v2tree-sec">
      <h3 className="k-v2tree-sec-title">数の差</h3>
      <dl className="k-v2rev-diffs" data-tone={d.tone}>
        <div>
          <dt>目標値</dt>
          <dd>{d.target}</dd>
        </div>
        <div>
          <dt>実績</dt>
          <dd>{d.actual}</dd>
        </div>
        <div data-diff="true">
          <dt>差</dt>
          <dd>{d.diff}</dd>
        </div>
      </dl>
    </div>
  );
}

const HEADS: CarryHeads = { prev: "前の月", next: "今月（上乗せ後）", rest: "来月（残り）" };

function CarryFacts({ c, heads }: { c: CarryRow; heads: CarryHeads }) {
  return (
    <div className="k-v2tree-sec">
      <h3 className="k-v2tree-sec-title">繰り越し</h3>
      <KV
        items={[
          { k: heads.prev, v: c.prev },
          { k: "未達", v: c.short },
          { k: heads.next, v: c.next },
          { k: heads.rest, v: c.rest },
          { k: "守れるか", v: <Badge tone={c.tone}>{c.outlook}</Badge> },
        ]}
      />
    </div>
  );
}

/** 右の面に足す中身：数の差・繰り越し・自分のAIの読み・要因の候補 */
function RowExtra({ x, heads }: { x: RowReview; heads: CarryHeads }) {
  return (
    <>
      {x.diff ? <Diffs d={x.diff} /> : null}
      {x.carry ? <CarryFacts c={x.carry} heads={heads} /> : null}
      {x.reading ? (
        <Card tone="ai" title={x.reading.title} acts={<Sparkles aria-hidden="true" size={16} />}>
          <Text>{x.reading.text}</Text>
        </Card>
      ) : null}
      {x.factors && x.factors.length > 0 ? (
        <div className="k-v2tree-sec">
          <h3 className="k-v2tree-sec-title">
            要因の候補
            <span className="k-v2tree-sec-count">効いた／効かなかった</span>
          </h3>
          <List label="要因の候補">
            {x.factors.map((f) => (
              <Item key={f.key} title={f.title} note={f.note} side={<Badge tone={f.tone}>{f.verdict}</Badge>} />
            ))}
          </List>
        </div>
      ) : null}
    </>
  );
}

function CarryTable({ note, rows, heads }: { note: string; rows: readonly CarryRow[]; heads: CarryHeads }) {
  return (
    <Card title="未達の繰り越し">
      <Note>{note}</Note>
      <ListTable
        label="未達の繰り越し"
        columns={[
          { key: "goal", header: "目標", wrap: true, cell: (r: CarryRow) => r.goal },
          { key: "prev", header: heads.prev, cell: (r: CarryRow) => r.prev },
          { key: "short", header: "未達", num: true, cell: (r: CarryRow) => r.short },
          { key: "next", header: heads.next, cell: (r: CarryRow) => r.next },
          { key: "rest", header: heads.rest, cell: (r: CarryRow) => r.rest },
          { key: "outlook", header: "守れるか", cell: (r: CarryRow) => <Badge tone={r.tone}>{r.outlook}</Badge> },
        ]}
        rows={[...rows]}
        rowKey={(r) => r.key}
      />
    </Card>
  );
}

/** 1 つの期間：木と右の面。繰り越しは木の下に一覧の表 */
function Period({ r, aiName, onAsk }: { r: PeriodReview; aiName: string; onAsk: ReviewViewProps["onAsk"] }) {
  const heads = r.carryHeads ?? HEADS;
  if (r.nodes.length === 0)
    return (
      <Empty title={`${r.title}はまだありません`} icon={<ClipboardList size={24} />}>
        この期間に判定する目標がありません。目標に期間と目標値を入れると、終わった後にここに並びます。
      </Empty>
    );
  return (
    <div className="k-v2rev-period">
      <TreeSplit
        label={`${r.title}の木`}
        nodes={r.nodes}
        details={r.details}
        selectedId={r.selectedId}
        numbersLabel={r.numbersLabel}
        tools={<Summary r={r} aiName={aiName} onAsk={onAsk} />}
        extra={(n) => {
          const x = r.rows[n.id];
          return x ? <RowExtra x={x} heads={heads} /> : null;
        }}
      />
      {r.carryTable ? <CarryTable note={r.carryTable.note} rows={r.carryTable.rows} heads={heads} /> : null}
    </div>
  );
}

/** 「見せる相手」の小窓：期間 × 役の表 */
function ShareDialog({ s, onClose }: { s: ShareSettings; onClose: () => void }) {
  const [choice, setChoice] = useState<ShareChoice>(() =>
    Object.fromEntries(s.rows.map((r) => [r.key, r.cells.map((c) => c.on)])),
  );
  const pick = (key: string, at: number, on: boolean) =>
    setChoice((old) => ({ ...old, [key]: (old[key] ?? []).map((v, i) => (i === at ? on : v)) }));
  const save = () => {
    if (!s.onSave) return onClose();
    void s.onSave(choice).then((ok) => {
      if (ok) onClose();
    });
  };
  const columns: ListColumn<ShareRow>[] = [
    { key: "what", header: "ふりかえり", cell: (r: ShareRow) => r.label },
    ...s.roles.map((role, i) => ({
      key: `role-${i}`,
      header: role,
      cell: (r: ShareRow) => {
        const c = r.cells[i];
        if (!c) return null;
        const on = choice[r.key]?.[i] ?? c.on;
        const scope = on ? c.scope : "見せない";
        return (
          <Checkbox
            size="sm"
            checked={on}
            onChange={(e) => pick(r.key, i, e.target.checked)}
            disabled={c.locked}
            aria-label={`${r.label}を${role}に見せる（${scope}）`}
          >
            {scope}
          </Checkbox>
        );
      },
    })),
  ];
  return (
    <Dialog
      title="ふりかえりを見せる相手"
      size="connect"
      open
      onOpenChange={onClosed(onClose)}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            やめる
          </Button>
          <Button loading={s.busy ?? false} onClick={save}>
            保存する
          </Button>
        </>
      }
    >
      <div className="k-v2rev-share">
        {s.draftTitle ? (
          <Callout tone="warn" title={s.draftTitle}>
            {s.draftNote}
          </Callout>
        ) : null}
        <ListTable label="期間ごとの見せる相手" columns={columns} rows={[...s.rows]} rowKey={(r) => r.key} />
        <ul className="k-v2rev-share-notes">
          {s.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        {s.error ? (
          <p className="k-err" role="alert">
            {s.error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

export function ReviewView(p: ReviewViewProps) {
  const shown = p.periods.some((r) => r.tab === p.tab) ? p.tab : p.periods[0]?.tab;
  const [shareOpen, setShareOpen] = useState(p.shareOpen ?? false);
  return (
    <PageBody labelledBy="review-title">
      <PageHeader
        id="review-title"
        title="ふりかえり"
        sub={sub(p.aiName)}
        actions={
          <>
            {p.share ? (
              <Button variant="outlined" icon={<Eye size={16} />} onClick={() => setShareOpen(true)}>
                見せる相手
              </Button>
            ) : null}
            {(p.seeHypotheses ?? true) ? <SeeHypotheses /> : null}
          </>
        }
      />
      {p.draft ? (
        <Callout tone="warn" title={p.draft.title}>
          {p.draft.text}
        </Callout>
      ) : null}
      {p.stoppedRepairHref ? (
        <Callout tone="warn" title="自分のAIは止まっています">
          書き終わったふりかえりはそのまま読めます。自分のAIが新しい差分と要因を書く部分だけ止まっています。止まった理由と直し方は{" "}
          <TextLink href={p.stoppedRepairHref}>止まっているものを直す</TextLink> にあります。
        </Callout>
      ) : null}
      <Section label="ふりかえりの中身">
        <Tabs
          label="期間"
          {...(shown ? { defaultValue: shown } : {})}
          items={p.periods.map((r) => ({
            value: r.tab,
            label: r.tabLabel,
            panel: <Period r={r} aiName={p.aiName} onAsk={p.onAsk} />,
          }))}
        />
      </Section>
      {p.share && shareOpen ? <ShareDialog s={p.share} onClose={() => setShareOpen(false)} /> : null}
    </PageBody>
  );
}

export interface ReviewEmptyViewProps {
  aiName: string;
  seeHypotheses?: boolean;
}

/** ふりかえりがまだ 1 つも無い（最初の月が終わる前） */
export function ReviewEmptyView({ aiName, seeHypotheses = true }: ReviewEmptyViewProps) {
  return (
    <PageBody labelledBy="review-title">
      <PageHeader id="review-title" title="ふりかえり" sub={sub(aiName)} />
      <Empty
        title="まだふりかえりがありません"
        icon={<ClipboardList size={24} />}
        {...(seeHypotheses ? { action: <SeeHypotheses /> } : {})}
      >
        {`目標の期間が終わると、目標値と実績の差がここに並びます。${aiName}に頼むと、要因の読みも書きます。`}
      </Empty>
    </PageBody>
  );
}

/** 見る役でない人（担当者）が開いた */
export function ReviewNoAccessView() {
  return (
    <PageBody labelledBy="review-title">
      <PageHeader id="review-title" title="ふりかえり" />
      <NoAccess acts={[null, "/today"]} />
    </PageBody>
  );
}
