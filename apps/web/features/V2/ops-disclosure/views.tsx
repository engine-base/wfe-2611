"use client";
// 運営：開示資料 /ops/disclosure（K-2012・D-085）。見た目だけ（値は props・口は呼ばない）
//   表は 3 つとも、今の運営の画面と同じ表（幅で出し分ける表＝features/V2/ops-list.tsx の OpsList。版とサブプロセッサには絞り込みの札・探す欄）。
//   新しい版が全社に届くまでの流れも同じ表（いつ・誰が・何を・進み）：狭い幅は 1 行 1 枚の組になり、右の列が画面の外に出ない
import { FileText, Plus, Send, Undo2, Upload } from "lucide-react";
import { Badge, Button, Callout, Empty, ErrorState, LoadingBody, PageBody } from "@/components/k";
import { PageHeader, Row, Section } from "@/components/k";
import { type BadgeTone } from "@/components/k";
import { type RespColumn } from "@/features/F12/shared/resp-table";
import { HeadActs } from "@/features/V2/head-acts";
import { soon } from "@/features/V2/soon";
import { type StepData } from "@/features/V2/detail";
import { OpsList, type OpsFilter } from "@/features/V2/ops-list";
import { ToneBadge } from "@/features/V2/parts";
import { KV, Note, Stack } from "@/features/V2/parts";

export type DisclosureStatus = "draft" | "live" | "old";

export interface DisclosureVersionRow {
  version: string;
  generatedAt: string;
  changed: string;
  /** お知らせを送った日（例「12/16 送付」）。まだなら null */
  noticedAt: string | null;
  status: DisclosureStatus;
}
export interface DpaView {
  version: string;
  /** 法務が確かめた日と中身 */
  checked: string;
  /** 置いた PDF の名前と大きさ */
  file?: string;
  /** 置いた時と人 */
  placed?: string;
  /** 会社に出ている版と同じか（false の時だけ、まだ出ていない事を字で出す） */
  live?: boolean;
  /** 締結した会社の数（数の出どころの表がまだ無いので、本体は渡さない＝行を出さない） */
  signed?: number;
}
export interface SubprocessorRow {
  id: string;
  name: string;
  purpose: string;
  place: string;
  data: string;
  since: string;
  /** 全社へのお知らせ（例「済」「12/16 通知」「未通知」） */
  noticed: string;
  /** もう全社に知らせたか（false の時だけ札を色なしで出す。渡さなければ知らせた形） */
  announced?: boolean;
}
export interface OpsDisclosureViewProps {
  versions: readonly DisclosureVersionRow[];
  /** 成果物から作り直した結果、公開中の版との差分が在るか（在るときだけ新しい版を出せる） */
  hasDiff: boolean;
  dpa: DpaView | null;
  subprocessors: readonly SubprocessorRow[];
  /** 新しい版が全社に届くまでの動き（誰が・いつ・何を）。無ければ流れ図を出さない */
  flow?: readonly StepData[];
  /** 題の帯の「新しい版を出す」・下書きの行の「出す（全社にお知らせ）」を押した時 */
  onPublish?: () => void;
  /** 前の版の行の「この版に戻す」を押した時（版の名前） */
  onRevert?: (version: string) => void;
  /** 何日前に全社へ知らせるか（運営が決めた値） */
  noticeDays: number;
  /** 読み込み中・読めなかった時は、表の代わりにその形を出す */
  load?: "loading" | "error";
  onRetry?: () => void;
  /** 変えられる運営の人か（渡さなければ変えられる） */
  canEdit?: boolean;
  /** 「サブプロセッサを足す」を押した時（無ければ準備中の形） */
  onAddSubprocessor?: () => void;
  /** 「雛形を置く」「雛形を差し替える」を押した時（無ければ準備中の形） */
  onPlaceDpa?: () => void;
  /** 「PDF を開く」を押した時（無ければ出さない） */
  onOpenDpa?: () => void;
}

export const READONLY_TITLE = "「お知らせ」ができる運営の人だけが変えられます";
/** 押せない形（変えられない運営の人）。Tab は止まるが、押しても何も呼ばない */
const locked = (canEdit: boolean) => (canEdit ? {} : { "aria-disabled": true, title: READONLY_TITLE });
const canEditOf = (p: OpsDisclosureViewProps): boolean => p.canEdit !== false;

const STATUS: Record<DisclosureStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "下書き", tone: "warning" },
  live: { label: "公開中", tone: "success" },
  old: { label: "前の版", tone: "neutral" },
};

const versionColumns = (p: OpsDisclosureViewProps): RespColumn<DisclosureVersionRow>[] => [
  { key: "version", header: "版", card: "title", nowrap: true, cell: (r) => r.version },
  { key: "generatedAt", header: "生成", nowrap: true, cell: (r) => r.generatedAt },
  { key: "changed", header: "何が変わった", cell: (r) => r.changed },
  {
    key: "noticed",
    header: "お知らせ",
    nowrap: true,
    cell: (r) => (r.noticedAt ? <Badge tone="success">{r.noticedAt}</Badge> : <Badge>未送付</Badge>),
  },
  { key: "status", header: "状態", nowrap: true, cell: (r) => <ToneBadge of={STATUS[r.status]} /> },
  {
    key: "act",
    header: "操作",
    card: "action",
    cell: (r) => {
      if (r.status === "draft")
        return (
          <Button
            size="sm"
            icon={<Send size={14} />}
            aria-label={`${r.version} を出す（全社にお知らせ）`}
            {...locked(canEditOf(p))}
            onClick={canEditOf(p) ? p.onPublish : undefined}
          >
            出す（全社にお知らせ）
          </Button>
        );
      if (r.status === "old")
        return (
          <Button
            variant="ghost"
            size="sm"
            icon={<Undo2 size={14} />}
            aria-label={`${r.version} に戻す`}
            {...locked(canEditOf(p))}
            onClick={canEditOf(p) ? () => p.onRevert?.(r.version) : undefined}
          >
            この版に戻す
          </Button>
        );
      return "—";
    },
  },
];

/** 流れの 1 つの進み（済み・差し戻し・いま・待ち）の札。レーンの流れ図（features/V2/detail.tsx の Lanes）の色分けと同じ意味 */
const STEP_MARK: Record<NonNullable<StepData["mark"]>, { label: string; tone: BadgeTone }> = {
  done: { label: "済み", tone: "success" },
  back: { label: "差し戻し", tone: "danger" },
  now: { label: "いま", tone: "progress" },
  wait: { label: "待ち", tone: "warning" },
};
/** 新しい版が全社に届くまでの表の 1 行（並びの順の番号つき） */
type FlowRow = StepData & { no: number };
const FLOW_COLUMNS: RespColumn<FlowRow>[] = [
  { key: "at", header: "いつ", nowrap: true, cell: (r) => r.at },
  { key: "who", header: "誰が", nowrap: true, cell: (r) => r.who },
  { key: "what", header: "何を", card: "title", cell: (r) => r.what },
  { key: "mark", header: "進み", nowrap: true, cell: (r) => <ToneBadge of={STEP_MARK[r.mark ?? "done"]} /> },
];

const SUB_COLUMNS: RespColumn<SubprocessorRow>[] = [
  { key: "name", header: "会社", card: "title", cell: (r) => r.name },
  { key: "purpose", header: "目的", cell: (r) => r.purpose },
  { key: "place", header: "所在", nowrap: true, cell: (r) => r.place },
  { key: "data", header: "扱うデータ", cell: (r) => r.data },
  { key: "since", header: "有効", nowrap: true, cell: (r) => r.since },
  {
    key: "noticed",
    header: "通知",
    nowrap: true,
    cell: (r) => (r.announced === false ? <Badge>{r.noticed}</Badge> : <Badge tone="success">{r.noticed}</Badge>),
  },
];

const VERSION_FILTERS: readonly OpsFilter<DisclosureVersionRow>[] = (["draft", "live", "old"] as const).map((s) => ({
  key: s,
  label: STATUS[s].label,
  test: (r: DisclosureVersionRow) => r.status === s,
}));

/** サブプロセッサの絞り込み：所在（行に在るものだけ） */
const placeFilters = (rows: readonly SubprocessorRow[]): OpsFilter<SubprocessorRow>[] =>
  [...new Set(rows.map((r) => r.place))].map((place) => ({
    key: place,
    label: place,
    test: (r: SubprocessorRow) => r.place === place,
  }));

export function OpsDisclosureView(p: OpsDisclosureViewProps) {
  const canEdit = canEditOf(p);
  return (
    <PageBody labelledBy="ops-disclosure-title">
      <PageHeader
        id="ops-disclosure-title"
        title="開示資料"
        sub="会社に見せる開示資料の版を出し、全社に知らせる所です。中身は設計から機械で作り、人が書くのは DPA の雛形だけです。"
        actions={
          <HeadActs>
            <Button
              icon={<Upload size={14} />}
              disabled={canEdit && (!p.hasDiff || p.load !== undefined)}
              {...locked(canEdit)}
              onClick={canEdit ? p.onPublish : undefined}
            >
              新しい版を出す
            </Button>
          </HeadActs>
        }
      />
      {p.load === "loading" ? (
        <LoadingBody label="開示資料を読み込んでいます…" shape="table" />
      ) : p.load === "error" ? (
        <ErrorState code="E-PAGE-003" acts={[p.onRetry ?? (() => undefined)]} />
      ) : (
        <DisclosureBody p={p} canEdit={canEdit} />
      )}
    </PageBody>
  );
}

function DisclosureBody({ p, canEdit }: { p: OpsDisclosureViewProps; canEdit: boolean }) {
  const placeLabel = p.dpa ? "雛形を差し替える" : "雛形を置く";
  return (
    <>
      <Section title="開示資料の版">
        {p.versions.length === 0 ? (
          <Empty title="まだ版がありません">
            「新しい版を出す」を押すと、設計から第 1 版を作ります。出すと、全社のお知らせの一覧に載ります。
          </Empty>
        ) : (
          <Stack>
            {p.hasDiff ? null : (
              <Callout>設計から作り直した結果は、公開中の版と同じです。差分があるときだけ新しい版を出せます。</Callout>
            )}
            {p.flow ? (
              <>
                <Note>新しい版が全社に届くまで（いつ・誰が・何を）</Note>
                <OpsList
                  caption="新しい版が全社に届くまで"
                  name="flow"
                  columns={FLOW_COLUMNS}
                  rows={p.flow.map((s, i) => ({ ...s, no: i + 1 }))}
                  rowKey={(r) => String(r.no)}
                />
              </>
            ) : null}
            <OpsList
              stack="wide"
              caption="開示資料の版"
              name="versions"
              columns={versionColumns(p)}
              rows={p.versions}
              rowKey={(r) => r.version}
              filters={VERSION_FILTERS}
              filtersLabel="状態"
              find="版・何が変わったかで探す"
              text={(r) => `${r.version} ${r.changed} ${r.generatedAt}`}
            />
            <Note>版を出すと全社にお知らせが出ます。前の版に戻したときも、新しい版として全社にお知らせします。</Note>
          </Stack>
        )}
      </Section>
      <Section title="DPA の雛形">
        <Stack>
          {p.dpa ? (
            <KV
              items={[
                { k: p.dpa.version, v: p.dpa.checked },
                ...(p.dpa.file ? [{ k: "PDF", v: p.dpa.file }] : []),
                ...(p.dpa.placed ? [{ k: "置いた時", v: p.dpa.placed }] : []),
                ...(p.dpa.signed === undefined
                  ? []
                  : [{ k: "締結済み", v: `${p.dpa.signed} 社（会社の詳細の「証跡とサポートアクセス」に PDF）` }]),
              ]}
            />
          ) : (
            <Note>まだ雛形がありません。法務の確認が済んだ PDF を置いてください。</Note>
          )}
          {p.dpa?.live === false ? (
            <Note>この雛形は、まだ会社に出ていません。次に新しい版を出した時に会社に出ます。</Note>
          ) : null}
          <Note>締結は会社ごとに、問い合わせから受けます。</Note>
          <Row>
            {/* 置く小窓（dialogs.tsx の DpaDialog）は入れ物が開く。押したときの関数が無ければ準備中の形 */}
            <Button
              variant="outlined"
              icon={<Upload size={14} />}
              {...(!canEdit ? locked(false) : p.onPlaceDpa ? {} : soon(placeLabel))}
              onClick={canEdit ? p.onPlaceDpa : undefined}
            >
              {placeLabel}
            </Button>
            {p.dpa && p.onOpenDpa ? (
              <Button variant="ghost" icon={<FileText size={14} />} onClick={p.onOpenDpa}>
                PDF を開く
              </Button>
            ) : null}
          </Row>
        </Stack>
      </Section>
      <Section title="サブプロセッサ">
        <Stack>
          {p.subprocessors.length === 0 ? (
            <Note>まだサブプロセッサがありません。</Note>
          ) : (
            <OpsList
              stack="wide"
              caption="サブプロセッサの一覧"
              name="subprocessors"
              columns={SUB_COLUMNS}
              rows={p.subprocessors}
              rowKey={(r) => r.id}
              filters={placeFilters(p.subprocessors)}
              filtersLabel="所在"
              find="会社・目的・扱うデータで探す"
              text={(r) => `${r.name} ${r.purpose} ${r.data} ${r.place}`}
            />
          )}
          <Note>足す・変えるときは、有効になる {p.noticeDays} 日前に全社へお知らせします。</Note>
          <div>
            {/* 足す小窓（dialogs.tsx）は入れ物が開く。押したときの関数が無ければ準備中の形 */}
            <Button
              variant="outlined"
              icon={<Plus size={14} />}
              {...(!canEdit ? locked(false) : p.onAddSubprocessor ? {} : soon("サブプロセッサを足す"))}
              onClick={canEdit ? p.onAddSubprocessor : undefined}
            >
              サブプロセッサを足す
            </Button>
          </div>
        </Stack>
      </Section>
    </>
  );
}
