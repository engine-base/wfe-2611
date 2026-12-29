"use client";
// 下絵のチケットの詳細の頁（K-2062）。本番（ticket-detail.tsx）と同じ器：番号と操作の行はサブヘッダー（SubPage）、本文は 1 列。
//   やり取りは、外枠の右のパネルの 2 つ目のタブに置く（開いた時だけ描く）。中の部品と差し込み口は前からの NotionTicket のまま
import type { ReactNode } from "react";
import { SubPage } from "@/components/k";
import { AiDockTab } from "@/components/k/ai-dock-fill";
import { TalkBody } from "@/features/F4/doc/thread-views";
import { NotionTicket, PageTop, type DocMode, type NotionSlots } from "@/features/F4/doc/notion/notion-parts";
import type { OpenProp } from "@/features/F4/doc/notion/notion-props";

/** 器だけ：帯（既定は番号と操作の行）と 1 列の本文 */
export function MockDetailFrame({
  bar = <PageTop />,
  talk,
  children,
}: {
  bar?: ReactNode;
  /** タブ「やり取り」の中身（既定は見本） */
  talk?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SubPage bar={bar}>
      <AiDockTab label="やり取り">{() => talk ?? <TalkBody />}</AiDockTab>
      <div className="k-detail">{children}</div>
    </SubPage>
  );
}

export interface MockDetailPageProps {
  mode?: DocMode;
  open?: OpenProp;
  titleEditing?: boolean;
  title?: string;
  /** 本文の後に足す区画（ゲストに見せる・確認項目） */
  extra?: ReactNode;
  talk?: ReactNode;
  slots?: Omit<NotionSlots, "panel">;
}

export function MockDetailPage({ extra, talk, slots, ...ticket }: MockDetailPageProps) {
  return (
    <MockDetailFrame bar={<PageTop acts={slots?.acts} id={slots?.top} />} talk={talk}>
      <section className="k-root k-nsplit-main" aria-label="チケットの本文">
        <NotionTicket
          {...ticket}
          activity={false}
          // 番号と操作の行は帯が持つ
          creating
          extra={
            <>
              {extra}
              {slots?.after}
            </>
          }
          {...(slots ? { slots } : {})}
        />
      </section>
    </MockDetailFrame>
  );
}
