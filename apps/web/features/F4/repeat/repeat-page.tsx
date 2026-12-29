"use client";
// チケットのくり返しの頁 /tickets/:id/repeat（K-2022）。本体の詳細の器（NotionDetailPage）に、使うスキルとくり返しの行だけを置く。
//   器の見本の操作・属性・タブは出さない（操作は「チケットの詳細を開く」だけ・右は「これまで動いた回」だけ）。
//   読み中は Loading、無い・見えないチケットは E-PAGE-001、ほかの失敗は E-PAGE-003 の文
import { Callout, ErrorState, PageLoading, SubPage } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { ShellFrame } from "@/features/F4/create-ticket/shell-host";
import "@/features/F4/doc/doc.css";
import { TicketLink } from "@/features/F5/approve-complete/ticket-link";
import { NotionDetailPage } from "@/features/F4/doc/notion/notion-parts";
import { Note } from "@/features/V2/parts";
import { PAUSED_TEXT, PAUSED_TITLE, RepeatRows } from "@/features/V2/ticket-repeat/repeat-rows";
import { RepeatRuns } from "@/features/V2/ticket-repeat/repeat-runs";
import { useTicketRepeat } from "./use-ticket-repeat";

/** 右のパネルのタブは 1 つだけ（押しても移らない） */
const stay = (): void => undefined;

export function TicketRepeatPage({ id }: { id: string }) {
  const t = useTicketRepeat(id, "page");
  const r = t.data;
  const rule = t.rule;
  const crumbs = [{ label: "チケット", href: "/tickets" }, ...(r ? [{ label: r.number }] : []), { label: "くり返し" }];
  return (
    <ShellFrame screen="tickets" crumbs={crumbs}>
      <SubPage title="チケット">
        {t.state === "loading" ? (
          <PageLoading title="くり返し" />
        ) : !r || !rule ? (
          <ErrorState code={t.state === "missing" ? PAGE_ERROR.notFound : PAGE_ERROR.down} />
        ) : (
          <NotionDetailPage
            title={r.title}
            talk={<RepeatRuns r={r} />}
            slots={{
              top: r.number,
              acts: (
                <TicketLink className="k-link" href={`/tickets/${encodeURIComponent(id)}`}>
                  チケットの詳細を開く
                </TicketLink>
              ),
              panel: { label: "くり返しのパネル", tabs: [{ label: "これまで動いた回", current: true, onPick: stay }] },
              props: (
                <RepeatRows
                  r={r}
                  rule={rule}
                  skills={t.skills.rows}
                  skillsOff={t.skills.rows.length === 0}
                  skillsWait={false}
                  onSkillOpen={t.skills.open}
                  prefix="repeat-page"
                  busy={t.busy}
                  acts={{ onRule: t.change, onTidy: t.tidy, onSkill: t.skill, onPause: t.pause, onStop: t.stop }}
                />
              ),
              ...(r.on && r.paused && !r.origin
                ? {
                    band: (
                      <Callout tone="warn" title={PAUSED_TITLE}>
                        {PAUSED_TEXT}
                      </Callout>
                    ),
                  }
                : {}),
              doc: (
                <Note>本文・確認項目は、チケットの詳細に在ります。くり返す時は、その中身をそのまま実行します。</Note>
              ),
            }}
          />
        )}
      </SubPage>
    </ShellFrame>
  );
}
