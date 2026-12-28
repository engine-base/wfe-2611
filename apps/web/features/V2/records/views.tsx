"use client";
// 台帳 /records（K-2004・下絵）。見た目だけ（口を呼ばない）。台帳ごとに画面を作らない（D-039）：
//   列（columns）と段階（stages）は台帳の形から渡され、同じ部品が 営業の案件・受託開発の制作の進み・経理の請求 を描く。
//   台帳はグループ（部署）ごとに持つ：題の帯の「台帳を切り替える」はグループごとにまとまった選ぶ箱（本番の Menu）。
//     いま見ている台帳は、押す物の中に「グループの札 › 台帳の名前」で出す（切り替えられない人には札と字だけ）。段階の名前は台帳ごとに違う。
//   カンバン：タスクと同じ部品（features/V2/kanban.tsx の Kanban）。列は台帳の形の段階の並びから描く。
//   リスト：チケットの一覧と同じ表（features/V2/list-table.tsx）。段階は色のタグ。表の上に検索条件の帯（探す欄・絞り込みの札・段階の札）。
//   その場の切り替え（探す言葉・札・カンバン／リスト）だけ持つ。
import { useEffect, useState } from "react";
import { Bot, Check, ChevronDown, Plus, Upload } from "lucide-react";
import { Badge, Button, Callout, ColorTag, Empty, PageBody } from "@/components/k";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { PageHeader, PersonName, Row, Tabs, TextLink } from "@/components/k";
import { type ColorKey } from "@/components/k";
import { HeadActs } from "@/features/V2/head-acts";
import { Kanban, type KanbanCardData } from "@/features/V2/kanban";
import { Card, Note, Text } from "@/features/V2/parts";
import { soon } from "@/features/V2/soon";
import { LIST_ALL, ListBand, ListTable, RowTitle, listNone, useListFilter } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup } from "@/features/V2/list-table";
import { GroupTag, LedgerNow, setKey, setName } from "./ledgers";
import { type LedgerGroup, type LedgerSet, type RecordsStage } from "./ledgers";
import "./records.css";
import "@/features/V2/list-roomy.css";

export interface RecordsPerson {
  id: string;
  name: string;
}
export type { RecordsStage } from "./ledgers";
/** 台帳の形から来る列（題と段階の列は部品が出す） */
export interface RecordsColumn {
  /** owner は担当の人（row.owner）を出す。ほかは row.cells[key] の字 */
  key: string;
  label: string;
  num?: boolean;
}
export interface RecordsRow {
  id: string;
  title: string;
  /** 題の下の小さい字（顧客の名前など） */
  sub?: string;
  stage: string;
  owner?: RecordsPerson;
  /** カンバンのカードに出す金額の字 */
  amount?: string;
  /** カンバンのカードの題名の下の 1 行（金額でない台帳：納期・期日 など）。在れば金額より先に出す */
  line?: string;
  /** 段階が動いていない日数（7 日以上だけ渡す） */
  stuckDays?: number;
  /** 見ている人の担当か */
  mine?: boolean;
  cells: Readonly<Record<string, string>>;
}
export type RecordsFilter = "all" | "stuck" | "mine";
export type RecordsLayout = "board" | "list";

export interface RecordsViewProps {
  /** 台帳の名前（案件・制作の進み・請求） */
  ledgerName: string;
  /** いま見ている台帳の id（選ぶ箱の、選んでいる行） */
  ledgerId?: string;
  /** この台帳を持つグループ（部署）。無ければ会社の全部で使う台帳 */
  group?: LedgerGroup;
  /** 切り替えられる台帳（グループごとの組）。canSwitch の時に選ぶ箱に出す */
  ledgerSets?: readonly LedgerSet[];
  /** 渡すと「台帳を切り替える」の箱が開いた形 */
  switchOpen?: boolean;
  /** 帯の下の要約（件数・合計） */
  summary: string;
  stages: readonly RecordsStage[];
  columns: readonly RecordsColumn[];
  rows: readonly RecordsRow[];
  /** 出せる並べ方。1 つなら切り替えを出さない */
  layouts: readonly RecordsLayout[];
  layout?: RecordsLayout;
  /** 出す絞り込み。空なら絞り込みの札を出さない（段階の札は出す） */
  filters: readonly RecordsFilter[];
  filter?: RecordsFilter;
  /** 「止まって」の列を出す */
  showStuck: boolean;
  /** 足す・台帳の形を変える を出す（R1・R2） */
  canEdit: boolean;
  /** 台帳が 2 つ以上あり、切り替えられる */
  canSwitch: boolean;
  /** 閲覧のみ（渡された範囲だけを見る人）。下に出す説明 */
  readOnly?: { note: string };
  /** 「止まっている」に出す、自分のAI の案 */
  stuckAdvice?: { ai: string; text: string };
  /** AI が止まっている時の帯 */
  aiStopped?: boolean;
  /** 表の下の補足 */
  footNote?: string;
  /** 0 件の時の字 */
  empty?: { title: string; text: string };
  /** 1 件の行き先（無ければ本体の道 /records/<id>） */
  recordHref?: (id: string) => string;
  /** 「台帳の形を変える」の行き先（無ければ本体の道） */
  ledgerDefHref?: string;
  /** 「リストを取り込む」を押した時（顧客リストを台帳の下書きにする小窓を開く。小窓は入れ物が持つ） */
  onImport?: () => void;
  /** 選ぶ箱で台帳を選んだ時（台帳の id） */
  onSwitch?: (ledgerId: string) => void;
  /** 選ぶ箱で選べない台帳の id（まだ開けない台帳） */
  ledgerOff?: readonly string[];
  /** 自分のAI の案の「配る」「私がやる」を押した時 */
  onDeal?: () => void;
  onSelf?: () => void;
  /** 絞り込みの札が替わった時（入れ物が「止まっている」を選んだかを知る） */
  onFilter?: (f: RecordsFilter) => void;
  /** 案の「配る」「私がやる」の答えを待つ間（2 つとも押せない形） */
  adviceBusy?: boolean;
}

const SUB = "グループ（部署）ごとの台帳を工程で追い、止まっているものを見つけて次の一手を配る所です";
const SHOW = "show";
const STAGE = "stage";
const FILTER_LABEL: Record<Exclude<RecordsFilter, "all">, string> = { stuck: "止まっている", mine: "自分の担当" };
const LAYOUT_LABEL: Record<RecordsLayout, string> = { board: "カンバン", list: "リスト" };

const isStuck = (r: RecordsRow): boolean => r.stuckDays !== undefined;
const isMine = (r: RecordsRow): boolean => r.mine === true;

/** 探す言葉が当たる字：題・顧客・担当・台帳の形の列の値 */
function textOf(r: RecordsRow): string {
  return [r.title, r.sub ?? "", r.owner?.name ?? "", ...Object.values(r.cells)].join(" ");
}

/** 絞り込みの札の組：絞り込み（止まっている・自分の担当）と、段階（台帳の形の並び） */
function groupsOf(p: RecordsViewProps): ListGroup<RecordsRow>[] {
  const show = p.filters.filter((f): f is Exclude<RecordsFilter, "all"> => f !== "all");
  return [
    ...(show.length > 0
      ? [
          {
            key: SHOW,
            label: "絞り込み",
            options: show.map((f) => ({ value: f, label: FILTER_LABEL[f], match: f === "stuck" ? isStuck : isMine })),
          },
        ]
      : []),
    {
      key: STAGE,
      label: "段階",
      options: p.stages.map((s) => ({ value: s.name, label: s.name, match: (r: RecordsRow) => r.stage === s.name })),
    },
  ];
}

/** カンバンのカード（共通のカード）：上の小さい字＝顧客・題名の下の 1 行＝金額・止まっている物は赤い枠と日数の札・右下＝担当 */
function cardOf(r: RecordsRow, hrefOf: (id: string) => string): KanbanCardData {
  return {
    id: r.id,
    laneId: r.stage,
    title: r.title,
    href: hrefOf(r.id),
    ...(r.sub ? { number: r.sub } : {}),
    ...(r.owner ? { owner: r.owner } : {}),
    ...(r.line ? { line: r.line } : r.amount ? { line: `${r.amount} 円` } : {}),
    ...(r.stuckDays !== undefined
      ? { alert: true, tags: [{ label: `${r.stuckDays}日 止まっている`, tone: "danger" as const }] }
      : {}),
  };
}

/** 1 件の行き先（渡されなければ本体の道） */
const hrefOfRecord = (p: RecordsViewProps): ((id: string) => string) => p.recordHref ?? ((id) => `/records/${id}`);

/** 表の列：題（下に顧客）・段階（色のタグ）・台帳の形の列・止まっている日数 */
function colsOf(p: RecordsViewProps): ListColumn<RecordsRow>[] {
  const hrefOf = hrefOfRecord(p);
  const colorOfStage = (name: string): ColorKey => p.stages.find((s) => s.name === name)?.color ?? "gray";
  return [
    {
      key: "title",
      header: p.ledgerName,
      cell: (r) => (
        <RowTitle href={hrefOf(r.id)} sub={r.sub}>
          {r.title}
        </RowTitle>
      ),
    },
    { key: "stage", header: "段階", cell: (r) => <ColorTag color={colorOfStage(r.stage)}>{r.stage}</ColorTag> },
    ...p.columns.map((c): ListColumn<RecordsRow> => ({
      key: c.key,
      header: c.label,
      cell: (r) =>
        c.key === "owner" && r.owner ? <PersonName id={r.owner.id} name={r.owner.name} /> : (r.cells[c.key] ?? "—"),
      ...(c.num ? { num: true } : {}),
    })),
    ...(p.showStuck
      ? [
          {
            key: "stuck",
            header: "止まって",
            num: true,
            cell: (r: RecordsRow) =>
              r.stuckDays === undefined ? "—" : <Badge tone="danger">{`${r.stuckDays}日`}</Badge>,
          },
        ]
      : []),
  ];
}

/** 0 件でない時の中身：検索条件の帯 → 見え方（カンバン／リスト）→ 自分のAI の案・補足 */
function RecordsBody({ p }: { p: RecordsViewProps }) {
  const [layout, setLayout] = useState<RecordsLayout>(p.layout ?? p.layouts[0] ?? "list");
  const searchLabel = "題・顧客・担当で探す";
  const { shown, picks, band } = useListFilter(p.rows, {
    search: { label: searchLabel, text: textOf },
    groups: groupsOf(p),
    init: p.filter && p.filter !== "all" ? { picks: { [SHOW]: p.filter } } : undefined,
  });
  const show = picks[SHOW] ?? LIST_ALL;
  const stuckOnly = show === "stuck";
  const { onFilter } = p;
  useEffect(() => {
    onFilter?.(show === "stuck" || show === "mine" ? show : "all");
  }, [onFilter, show]);

  const board = (
    <div className="k-v2rec-body">
      <Kanban
        label={`${p.ledgerName}のカンバン`}
        lanes={p.stages.map((s) => ({ id: s.name, name: s.name, color: s.color, ...(s.done ? { done: true } : {}) }))}
        cards={shown.map((r) => cardOf(r, hrefOfRecord(p)))}
      />
      <Note>
        列は台帳の形にある段階です。段階の名前と並びは、グループの台帳ごとに違います。列を増やす・減らすのは「台帳の形を変える」から。赤い枠は
        7 日以上止まっているものです。
      </Note>
    </div>
  );
  const list = (
    <ListTable
      className="k-v2lt-roomy"
      label={`${p.ledgerName}の一覧`}
      columns={colsOf(p)}
      rows={shown}
      rowKey={(r) => r.id}
      none={listNone(band.narrowed)}
    />
  );

  return (
    <>
      <ListBand searchLabel={searchLabel} band={band} />
      <Note>{`${setName(p.group)} › ${p.ledgerName}：${p.summary}`}</Note>
      {stuckOnly ? <Note>段階が 7 日以上動いていないものです。</Note> : null}
      {p.layouts.length > 1 ? (
        <Tabs
          label="見え方"
          value={layout}
          onValueChange={(v) => setLayout(v === "board" ? "board" : "list")}
          items={p.layouts.map((l) => ({ value: l, label: LAYOUT_LABEL[l], panel: l === "board" ? board : list }))}
        />
      ) : p.layouts[0] === "board" ? (
        board
      ) : (
        list
      )}
      {stuckOnly && p.stuckAdvice && !p.aiStopped ? (
        <Card
          tone="ai"
          title={
            <>
              <Bot size={16} aria-hidden="true" /> {p.stuckAdvice.ai}
            </>
          }
        >
          <Text>{p.stuckAdvice.text}</Text>
          <Row>
            <Button size="sm" onClick={p.onDeal} disabled={p.adviceBusy === true}>
              配る
            </Button>
            <Button size="sm" variant="ghost" onClick={p.onSelf} disabled={p.adviceBusy === true}>
              私がやる
            </Button>
          </Row>
        </Card>
      ) : null}
      {p.footNote ? <Note>{p.footNote}</Note> : null}
      {p.readOnly ? <Note>{p.readOnly.note}</Note> : null}
    </>
  );
}

/** 「台帳を切り替える」：グループごとにまとまった選ぶ箱。押す物の中に、いま見ている台帳（グループの札 › 台帳の名前）を出す */
function LedgerSwitch({ p, sets }: { p: RecordsViewProps; sets: readonly LedgerSet[] }) {
  return (
    <Menu defaultOpen={p.switchOpen ?? false}>
      <MenuTrigger
        className="k-btn k-v2rec-switch"
        variant="outlined"
        label={`台帳を切り替える（いま：${setName(p.group)}の${p.ledgerName}）`}
      >
        <LedgerNow group={p.group} name={p.ledgerName} />
        <ChevronDown size={16} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end" className="k-v2rec-pick">
        {sets.map((s) => (
          <div key={setKey(s)} className="k-v2rec-pick-set" role="group" aria-label={`${setName(s.group)}の台帳`}>
            <div className="k-v2rec-pick-head">
              <GroupTag group={s.group} size="sm" />
            </div>
            {s.ledgers.map((l) => (
              <MenuItem
                key={l.id}
                {...(p.onSwitch ? { onSelect: () => p.onSwitch?.(l.id) } : {})}
                {...(p.ledgerOff?.includes(l.id) ? { disabled: true } : {})}
              >
                <span className="k-v2rec-pick-name">{l.name}</span>
                <span className="k-v2rec-pick-count">{`${l.count} 件`}</span>
                {l.id === p.ledgerId ? <Check size={16} aria-label="いま見ている台帳" /> : null}
              </MenuItem>
            ))}
          </div>
        ))}
      </MenuPopup>
    </Menu>
  );
}

export function RecordsView(p: RecordsViewProps) {
  const isEmpty = p.rows.length === 0;
  return (
    <PageBody labelledBy="records-title">
      <PageHeader
        id="records-title"
        title="台帳"
        sub={SUB}
        actions={
          <HeadActs>
            {p.readOnly ? <Badge>閲覧のみ</Badge> : null}
            {p.canSwitch && p.ledgerSets ? (
              <LedgerSwitch p={p} sets={p.ledgerSets} />
            ) : (
              <LedgerNow group={p.group} name={p.ledgerName} />
            )}
            {p.canEdit ? <TextLink href={p.ledgerDefHref ?? "/settings/ledgers"}>台帳の形を変える</TextLink> : null}
            {p.canEdit ? (
              <Button variant="outlined" icon={<Upload size={16} />} onClick={p.onImport}>
                リストを取り込む
              </Button>
            ) : null}
            {/* 1 件を足す小窓はまだ無い（準備中の形で置く） */}
            {p.canEdit && !isEmpty ? (
              <Button icon={<Plus size={16} />} {...soon(`${p.ledgerName}を足す`)}>{`${p.ledgerName}を足す`}</Button>
            ) : null}
          </HeadActs>
        }
      />
      <div className="k-v2rec-body">
        {p.aiStopped ? (
          <Callout tone="warn" title="AI は止まっています">
            台帳を見る・足す・段階を動かすのはそのままできます。止まっているものを見つけて配る所だけ止まっています。運営が直しています。
          </Callout>
        ) : null}
        {isEmpty ? (
          <Empty
            title={p.empty?.title ?? `まだ${p.ledgerName}がありません`}
            action={
              p.canEdit ? (
                <Row>
                  <Button
                    icon={<Plus size={16} />}
                    {...soon(`${p.ledgerName}を足す`)}
                  >{`${p.ledgerName}を足す`}</Button>
                  <Button variant="outlined" icon={<Upload size={16} />} onClick={p.onImport}>
                    リストを取り込む
                  </Button>
                </Row>
              ) : null
            }
          >
            {p.empty?.text}
          </Empty>
        ) : (
          <RecordsBody p={p} />
        )}
      </div>
    </PageBody>
  );
}
