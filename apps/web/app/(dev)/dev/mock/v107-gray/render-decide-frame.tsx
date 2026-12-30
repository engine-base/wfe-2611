"use client";
// 残りの 4 つの下絵（K-2070）が使う外枠：承認待ちの頁とチケットの詳細の頁。左のメニューとサブヘッダーは本番と同じ部品（Shell・ApprovalsHead・SubPage）
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { Button, Toaster, type Crumb } from "@/components/k";
import { MockDetailFrame } from "@/app/(dev)/dev/mock/_shell/mock-detail";
import { MockShell } from "@/app/(dev)/dev/mock/_shell/mock-shell";
import { KindPill, StagePill } from "@/features/F4/create-ticket/detail-head";
import { PageTop } from "@/features/F4/doc/notion/notion-parts";
import { SAMPLE_STAGES, sampleKind } from "@/features/F4/ticket-list/sample-masters";
import { ApprovalsHead } from "@/features/F5/approve-complete/queue";
import "@/features/F5/delegate/delegate.css";
import "@/features/F5/more/more.css";
import type { Theme } from "@/lib/theme";
import { NotionBody, NotionColumn } from "../f5/states/notion-frame";
import { BodyText } from "../f5/states/room-pages";

/** 見本の答えを待つ長さ（口は呼ばない） */
const ANSWER_MS = 600;

/** 少し待ってから続ける（口の答えの代わり）。画面が替わったら止める */
export function useAfter() {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => stop, [stop]);
  const after = useCallback(
    (next: () => void, ms = ANSWER_MS) => {
      stop();
      timer.current = setTimeout(next, ms);
    },
    [stop],
  );
  return { after, stop };
}

interface FrameProps {
  theme: Theme;
  screen: "approvals" | "tickets";
  crumbs: Crumb[];
  viewer: string;
  approvals: number;
  children: ReactNode;
}
function Frame({ theme, screen, crumbs, viewer, approvals, children }: FrameProps) {
  return (
    <Toaster>
      <MockShell
        role="R1"
        screen={screen}
        crumbs={crumbs}
        workspace={{ name: "ENGINE BASE", initial: "E" }}
        member={{ name: viewer, initial: viewer.slice(0, 1) }}
        badges={{ approvals }}
        bridgeConnected
        theme={theme}
      >
        {children}
      </MockShell>
    </Toaster>
  );
}

interface QueueFrameProps {
  theme: Theme;
  /** 数・null＝読み込み中・undefined＝読めなかった（ApprovalsHead と同じ） */
  total: number | null | undefined;
  onNext: () => void;
  children: ReactNode;
}
/** 承認待ちの頁 */
export function QueueFrame({ theme, total, onNext, children }: QueueFrameProps) {
  return (
    <Frame theme={theme} screen="approvals" crumbs={[{ label: "承認待ち" }]} viewer="高本" approvals={total ?? 0}>
      <section className="k-root k-page" aria-labelledby="approvals-title">
        <ApprovalsHead total={total}>
          {total ? <Button className="k-ap-next" onClick={onNext}>{`続けて裁く（${total} 件）`}</Button> : null}
        </ApprovalsHead>
        <div className="k-ap-body">{children}</div>
      </section>
    </Frame>
  );
}

export interface SampleTicket {
  number: string;
  title: string;
  assignee: string;
  start: string;
  due: string;
  body: string;
}
interface TicketFrameProps {
  theme: Theme;
  /** 見ている人の名前 */
  viewer?: string;
  approvals?: number;
  ticket: SampleTicket;
  stage: string;
  band?: ReactNode;
  below?: ReactNode;
  children?: ReactNode;
}
/** チケットの詳細の頁：題名と属性の下に帯・成果物・本文（本番の詳細と同じ順） */
export function TicketFrame({
  theme,
  viewer = "高本",
  approvals = 0,
  ticket,
  stage,
  band,
  below,
  children,
}: TicketFrameProps) {
  return (
    <Frame
      theme={theme}
      screen="tickets"
      crumbs={[{ label: "チケット", href: "/tickets" }, { label: ticket.number }]}
      viewer={viewer}
      approvals={approvals}
    >
      <MockDetailFrame bar={<PageTop id={<span className="k-ntop-number">{ticket.number}</span>} />}>
        <NotionColumn
          title={ticket.title}
          stage={<StagePill stage={SAMPLE_STAGES.find((s) => s.name === stage) ?? null} />}
          kind={<KindPill kind={{ name: "タスク", ...sampleKind("タスク") }} />}
          assignee={ticket.assignee}
          start={ticket.start}
          due={ticket.due}
        >
          <div className="k-detail-bands">
            {band ? (
              <section aria-label="承認と実行" className="k62-band k-section">
                <div className="k-more-stack">{band}</div>
              </section>
            ) : null}
            {below ? <div className="k-more-stack">{below}</div> : null}
          </div>
          <NotionBody>
            <BodyText text={ticket.body} />
          </NotionBody>
        </NotionColumn>
      </MockDetailFrame>
      {children}
    </Frame>
  );
}
