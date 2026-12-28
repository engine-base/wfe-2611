"use client";
// ゴールの木と右の詳細（共通の部品・K-2002）。目標 /goals・自分の目標 /my-progress・ふりかえり /review・仮説と施策 /hypotheses の 4 画面が同じ物を使う。
//   部品の決まり：
//   - いつ出すか：目標まわりの画面の本文。左に木（会社の目標 → グループ → 個人 → 月 → 課題 → 仮説 → 施策 → タスクを 1 本につなぐ）、右に細い面（選んだ 1 行の中身）。
//   - どの形で出すか：行＝開け閉めのつまみ・持ち主の印（人は丸い頭文字・AI社員はロボットの印）・段の名前・題名・札（状態・期限）・数（実績／目標値と達成率）・行の操作。
//     親子は線でつなぐ。選んだ行は色の面と左の線。自分の分は「あなた」の札、ほかの人の分は dimOthers の時に薄く出す（消さない）。
//     右の面＝親へのパンくず・札と題名・理由・進みの棒・値の升・やることの一覧・メモ・下の端に残る操作（枠は共通の部品 features/V2/detail）。画面ごとの中身は extra で足す。1023 以下は木の下に積む。
//   - 押した後：つまみを押すとその行の子を開け閉めする。行を押すとその行が選ばれ、右の面がその行の中身に替わる。パンくずを押すと親の行が選ばれる。
//     選ぶ・開け閉めの動きは部品の中に持つ（最初の形は selectedId・closedIds で受ける。口を呼ばない）。
//   行の形（id・parentId の木）はチケットの一覧の木と同じ考え（親の下に子・つまみで開け閉め）。共通の一覧の部品が出来たら、行の中身だけを渡す形に替えられる。
import { useMemo, useState, type ReactNode } from "react";
import { Bot, ChevronRight, Circle, CircleCheck, Ellipsis, Plus } from "lucide-react";
import {
  Avatar,
  Badge,
  Checkbox,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Row,
  type BadgeTone,
  type ColorKey,
} from "@/components/k";
import { AppLink } from "@/components/k/app-link";
import { Detail, DetailSection, Facts, type TagData } from "@/features/V2/detail";
import { Meter, Note, ToneBadge } from "@/features/V2/parts";
import "./tree.css";

/** 行の種類：目標（数を持つ）・課題（そのために何が要るか）・仮説・施策・タスク */
export type NodeKind = "goal" | "need" | "hypothesis" | "measure" | "task";
export type NodeTone = "success" | "warning" | "danger";

export interface NodeOwner {
  id: string;
  name: string;
  /** AI社員（ロボットの印で出す） */
  ai?: boolean;
}

export interface TreeNode {
  id: string;
  /** 親の行（いちばん上は null） */
  parentId: string | null;
  kind: NodeKind;
  /** 段の名前（会社・グループ・個人・AI社員・9月・自主目標・課題・仮説・施策・タスク） */
  layer: string;
  title: string;
  owner: NodeOwner;
  /** 見ている本人の分 */
  mine?: boolean;
  /** 状態の札（順調・遅れ・達成・未達・候補・試している・効いた など）。color_key はタイムラインの棒の色の鍵（colorOf に渡す。無ければ灰） */
  status?: { label: string; tone: BadgeTone; color_key?: ColorKey };
  /** 期限・時期の札（「9/30」「今月」「今日」） */
  due?: string;
  /** 目標値と実績（数を持つ行だけ） */
  target?: string;
  actual?: string;
  /** 達成率（0〜100 を超えてもよい） */
  pct?: number;
  tone?: NodeTone;
  /** 数の代わりに出す短い字（タスクの「2/3」・施策の「予算 5 万円」など） */
  count?: string;
  /** まだ配っていない目標値（親 − 子の合計）。あれば赤い札 */
  unallocated?: string;
  /** 見ている人が直せない行（「＋」と「…」を出さない） */
  fixed?: boolean;
}

export interface NodeTodo {
  id: string;
  title: string;
  done: boolean;
  note?: string;
  /** そのタスクの頁。渡した時は、済んだかの印と頁へのリンクにする（済ませるのはタスクの頁） */
  href?: string;
}

export interface NodeAct {
  label: string;
  /** 行き先（本物の道）。無ければその場の操作のボタン */
  href?: string;
  variant?: "primary" | "outlined" | "ghost";
  /** 押した時の動き（href が無い時） */
  onPress?: () => void;
  busy?: boolean;
}

/** 右の面に出す 1 行の中身 */
export interface NodeDetail {
  /** 理由（なぜこの目標・仮説・施策か） */
  why?: string;
  progress?: { label: string; value: number; text: string; tone?: NodeTone };
  facts?: readonly { k: string; v: string }[];
  todosTitle?: string;
  todos?: readonly NodeTodo[];
  memo?: string;
  /** 直せない行は「見るだけ」の札と訳を出す */
  locked?: string;
  acts?: readonly NodeAct[];
}

export interface TreeSplitProps {
  /** 読み上げの名前（「目標の木」など） */
  label: string;
  nodes: readonly TreeNode[];
  details: Readonly<Record<string, NodeDetail>>;
  /** 最初に選ばれている行（値が替わったら、その行を選び直す） */
  selectedId: string;
  /** 最初に閉じている親 */
  closedIds?: readonly string[];
  /** 自分の分でない行を薄く出す */
  dimOthers?: boolean;
  /** 木の上の道具（絞り込み・検索） */
  tools?: ReactNode;
  /** 数の列の見出し（左から 実績・目標値・達成率 の順の字） */
  numbersLabel?: string;
  /** 右の面に画面ごとの中身を足す（値の並びの下） */
  extra?: (node: TreeNode) => ReactNode;
  /** 行の「…」の中身（無ければ「…」を出さない）。行ごとに変える時は関数で渡す */
  rowMenu?: readonly string[] | ((node: TreeNode) => readonly string[]);
  /** 「…」の中を押した時 */
  onMenu?: (node: TreeNode, item: string) => void;
  /** 行の「＋」の名前（「下に足す」）。無ければ出さない */
  addLabel?: string;
  onAdd?: (node: TreeNode) => void;
  /** 選んだ行が替わった時（道や口に使う） */
  onSelect?: (id: string) => void;
  /** 絞り込みで行が 1 つも残らない時の 1 行 */
  none?: string;
}

function OwnerMark({ owner }: { owner: NodeOwner }) {
  if (owner.ai)
    return (
      <span className="k-v2tree-ai" title={owner.name}>
        <Bot aria-hidden="true" size={14} />
        <span className="sr-only">{owner.name}</span>
      </span>
    );
  return <Avatar id={owner.id} name={owner.name} size="sm" />;
}

function Numbers({ n }: { n: TreeNode }) {
  if (n.pct !== undefined && n.target !== undefined)
    return (
      <span className="k-v2tree-num" data-tone={n.tone}>
        <span className="k-v2tree-num-text">
          <strong>{n.actual ?? "—"}</strong>
          <span>{` ／ ${n.target}`}</span>
        </span>
        <progress value={n.pct > 100 ? 100 : n.pct} max={100} aria-label={`${n.title} の達成率`} />
        <span className="k-v2tree-pct">{`${n.pct}%`}</span>
      </span>
    );
  if (n.count) return <span className="k-v2tree-count">{n.count}</span>;
  return null;
}

interface RowCtx {
  kids: ReadonlyMap<string | null, readonly TreeNode[]>;
  closed: ReadonlySet<string>;
  selected: string;
  dimOthers: boolean;
  rowMenu: (node: TreeNode) => readonly string[];
  addLabel: string | undefined;
  onMenu: TreeSplitProps["onMenu"];
  onAdd: TreeSplitProps["onAdd"];
  onFold: (id: string) => void;
  onPick: (id: string) => void;
}

function Branch({ parent, ctx }: { parent: string | null; ctx: RowCtx }) {
  const rows = ctx.kids.get(parent) ?? [];
  if (rows.length === 0) return null;
  return (
    <ul className="k-v2tree-list" data-root={parent === null ? "true" : undefined}>
      {rows.map((n) => {
        const hasKids = (ctx.kids.get(n.id) ?? []).length > 0;
        const open = hasKids && !ctx.closed.has(n.id);
        const items = n.fixed ? [] : ctx.rowMenu(n);
        return (
          <li key={n.id} className="k-v2tree-li">
            <div
              className="k-v2tree-row"
              data-kind={n.kind}
              data-picked={n.id === ctx.selected ? "true" : undefined}
              data-dim={ctx.dimOthers && !n.mine ? "true" : undefined}
            >
              {hasKids ? (
                <button
                  type="button"
                  className="k-v2tree-toggle"
                  aria-expanded={open}
                  aria-label={`${n.title} の下を${open ? "閉じる" : "開く"}`}
                  onClick={() => ctx.onFold(n.id)}
                >
                  <ChevronRight aria-hidden="true" size={16} />
                </button>
              ) : (
                <span className="k-v2tree-spacer" aria-hidden="true" />
              )}
              <button
                type="button"
                className="k-v2tree-main"
                aria-pressed={n.id === ctx.selected}
                onClick={() => ctx.onPick(n.id)}
              >
                <OwnerMark owner={n.owner} />
                <span className="k-v2tree-title">
                  <span className="k-v2tree-layer">{n.layer}</span>
                  <span className="k-v2tree-name">{n.title}</span>
                </span>
                <span className="k-v2tree-tags">
                  {n.mine ? <Badge tone="progress">あなた</Badge> : null}
                  {n.status ? <ToneBadge of={n.status} /> : null}
                  {n.unallocated ? <Badge tone="danger">{`未配分 ${n.unallocated}`}</Badge> : null}
                  {n.due ? <Badge>{n.due}</Badge> : null}
                </span>
                <Numbers n={n} />
              </button>
              <span className="k-v2tree-ops">
                {ctx.addLabel && !n.fixed ? (
                  <button
                    type="button"
                    className="k-v2tree-op"
                    aria-label={`${n.title} の${ctx.addLabel}`}
                    title={ctx.addLabel}
                    onClick={() => ctx.onAdd?.(n)}
                  >
                    <Plus aria-hidden="true" size={16} />
                  </button>
                ) : null}
                {items.length > 0 ? (
                  <Menu>
                    <MenuTrigger className="k-v2tree-op" label={`${n.title} のほかの操作`}>
                      <Ellipsis aria-hidden="true" size={16} />
                    </MenuTrigger>
                    <MenuPopup>
                      {items.map((m) => (
                        <MenuItem key={m} onSelect={() => ctx.onMenu?.(n, m)}>
                          {m}
                        </MenuItem>
                      ))}
                    </MenuPopup>
                  </Menu>
                ) : null}
              </span>
            </div>
            {open ? <Branch parent={n.id} ctx={ctx} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** 親をたどった道（いちばん上から、選んだ行の親まで） */
function trailOf(nodes: readonly TreeNode[], id: string): TreeNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const out: TreeNode[] = [];
  let at = byId.get(id)?.parentId ?? null;
  while (at !== null) {
    const p = byId.get(at);
    if (!p) break;
    out.unshift(p);
    at = p.parentId;
  }
  return out;
}

function PaneActs({ acts }: { acts: readonly NodeAct[] }) {
  return (
    <Row>
      {acts.map((a) =>
        a.href ? (
          <AppLink key={a.label} button={{ variant: a.variant ?? "outlined" }} href={a.href}>
            {a.label}
          </AppLink>
        ) : (
          <button
            key={a.label}
            type="button"
            className="k-btn"
            data-variant={a.variant ?? "outlined"}
            data-size="md"
            disabled={a.busy}
            onClick={a.onPress}
          >
            {a.label}
          </button>
        ),
      )}
    </Row>
  );
}

/** やることの 1 行：頁を持つ物は印とリンク・持たない物はその場のチェック */
function TodoLine({ t }: { t: NodeTodo }) {
  if (!t.href)
    return (
      <Checkbox defaultChecked={t.done} {...(t.note ? { description: t.note } : {})}>
        {t.title}
      </Checkbox>
    );
  const Mark = t.done ? CircleCheck : Circle;
  return (
    <span className="k-v2tree-todo">
      <Mark role="img" aria-label={t.done ? "済み" : "まだ"} size={16} />
      <span>
        <AppLink href={t.href}>{t.title}</AppLink>
        {t.note ? <Note>{t.note}</Note> : null}
      </span>
    </span>
  );
}

/** 右の細い面：選んだ 1 行の中身。枠・区切り・名前と値の升は、タスクの右の詳細と同じ共通の部品（features/V2/detail） */
export function TreePane({
  node,
  trail,
  detail,
  extra,
  onPick,
}: {
  node: TreeNode;
  trail: readonly TreeNode[];
  detail: NodeDetail | undefined;
  extra?: ReactNode;
  onPick?: (id: string) => void;
}) {
  const d = detail ?? {};
  const tags: TagData[] = [
    { label: `${node.layer} · ${node.owner.name}`, tone: "neutral" },
    ...(node.mine ? [{ label: "あなた", tone: "progress" } as const] : []),
    ...(node.status ? [node.status] : []),
    ...(node.due ? [{ label: node.due, tone: "neutral" } as const] : []),
  ];
  return (
    <aside className="k-v2tree-pane" aria-label={`選んだ行：${node.title}`}>
      {trail.length > 0 ? (
        <nav className="k-v2tree-crumbs" aria-label="親の目標">
          {trail.map((t) => (
            <span key={t.id} className="k-v2tree-crumb">
              <button type="button" onClick={() => onPick?.(t.id)}>
                {t.title}
              </button>
              <ChevronRight aria-hidden="true" size={12} />
            </span>
          ))}
        </nav>
      ) : null}
      <Detail
        tags={tags}
        title={node.title}
        {...(d.why ? { ask: d.why } : {})}
        {...(d.acts && d.acts.length > 0 ? { acts: <PaneActs acts={d.acts} /> } : {})}
      >
        {d.progress ? (
          <Meter
            label={d.progress.label}
            value={d.progress.value > 100 ? 100 : d.progress.value}
            text={d.progress.text}
            {...(d.progress.tone ? { tone: d.progress.tone } : {})}
          />
        ) : null}
        {d.facts && d.facts.length > 0 ? <Facts items={d.facts} /> : null}
        {extra}
        {d.todos && d.todos.length > 0 ? (
          <DetailSection
            title={d.todosTitle ?? "やること"}
            acts={
              <span className="k-v2tree-sec-count">{`${d.todos.filter((t) => t.done).length}/${d.todos.length}`}</span>
            }
          >
            <ul className="k-v2tree-todos">
              {d.todos.map((t) => (
                <li key={t.id} data-done={t.done ? "true" : undefined}>
                  <TodoLine t={t} />
                </li>
              ))}
            </ul>
          </DetailSection>
        ) : null}
        {d.memo ? (
          <DetailSection title="メモ">
            <p className="k-v2tree-memo">{d.memo}</p>
          </DetailSection>
        ) : null}
        {d.locked ? <Note>{d.locked}</Note> : null}
      </Detail>
    </aside>
  );
}

/** 左に木・右に選んだ 1 行の中身 */
export function TreeSplit(p: TreeSplitProps) {
  const [selected, setSelected] = useState(p.selectedId);
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set(p.closedIds ?? []));
  // 外から選ぶ行が替わったら（足した目標を選ぶ など）それに合わせる
  const [want, setWant] = useState(p.selectedId);
  if (want !== p.selectedId) {
    setWant(p.selectedId);
    setSelected(p.selectedId);
  }
  const kids = useMemo(() => {
    const m = new Map<string | null, TreeNode[]>();
    for (const n of p.nodes) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n]);
    return m;
  }, [p.nodes]);
  const node = p.nodes.find((n) => n.id === selected) ?? p.nodes[0];
  const pick = (id: string) => {
    setSelected(id);
    p.onSelect?.(id);
  };
  const { rowMenu } = p;
  const onFold = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  /** パンくずから親を選ぶ：閉じていた親は開ける */
  const onPick = (id: string) => {
    pick(id);
    const open = trailOf(p.nodes, id).map((t) => t.id);
    if (open.some((o) => closed.has(o))) setClosed((prev) => new Set([...prev].filter((c) => !open.includes(c))));
  };
  const ctx: RowCtx = {
    kids,
    closed,
    selected: node?.id ?? "",
    dimOthers: p.dimOthers ?? false,
    rowMenu: typeof rowMenu === "function" ? rowMenu : () => rowMenu ?? [],
    addLabel: p.addLabel,
    onMenu: p.onMenu,
    onAdd: p.onAdd,
    onFold,
    onPick: pick,
  };
  return (
    <div className="k-v2tree-split">
      <div className="k-v2tree-left">
        {p.tools ? <div className="k-v2tree-tools">{p.tools}</div> : null}
        <div className="k-v2tree-head" aria-hidden="true">
          <span>目標・仮説・施策・タスク</span>
          <span>{p.numbersLabel ?? "実績 ／ 目標値 · 達成率"}</span>
        </div>
        <div className="k-v2tree" role="group" aria-label={p.label}>
          <Branch parent={null} ctx={ctx} />
          {p.nodes.length === 0 && p.none ? <Note>{p.none}</Note> : null}
        </div>
      </div>
      {node ? (
        <TreePane
          node={node}
          trail={trailOf(p.nodes, node.id)}
          detail={p.details[node.id]}
          extra={p.extra?.(node)}
          onPick={onPick}
        />
      ) : null}
    </div>
  );
}
