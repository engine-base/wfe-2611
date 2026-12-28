"use client";
// 本体のチケットの詳細に差し込む、くり返しの 3 つ（K-2022）：属性の並びの終わりの行・右のパネルの頭の区画・止めている時の帯。
//   中身は詳細の答え（getTicket の repeat）。在る時だけ出す。読み中・読めない時は 3 つとも null（詳細は今までどおり・知らせも出さない）。
//   作る小窓が渡した「作った直後の知らせ」は、詳細の答えが来た後（知らせの置き場が用意できた後）に 1 回だけ出す
import { useEffect, type ReactNode } from "react";
import { Callout, notify } from "@/components/k";
import { PAUSED_TEXT, PAUSED_TITLE, RepeatRows } from "@/features/V2/ticket-repeat/repeat-rows";
import { RepeatRuns } from "@/features/V2/ticket-repeat/repeat-runs";
import { takeAfterCreateNotice } from "./after-create-notice";
import { useTicketRepeat } from "./use-ticket-repeat";

export interface RepeatSlots {
  /** 属性の並びの終わりに置く行（使うスキル・くり返し） */
  props: ReactNode;
  /** 右のパネルの頭（これまで動いた回・この回の結果） */
  panel: ReactNode;
  /** 止めている時の帯 */
  band: ReactNode;
}
const NONE: RepeatSlots = { props: null, panel: null, band: null };

export function useRepeatSlots(ticketId: string): RepeatSlots {
  const t = useTicketRepeat(ticketId, "detail");
  const settled = t.state !== "loading";
  useEffect(() => {
    if (!settled) return;
    const n = takeAfterCreateNotice(ticketId);
    if (n) notify(n.title, { description: n.description, ...(n.failed ? { type: "error" as const } : {}) });
  }, [settled, ticketId]);
  const r = t.data;
  const rule = t.rule;
  if (!r || !rule) return NONE;
  const hasPanel = r.origin !== null || r.on || r.runs.length > 0;
  return {
    props: (
      <RepeatRows
        r={r}
        rule={rule}
        skills={t.skills.rows}
        skillsOff={t.skills.failed}
        skillsWait={t.skills.wait}
        onSkillOpen={t.skills.open}
        prefix="repeat-detail"
        busy={t.busy}
        hideRepeat={!r.can_edit && !r.origin}
        acts={{ onRule: t.change, onTidy: t.tidy, onSkill: t.skill, onPause: t.pause, onStop: t.stop }}
      />
    ),
    panel: hasPanel ? <RepeatRuns r={r} /> : null,
    band:
      r.on && r.paused && !r.origin ? (
        <Callout tone="warn" title={PAUSED_TITLE}>
          {PAUSED_TEXT}
        </Callout>
      ) : null,
  };
}
