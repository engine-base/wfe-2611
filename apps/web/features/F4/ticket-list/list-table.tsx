// チケットの表（K-251・キャンバス Main の表・一覧の共通の部品）。列は list-columns.tsx の 9 つのうち表示設定で選んだもの。
//   番号と題名は /tickets/<id> へのリンク（next/link：画面の中で移り、外枠の口を読み直さない・K-235）。担当者は人の丸（共通の部品 Avatar）と普通の字の名前（色つきの札は種別と状態だけ・K-1675）、AI に任せていれば名前の横に「AI」の札（「〈名前〉のAI」とは書かない・D-128.26）。
//   グループ・予定・実績は一覧の口に値が無いので空（D-144.3）。期限切れの行は期限の横に炎の印（読み上げ「期限切れ」）。題名は字のまま出す（K251-UI-016）。
//   渡されて自分がまだ答えていない行は、題名の前に渡した人の印（HandedMark・K-2044）。
//   自分に関わるものは期限で区切る（期限切れ・今日まで・今週・来週以降・件数は出さない）。読んだ行全部を区切り直し、中は口の並びのまま。
//   下に「もっと見る」（次がある時だけ・押している間は押せない）。次の分が読めなかったら、読んだ行を残して「もう一度」（木の続きの 429 は待つ秒の間は押せない）
//   K-252・K-2055：一覧・グループの一覧は行の頭に選ぶ印（列の頭は td で見出しに数えない・selectable）。pick を渡すと押せる（本番）・渡さない下絵は押せない形。
//     番号と題名のリンクは、広い幅（1024 以上）では移らずに右に詳細を開く（onOpen が開いたら移らない・修飾キーつきは移る）
//   K-1594：一覧・グループの一覧は親子の木（tree を渡したとき）。行は口が返した木の並び（親 → 子 → 孫・50 行ずつ・K-1675）で、閉じた親の子孫の行は描かない（tr を出さない）。
//     行に id（つまみの aria-controls が指す）・data-depth（字下げの段 0〜2）・data-level（木の上の段 1〜）・data-ctx（絞り込みの外の親）。
//   K-2069：状態・担当者・グループでまとめる（groups を渡したとき）は、口が返したまとまりの順に見出しの行（名前と全部の件数）を付ける。期限の区切りはしない（list-row-groups.ts）
//     題名の列に字下げ・つまみ・子の数・札（list-tree-cell.tsx）。絞り込みの外の親は選ぶ印を出さず（セルは空）、期限切れの印も出さない（字を薄く）
import { Bot, Flame, Repeat } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Fragment, memo, type MouseEvent, type ReactNode } from "react";
import { Avatar, Checkbox, ColorTag, colorOf } from "@/components/k";
import { HandedMark } from "@/features/F7/due/due-mark";
import * as F7 from "@/features/F7/list-slots";
import { isPlainClick } from "@/lib/plain-click";
import { COLUMN_LABEL, type ColumnKey } from "./list-columns";
import { indentOf, type TreeRow } from "./list-tree";
import { TreeTitle, treeRowId, type TreeCellProps } from "./list-tree-cell";
import "./list-tree.css";
import type { TreeView } from "./use-list-tree";
import { ListMore } from "./list-more";
import { groupRows, type RowGroups } from "./list-row-groups";
import type { ListItem, ReadError } from "./use-ticket-list";
import "@/features/F7/overview/tones.css";

const DAY = 86_400_000;
const JST = 9 * 3_600_000;

/** 日付（YYYY-MM-DD か ISO）を日本時間の MM/DD に */
export function mmdd(v: string | null | undefined): string {
  if (!v) return "";
  const t = Date.parse(v.length === 10 ? `${v}T00:00:00+09:00` : v);
  if (Number.isNaN(t)) return "";
  return new Date(t + JST).toISOString().slice(5, 10).replace("-", "/");
}

export type SectionKey = "overdue" | "today" | "week" | "later";
const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "overdue", label: "期限切れ" },
  { key: "today", label: "今日まで" },
  { key: "week", label: "今週" },
  { key: "later", label: "来週以降" },
];

/** 日本時間の今日と今週の日曜（週は月曜から）を YYYY-MM-DD で */
function jstDays(now: number): { today: string; sunday: string } {
  const d = new Date(now + JST);
  const toSunday = (7 - d.getUTCDay()) % 7;
  return {
    today: d.toISOString().slice(0, 10),
    sunday: new Date(d.getTime() + toSunday * DAY).toISOString().slice(0, 10),
  };
}

/** 行の区切り：期限切れ → 期限が今日以前 → 今週の日曜まで → ほか（期限なしを含む） */
export function sectionOf(row: ListItem, now: number): SectionKey {
  if (row.overdue) return "overdue";
  if (!row.due_on) return "later";
  const { today, sunday } = jstDays(now);
  if (row.due_on <= today) return "today";
  if (row.due_on <= sunday) return "week";
  return "later";
}

function Assignee({ row }: { row: ListItem }) {
  const name = row.assignee?.display_name ?? "";
  return (
    <span className="k-list-who">
      {name ? <Avatar id={row.assignee?.id ?? name} name={name} /> : null}
      {name}
      {row.delegated_to_clone ? (
        <span className="k-list-ai" role="img" aria-label="AI に任せている" title="AI に任せている">
          <Bot aria-hidden="true" />
          AI
        </span>
      ) : null}
    </span>
  );
}

/** 行のリンクを押したとき。右に詳細を開いたら true（移らない） */
export type OpenRow = (row: ListItem) => boolean;

function openClick(row: ListItem, onOpen: OpenRow | undefined) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen || !isPlainClick(e)) return;
    if (onOpen(row)) e.preventDefault();
  };
}

/** 列ごとのセル（td の属性と中身）。種別と状態は色のタグ（色は口の color_key・K-1623）。tree があれば題名の列に字下げ・つまみ・子の数・札を足す */
export function cellOf(
  key: ColumnKey,
  row: ListItem,
  onOpen?: OpenRow,
  tree?: TreeCellProps,
  marks?: ReadonlyMap<string, string>,
): { className?: string; late?: boolean; body: ReactNode } {
  const href = `/tickets/${encodeURIComponent(row.id)}` as Route;
  const handed = row.handed ? <HandedMark from={row.handed.from.display_name} /> : null;
  switch (key) {
    case "kind":
      return {
        body: row.kind ? <ColorTag color={colorOf(row.kind)}>{row.kind.name}</ColorTag> : null,
      };
    case "number":
      return {
        body: (
          <Link className="k-list-link k-list-number" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
            {row.number}
          </Link>
        ),
      };
    case "repeat": {
      // くり返すチケットの印（K-2022）。印の無い行の升は空
      const mark = marks?.get(row.id);
      return {
        body: mark ? (
          <span className="k-list-repeat" role="img" aria-label={`くり返す（${mark}）`}>
            <Repeat size={14} aria-hidden="true" />
            {mark}
          </span>
        ) : null,
      };
    }
    case "title":
      if (tree)
        return {
          className: "k-list-title-cell",
          body: (
            <TreeTitle
              {...tree}
              link={
                <>
                  {handed}
                  <Link className="k-list-link" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
                    <span className="k-list-tree-title">{row.title}</span>
                  </Link>
                </>
              }
            />
          ),
        };
      return {
        className: "k-list-title-cell",
        body: (
          <>
            {handed}
            <Link className="k-list-link" href={href} prefetch={false} onClick={openClick(row, onOpen)}>
              {row.title}
            </Link>
          </>
        ),
      };
    case "stage":
      return {
        body: row.stage ? <ColorTag color={colorOf(row.stage)}>{row.stage.name}</ColorTag> : null,
      };
    case "assignee":
      return { body: <Assignee row={row} /> };
    case "due":
      return {
        late: row.overdue,
        body: (
          <>
            {row.due_on && row.due_time ? `${mmdd(row.due_on)} ${row.due_time}` : mmdd(row.due_on)}
            <F7.DueMarkSlot row={row}>
              {row.overdue ? (
                <span className="k-list-late" role="img" aria-label="期限切れ">
                  <Flame aria-hidden="true" />
                </span>
              ) : null}
            </F7.DueMarkSlot>
          </>
        ),
      };
    case "updated":
      return { className: "k-list-dim", body: mmdd(row.updated_at) };
    default:
      // グループ・予定・実績：一覧の口に値が無いので空（D-144.3）
      return { className: "k-list-dim", body: null };
  }
}

/** 選ぶ印を押せる形にする口（本番は use-list-bulk.tsx が渡す・K-2055。渡さない下絵は押せない形） */
export interface ListPick {
  /** 選んでいる行の id */
  ids: ReadonlySet<string>;
  onPick: (id: string, on: boolean) => void;
  /** 列の頭の印：今出ている行を全部選ぶ・全部やめる */
  onAll: (on: boolean) => void;
}

interface PickCellProps {
  label: string;
  /** 渡したら押せる */
  live?: { checked: boolean; onChange: (on: boolean) => void } | undefined;
  /** 選べる人かの答えを待つ間（空の升で場所だけ取る） */
  wait?: boolean | undefined;
}

/** 行の頭の選ぶ印（live が無ければ使えない・disabled で印は付かない） */
function PickCell({ label, live, wait = false }: PickCellProps) {
  if (wait) return <td className="k-list-pick" />;
  return (
    <td className="k-list-pick">
      {live ? (
        <Checkbox
          aria-label={label}
          checked={live.checked}
          onChange={(e) => live.onChange(e.target.checked)}
          data-choice="f4-list-table"
        />
      ) : (
        <Checkbox disabled aria-label={label} title="選ぶ（準備中）" data-choice="f4-list-table" />
      )}
    </td>
  );
}

interface RowProps {
  row: ListItem;
  columns: ColumnKey[];
  selectable: boolean;
  open: boolean;
  onOpen: OpenRow | undefined;
  /** 木の行（K-1594）：行の木の 1 行・id の頭・その行が開いているか・開け閉め。どれも、ほかの行の開け閉めでは替わらない */
  tree?: TreeCellProps;
  /** くり返すチケットの印（K-2022） */
  marks?: ReadonlyMap<string, string> | undefined;
  /** 選んでいるか（pick を渡した時だけ・K-2040） */
  picked?: boolean | undefined;
  onPick?: ListPick["onPick"] | undefined;
  pickWait?: boolean | undefined;
}

/** 1 行。memo：渡す物が同じ行は描き直さない（木で 1 つ開け閉めしたとき、替わる行だけ描く・K-1594） */
const Row = memo(function Row({
  row,
  columns,
  selectable,
  open,
  onOpen,
  tree,
  marks,
  picked,
  onPick,
  pickWait,
}: RowProps) {
  const ctx = tree?.node.ctx === true;
  // 絞り込みの外の親は期限切れの印を出さない（条件に合う行ではない・字を薄くするだけ）
  const shown = ctx && row.overdue ? { ...row, overdue: false } : row;
  const live = onPick ? { checked: picked === true, onChange: (on: boolean) => onPick(row.id, on) } : undefined;
  return (
    <tr
      id={tree ? treeRowId(tree.uid, row.id) : undefined}
      data-ticket={row.id}
      data-open={open || undefined}
      data-depth={tree ? indentOf(tree.node.depth) : undefined}
      data-level={tree ? tree.node.depth + 1 : undefined}
      data-ctx={ctx || undefined}
      data-picked={picked || undefined}
    >
      {selectable ? (
        ctx ? (
          <td className="k-list-pick" />
        ) : (
          <PickCell label={`${row.number} を選ぶ`} live={live} wait={pickWait} />
        )
      ) : null}
      {columns.map((k) => {
        const c = cellOf(k, shown, onOpen, tree, marks);
        return (
          <td key={k} className={c.className} data-late={c.late || undefined}>
            {c.body}
          </td>
        );
      })}
    </tr>
  );
}, sameRow);

/** 木の 1 行の中身が同じか（続きの行が届くたびに組を作り直すので、替わっていない行は描き直さない） */
function sameNode(a: TreeRow | undefined, b: TreeRow | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return (
    a.row === b.row &&
    a.depth === b.depth &&
    a.parentId === b.parentId &&
    a.kids === b.kids &&
    a.firstKid === b.firstKid &&
    a.ctx === b.ctx
  );
}

/** Row の渡す物が同じか（tree は毎回作る組なので中身で比べる） */
function sameRow(a: RowProps, b: RowProps): boolean {
  return (
    a.row === b.row &&
    a.columns === b.columns &&
    a.selectable === b.selectable &&
    a.open === b.open &&
    a.onOpen === b.onOpen &&
    a.picked === b.picked &&
    a.onPick === b.onPick &&
    a.pickWait === b.pickWait &&
    sameNode(a.tree?.node, b.tree?.node) &&
    a.tree?.uid === b.tree?.uid &&
    a.tree?.open === b.tree?.open &&
    a.tree?.setOpen === b.tree?.setOpen
  );
}

export interface ListTableProps {
  rows: ListItem[];
  columns: ColumnKey[];
  /** 期限で区切る（自分に関わるもの） */
  sections: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: ReadError | null;
  onMore: () => void;
  /** 行の頭に選ぶ印（一覧・グループの一覧だけ） */
  selectable?: boolean;
  /** 番号・題名を押したとき（右に詳細を開いたら true） */
  onOpen?: OpenRow;
  /** 右に開いている行の id */
  openId?: string | null;
  /** 前の並びを残して読み直している間（表の箱だけを薄く・K-1398 の共通の印 data-stale・K-1400） */
  stale?: boolean;
  /** 親子の木（K-1594）。渡したら rows の代わりに木の並びで描く（期限の区切りはしない） */
  tree?: TreeView;
  /** 行のまとまり（K-2069）。渡したら見出しを付けて描く（tree・sections より先に見る） */
  groups?: RowGroups;
  /** くり返すチケットの印（チケットの id → 印の字・K-2022）。列 repeat の升に出す */
  marks?: ReadonlyMap<string, string>;
  /** 選ぶ印を押せる形にする（渡さない下絵は押せない形） */
  pick?: ListPick;
  /** 選べる人かの答えを待つ間：選ぶ印の所は空の升（K-2055） */
  pickWait?: boolean;
}

type BodyProps = Pick<
  ListTableProps,
  "rows" | "columns" | "sections" | "groups" | "onOpen" | "openId" | "tree" | "marks" | "pick" | "pickWait"
> & {
  selectable: boolean;
};

function Body({ rows, columns, sections, groups, selectable, onOpen, openId, tree, marks, pick, pickWait }: BodyProps) {
  const pickOf = (id: string) => (pick ? { picked: pick.ids.has(id), onPick: pick.onPick } : { pickWait });
  if (tree && !groups)
    return tree.rows.map((node) => (
      <Row
        key={node.id}
        row={node.row}
        columns={columns}
        selectable={selectable}
        open={node.id === openId}
        onOpen={onOpen}
        tree={{ node, uid: tree.uid, open: tree.isOpen(node.id), setOpen: tree.setOpen }}
        marks={marks}
        {...pickOf(node.id)}
      />
    ));
  const row = (r: ListItem) => (
    <Row
      key={r.id}
      row={r}
      columns={columns}
      selectable={selectable}
      open={r.id === openId}
      onOpen={onOpen}
      marks={marks}
      {...pickOf(r.id)}
    />
  );
  const span = columns.length + (selectable ? 1 : 0);
  if (groups)
    return groupRows(rows, groups).map((g) => (
      <Fragment key={g.key}>
        <tr className="k-list-section" data-group={g.key}>
          <td colSpan={span}>
            {g.label}
            {g.count === null ? null : <span className="k-list-dim"> {g.count} 件</span>}
          </td>
        </tr>
        {g.rows.map(row)}
      </Fragment>
    ));
  if (!sections) return rows.map(row);
  const now = Date.now();
  return SECTIONS.map((s) => {
    const mine = rows.filter((r) => sectionOf(r, now) === s.key);
    if (!mine.length) return null;
    return (
      <Fragment key={s.key}>
        <tr className="k-list-section" data-section={s.key}>
          <td colSpan={span}>{s.label}</td>
        </tr>
        {mine.map(row)}
      </Fragment>
    );
  });
}

export function ListTable({
  rows,
  columns,
  sections,
  hasMore,
  loadingMore,
  moreError,
  onMore,
  selectable = false,
  onOpen,
  openId = null,
  stale = false,
  tree,
  groups,
  marks,
  pick,
  pickWait = false,
}: ListTableProps) {
  // 列の頭の印は、今出ている行（絞り込みの外の親を除く）が全部選ばれている時だけ付く
  const shownIds = tree ? tree.rows.filter((n) => !n.ctx).map((n) => n.id) : rows.map((r) => r.id);
  const all = pick
    ? { checked: shownIds.length > 0 && shownIds.every((id) => pick.ids.has(id)), onChange: pick.onAll }
    : undefined;
  return (
    <>
      <div
        className="k-list-scroll k-fixed-scroll"
        data-stale={stale ? "" : undefined}
        aria-busy={stale ? "true" : undefined}
      >
        <table className="k-list-table" aria-label="チケットの一覧" data-tree={tree ? "" : undefined}>
          <thead>
            <tr>
              {selectable ? <PickCell label="すべて選ぶ" live={all} wait={pickWait} /> : null}
              {columns.map((k) => (
                <th key={k} scope="col">
                  {COLUMN_LABEL[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Body
              rows={rows}
              columns={columns}
              sections={sections}
              selectable={selectable}
              onOpen={onOpen}
              openId={openId}
              pickWait={pickWait}
              {...(tree ? { tree } : {})}
              {...(groups ? { groups } : {})}
              {...(marks ? { marks } : {})}
              {...(pick ? { pick } : {})}
            />
          </tbody>
        </table>
        {/* 「もっと見る」は流れる行の最後に置く（箱の下に固定しない・K-1900） */}
        <ListMore hasMore={hasMore} loading={loadingMore} error={moreError} onMore={onMore} />
      </div>
    </>
  );
}
