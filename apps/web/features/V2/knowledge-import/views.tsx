"use client";
// ナレッジ（取り込む）の見た目だけの部品（K-2005・下絵）。入力は props だけ（口を呼ばない・ファイルは開かない）。仮の値は sample.ts。
//   決める人 2026-12-27：管理の「取り込み」の画面はなくし、ナレッジの画面に「取り込む」を置く
//   （ファイルを入れると自分のAI が読んでナレッジのページの案を出し、人が確かめて入れる。行き先はどれもナレッジのページ）。
//   木・ページの箱・ページを読む形は本体のナレッジの部品そのもの（features/F9/knowledge の KnowledgeLayout・PageView）。
//   案は「自分」の棚の下書きのページとして木に並ぶ（本体の下書きの印）。確かめて「ナレッジに入れる」で下書きの印が取れる（新しい別の流れは作らない）。
//   「読んだ結果（確認待ち）」「取り込み済み」の表は、前の取り込みの画面の表をチケットの一覧と同じ表（features/V2/list-table.tsx）で移した物
import { onClosed } from "@/features/V2/soon";
import { FileUp, Upload, X } from "lucide-react";
import type { ReactNode } from "react";
import type { Doc } from "@kaname/contracts";
import { Band, Button, Callout, Dialog, Empty, Section, TextLink } from "@/components/k";
import type { BadgeTone } from "@/components/k";
import { PageView } from "@/features/F9/knowledge/page-views";
import type { PagePlace } from "@/features/F9/knowledge/types";
import { DropZone } from "@/features/V2/drop-zone";
import { ListTable, type ListColumn, type ListGroup } from "@/features/V2/list-table";
import { Inline, Item, List, Note, Stack, ToneBadge } from "@/features/V2/parts";
import "@/features/F9/knowledge/knowledge.css";
import "@/features/V2/list-roomy.css";
import "./knowledge-import.css";

/** reading＝自分のAI が読んでいる／waiting＝読んだ（ページの案が下書きで在る・確認待ち）／failed＝読めなかった／
 *  mismatch＝形式が合わない（顧客リストは台帳へ）／queued＝AI が止まっていて、読むのを待っている */
export type KiStatus = "reading" | "waiting" | "failed" | "mismatch" | "queued";

/** 読んだ結果の 1 行（入れたもの・ページの案の題・置き場・中身の抜き） */
export interface KiRow {
  id: string;
  file: string;
  status: KiStatus;
  /** ページの案の題（読めた行だけ） */
  title?: string;
  /** 置き場（読めた行だけ。案は「自分」の棚の下書き） */
  place?: string;
  /** 中身の抜き（読めた行）・読めなかった訳・待っている訳 */
  excerpt: string;
}

/** ページの案・取り込んだページの中身 */
export interface KiPage {
  id: string;
  /** 元のファイル */
  file: string;
  title: string;
  desc: string;
  /** 足元の 1 行 */
  foot: string;
  doc: Doc;
}

/** 取り込み済みの 1 行 */
export interface KiDone {
  id: string;
  when: string;
  what: string;
  /** 入ったページの題 */
  title: string;
  place: string;
}

const STATUS: Record<KiStatus, { label: string; tone: BadgeTone }> = {
  reading: { label: "読んでいます", tone: "progress" },
  waiting: { label: "確認待ち", tone: "warning" },
  failed: { label: "読めませんでした", tone: "danger" },
  mismatch: { label: "形式が合いません", tone: "danger" },
  queued: { label: "読むのを待っています", tone: "neutral" },
};
/** ページの案の置き場（自分の棚） */
export const KI_PLACE: PagePlace = { shelf: "me", shelfName: "自分", folders: [] };
const TITLE_ID = "v2-ki-title";

// ---------------------------------------------------------------- 本文の頭の入口
/** 本文の頭の行：ページを開いている時は「取り込んだもの」へ戻る入口・いつも右に「取り込む」 */
export function ImportBar({
  waiting,
  onList,
  onImport,
}: {
  /** 確認待ちの数 */
  waiting: number;
  /** 渡すと、左に「取り込んだもの」へ戻る入口を出す（ページを開いている時） */
  onList?: (() => void) | undefined;
  onImport: () => void;
}) {
  return (
    <div className="k-v2ki-bar">
      {onList ? (
        <Button variant="ghost" size="sm" onClick={onList}>
          {`取り込んだもの（確認待ち ${waiting}）`}
        </Button>
      ) : (
        <span />
      )}
      <Button icon={<Upload size={16} />} onClick={onImport}>
        取り込む
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- 取り込んだものの一覧
export interface ImportListProps {
  /** 自分のAIの名前（「高本のAI」） */
  ai: string;
  rows: readonly KiRow[];
  done: readonly KiDone[];
  /** AI が止まっている時の知らせ */
  stopped?: string | undefined;
  /** 台帳の「リストを取り込む」の行き先（形式が合わない行から） */
  recordsHref: string;
  onImport: () => void;
  /** 「確かめる」・取り込み済みのページの題を押した（ページを開く） */
  onOpen: (id: string) => void;
  /** 読めなかった・形式が合わない行を消す */
  onDrop: (id: string) => void;
}

function rowAct(r: KiRow, p: ImportListProps): ReactNode {
  if (r.status === "waiting")
    return (
      <Button variant="outlined" size="sm" onClick={() => p.onOpen(r.id)}>
        確かめる
      </Button>
    );
  if (r.status === "failed" || r.status === "mismatch")
    return (
      <Inline>
        {r.status === "failed" ? (
          <Button variant="outlined" size="sm" onClick={p.onImport}>
            入れ直す
          </Button>
        ) : (
          <TextLink href={p.recordsHref}>台帳で取り込む</TextLink>
        )}
        <Button variant="ghost" size="sm" onClick={() => p.onDrop(r.id)}>
          消す
        </Button>
      </Inline>
    );
  return null;
}

const rowCols = (p: ImportListProps): ListColumn<KiRow>[] => [
  { key: "file", header: "入れたもの", cell: (r) => r.file },
  { key: "title", header: "ページの案（題）", wrap: true, cell: (r) => r.title ?? "—" },
  { key: "place", header: "置き場", cell: (r) => r.place ?? "—" },
  { key: "excerpt", header: "中身の抜き", wrap: true, cell: (r) => r.excerpt },
  { key: "status", header: "状態", cell: (r) => <ToneBadge of={STATUS[r.status]} /> },
  { key: "act", header: "操作", cell: (r) => rowAct(r, p) },
];
const ROW_GROUPS: readonly ListGroup<KiRow>[] = [
  {
    key: "status",
    label: "状態",
    options: (Object.keys(STATUS) as KiStatus[]).map((s) => ({ value: s, label: STATUS[s].label })),
    of: (r) => r.status,
  },
];
const doneCols = (p: ImportListProps): ListColumn<KiDone>[] => [
  { key: "when", header: "いつ", dim: true, cell: (r) => r.when },
  { key: "what", header: "何を", cell: (r) => r.what },
  {
    key: "title",
    header: "入ったページ",
    wrap: true,
    cell: (r) => (
      <Button variant="ghost" size="sm" onClick={() => p.onOpen(r.id)}>
        {r.title}
      </Button>
    ),
  },
  { key: "place", header: "置き場", cell: (r) => r.place },
];

/** ページを開いていない時の本文：何をする所か → 読んだ結果（確認待ち）→ 取り込み済み */
export function ImportList(p: ImportListProps) {
  return (
    <article className="k-f9-card" aria-labelledby={TITLE_ID}>
      <h1 id={TITLE_ID} className="k-f9-title">
        取り込んだもの
      </h1>
      <p className="k-f9-desc">
        {`ファイルを入れると、${p.ai}が読んでナレッジのページの案を出します。案は「自分」の棚に下書きで並び、確かめて「ナレッジに入れる」を押すまで、ほかの人にも AI にも渡りません。`}
      </p>
      {p.stopped ? (
        <Callout tone="warn" title="AI は止まっています">
          {p.stopped}
        </Callout>
      ) : null}
      {p.rows.length === 0 ? (
        <Empty
          title="まだ読んだものがありません"
          icon={<FileUp size={24} />}
          action={
            <Button icon={<Upload size={16} />} onClick={p.onImport}>
              取り込む
            </Button>
          }
        >
          PDF・Word・Excel・画像・メール・音声を入れると、{p.ai}が読んだページの案がここに並びます。
        </Empty>
      ) : (
        <Section title="読んだ結果（確認待ち）">
          <ListTable
            className="k-v2lt-roomy"
            label="読んだ結果（確認待ち）"
            search={{
              label: "入れたもの・題で探す",
              text: (r) => `${r.file} ${r.title ?? ""} ${r.excerpt}`,
            }}
            columns={rowCols(p)}
            rows={p.rows}
            rowKey={(r) => r.id}
            groups={ROW_GROUPS}
          />
        </Section>
      )}
      {p.done.length > 0 ? (
        <Section title="取り込み済み">
          <ListTable
            className="k-v2lt-roomy"
            label="取り込み済み"
            search={{ label: "何を・入ったページで探す", text: (r) => `${r.when} ${r.what} ${r.title} ${r.place}` }}
            columns={doneCols(p)}
            rows={p.done}
            rowKey={(r) => r.id}
          />
        </Section>
      ) : null}
    </article>
  );
}

// ---------------------------------------------------------------- ページ（案を確かめる・入れた後）
/** ページの案（下書き）と、入れた後のページ。本体の「ページを読む」形（PageView）に、案の帯を足すだけ */
export function ImportPage({
  ai,
  page,
  draft,
  onPut,
  onDiscard,
}: {
  ai: string;
  page: KiPage;
  /** まだ下書き（確かめる前）か */
  draft: boolean;
  onPut: () => void;
  onDiscard: () => void;
}) {
  return (
    <PageView
      place={KI_PLACE}
      title={page.title}
      desc={page.desc}
      acts={draft ? [] : ["must-off", "raise", "edit"]}
      // 本体と同じ帯の操作（必ず守る・上の棚に上げる・直す・…）は、この下絵では動きを持たない（押せない形で出す）
      handlers={{ acts: {}, more: {} }}
      bands={
        draft ? (
          <Band
            tone="wait"
            title={`${ai}が「${page.file}」を読んで作った案です（下書き）`}
            sub="いまは あなたにだけ見えます。中身を確かめて「ナレッジに入れる」を押すと、あなたの AI が読むページになります"
            acts={
              <>
                <Button variant="outlined" size="sm" onClick={onDiscard}>
                  捨てる
                </Button>
                <Button size="sm" onClick={onPut}>
                  ナレッジに入れる
                </Button>
              </>
            }
          />
        ) : undefined
      }
      foot={page.foot}
      doc={page.doc}
    />
  );
}

// ---------------------------------------------------------------- 取り込む小窓
export interface ImportDialogProps {
  ai: string;
  /** 選んだファイルの名前 */
  picked: readonly { id: string; file: string }[];
  /** まだ選べるファイルが在る（見本のファイルを選び切ったら「ファイルを選ぶ」は押せない） */
  canPick: boolean;
  /** AI が止まっている（入れられるが、読むのは動き出してから） */
  stopped?: boolean | undefined;
  onPick: () => void;
  onUnpick: (id: string) => void;
  onClose: () => void;
  onRead: () => void;
}

/** 取り込む：ファイルを入れる小窓（形式は問わない）。「読ませる」で閉じ、読んだ結果に行が足される */
export function ImportDialog(p: ImportDialogProps) {
  return (
    <Dialog
      open
      onOpenChange={onClosed(p.onClose)}
      size="connect"
      title="取り込む"
      subtitle={`ファイルを入れると、${p.ai}が読んでナレッジのページの案を出します`}
      actions={
        <>
          <Button variant="outlined" onClick={p.onClose}>
            やめる
          </Button>
          <Button disabled={p.picked.length === 0} onClick={p.onRead}>
            {p.stopped ? "入れておく" : `${p.ai}に読ませる`}
          </Button>
        </>
      }
    >
      <Stack>
        <DropZone
          title="ここにファイルを落とす、または選ぶ"
          note="PDF・Word・Excel・画像・メール・音声など、形式は問いません"
        >
          <Button variant="outlined" disabled={!p.canPick} onClick={p.onPick}>
            ファイルを選ぶ
          </Button>
        </DropZone>
        {p.picked.length > 0 ? (
          <div className="k-v2ki-picked">
            <List label="選んだファイル">
              {p.picked.map((f) => (
                <Item
                  key={f.id}
                  title={f.file}
                  side={
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`「${f.file}」を外す`}
                      icon={<X size={16} />}
                      onClick={() => p.onUnpick(f.id)}
                    />
                  }
                />
              ))}
            </List>
          </div>
        ) : null}
        <Note>
          {p.stopped
            ? "AI は止まっています。入れておくと、動き出してから読みます。"
            : "読んだ案は「自分」の棚に下書きで並びます。確かめて入れるまで、ナレッジには入りません。"}
        </Note>
      </Stack>
    </Dialog>
  );
}
