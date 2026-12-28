"use client";
// 運営：配るもの の、1 件の中身の入れ物（K-2011・決める人 2026-12-27「これもなんでチケットの詳細みたいな形の作りになってないの？」）。
//   スキル・フック・テンプレの 3 つが、この 1 つを使い回す（写しを作らない）。見た目だけ（値と口は props）。
//   器は本体のチケットの詳細と同じ部品：窓は features/F4/ticket-peek の TicketPeek、中身は features/F4/doc/notion の NotionTicket・NotionDetailPage。
//   開き方も本体と同じ 3 段：一覧の行を押す → 右の窓（side）→「中央で開く」→ 中央の窓（center）→「頁に移動する」→ 頁（page）。
//     右の窓・中央の窓：1 列（上の行 → 題名 → 項目の行 → 本文 → 版の履歴など → 下に押す物）。本体の窓がやり取りを本文の下に回すのと同じ置き場。
//     頁：2 列（左に 題名・項目の行・本文、右のパネルにタブ＝版の履歴・配った先など）。押す物は上の行の右。1023 以下はパネルが本文の下に回る（本体と同じ）。
//   題名・項目の行・本文は、その場で押して直せる（運営だけの画面）。直した物は下書きの版になり、上の行の札で分かる
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge, Button } from "@/components/k";
import { NotionDetailPage, NotionTicket } from "@/features/F4/doc/notion/notion-parts";
import type { CommitResult, NotionSlots } from "@/features/F4/doc/notion/notion-parts";
import { TicketPeek } from "@/features/F4/ticket-peek/ticket-peek";
import type { TagData } from "@/features/V2/detail";

/** 開き方：side＝右の窓／center＝中央の窓／page＝頁（本体のチケットの詳細の 3 段と同じ） */
export type DetailPlace = "side" | "center" | "page";

/** 右側に並べる 1 区画（版の履歴・配った先 など）。頁では右のパネルのタブ、窓では本文の下の区画 */
export interface ItemSide {
  key: string;
  label: string;
  body: ReactNode;
}

/** 1 件の中身（スキル・フック・テンプレが、それぞれこの形に直して渡す） */
export interface ItemView {
  /** 種類の名前（「スキル」「フック」「テンプレ」） */
  kind: string;
  title: string;
  /** 上の行の札（状態・下書きの版 など） */
  tags: readonly TagData[];
  /** 上の行の薄い字（「v6 ・ 12/20」） */
  when: string;
  /** 項目の行（本体の PropRow の並び） */
  rows: ReactNode;
  /** 項目の行の下・本文の上の帯（止まった訳 など）。無ければ出さない */
  band?: ReactNode;
  /** 本文 */
  doc: ReactNode;
  side: readonly ItemSide[];
  /** 押す物（止める・新しい版を配る など） */
  acts: ReactNode;
  /** 題名を直した時。受けられない名前なら、欄の下に出す文を返す（受けたら null） */
  onTitle?: ((text: string) => string | null) | undefined;
}

export interface ItemDetailProps {
  view: ItemView;
  place: DetailPlace;
  onPlace?: ((place: DetailPlace) => void) | undefined;
  onClose?: (() => void) | undefined;
  /** 「頁に移動する」の行き先（その 1 件を頁で開く道） */
  pageHref: string;
}

/** 題名を確かめて渡す（空の名前は受けない・欄は開いたまま下に文） */
const titleCommit =
  (onTitle: (text: string) => string | null) =>
  (text: string): Promise<CommitResult> => {
    const name = text.trim();
    const error = name === "" ? "名前を入れてください" : onTitle(name);
    return Promise.resolve(error ? { kind: "field", text: error } : { kind: "ok", text: name });
  };

/** 上の行の左：種類・札・版（本体の番号・作成の所と同じ置き場） */
function Top({ view }: { view: ItemView }) {
  return (
    <>
      <span className="k-ntop-number">{view.kind}</span>
      {view.tags.map((t) => (
        <Badge key={t.label} tone={t.tone}>
          {t.label}
        </Badge>
      ))}
      <span className="k-ntop-dim">{view.when}</span>
    </>
  );
}

const slotsOf = (view: ItemView): NotionSlots => ({
  top: <Top view={view} />,
  props: view.rows,
  doc: view.doc,
  ...(view.band ? { band: view.band } : {}),
  ...(view.onTitle ? { onTitle: titleCommit(view.onTitle) } : {}),
});

/** 頁：左に 題名・項目の行・本文、右のパネルにタブ（版の履歴・配った先 など） */
function ItemPage({ view, onClose }: { view: ItemView; onClose: (() => void) | undefined }) {
  const [tab, setTab] = useState(view.side[0]?.key ?? "");
  const shown = view.side.find((s) => s.key === tab) ?? view.side[0];
  return (
    <NotionDetailPage
      title={view.title}
      talk={
        shown ? (
          <div className="k-detail-panel-body">
            <section className="k-detail-panel-sec" aria-label={shown.label}>
              {shown.body}
            </section>
          </div>
        ) : null
      }
      slots={{
        ...slotsOf(view),
        acts: (
          <>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <ArrowLeft size={13} aria-hidden="true" />
              一覧へ戻る
            </Button>
            {view.acts}
          </>
        ),
        panel: {
          label: `${view.kind}のパネル`,
          tabs: view.side.map((s) => ({ label: s.label, current: s.key === shown?.key, onPick: () => setTab(s.key) })),
        },
      }}
    />
  );
}

/** 1 件の中身：開き方ごとに、本体のチケットの詳細と同じ器に載せる */
export function ItemDetail({ view, place, pageHref, onPlace, onClose }: ItemDetailProps) {
  if (place === "page") return <ItemPage view={view} onClose={onClose} />;
  return (
    <TicketPeek
      place={place}
      open
      onOpenChange={(o) => {
        if (!o) onClose?.();
      }}
      label={`${view.kind} ${view.title}`}
      onExpand={() => onPlace?.("center")}
      pageHref={pageHref}
      pageLabel={`この${view.kind}の頁に移動する`}
      onPage={() => onPlace?.("page")}
    >
      <NotionTicket
        compact
        activity={false}
        title={view.title}
        slots={slotsOf(view)}
        extra={view.side.map((s) => (
          <section key={s.key} className="k-nactivity" aria-label={s.label}>
            <h2 className="k-nactivity-title">{s.label}</h2>
            {s.body}
          </section>
        ))}
        foot={view.acts}
      />
    </TicketPeek>
  );
}
