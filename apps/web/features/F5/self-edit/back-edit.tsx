"use client";
// 作業中に戻した後の箱の「自分で直す」（K-2069・D-220.5）。承認待ちを止めた・差し戻して自分で直すを選んだ後の箱から、最後の成果物を直す面を開く。
//   保存は口 editTicketArtifact：新しい版になり、そのチケットの AI の実行は人が引き取った形になる。承認待ちの間の自分で直す（self-edit.tsx）と同じ面・同じ字の決まり。
//   押せるのは今の担当者だけ。成果物がまだ無い・担当者でない時は、押せない形で訳を出す（title）。文は全部文字として出す（HTML を作らない）
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { Band, Button } from "@/components/k";
import { PAGE_ERROR } from "@/components/k/error-of";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import type { SlotTicket } from "@/features/F4/create-ticket/detail-slots";
import { ONCE } from "@/features/F4/create-ticket/ticket-shell";
import { catalogMessage, messageOf } from "@/features/F5/approve-complete/message";
import { clearNotice, pushNotice, pushTrail, type TrailBand } from "@/features/F5/more/trail";
import { timelineKey } from "@/features/F6/thread/use-timeline";
import { assigneeOf } from "@/features/F7/stopped/stopped-hand-slot";
import { call, type CallErr, type CallResult } from "@/lib/api/call";
import { me } from "@/lib/auth/ext";
import { EditBox, isBlank, newerOf, type AfterSave, type ArtifactText } from "./edit-box";

const MSG = {
  act: "自分で直す",
  none: "直す成果物がまだありません",
  loading: "読み込んでいます",
  note: "直した物は新しい版になり、AI の仕事はあなたが引き取った形になります",
  saving: "保存しています",
  trail: (who: string, v: number) => `${who}が成果物を直しました（版 ${v}）`,
  stale: (v: number) => `先に別の画面で成果物が直されていました（版 ${v}）。開き直して、続きから直してください`,
} as const;
const NOT_ASSIGNEE = "E-STP-001";

interface Draft extends ArtifactText {
  stale: boolean;
}

/** 詳細の答えの最後の成果物（無い・字が無いなら null） */
export function artifactOf(detail: SlotTicket["detail"]): ArtifactText | null {
  const results = detail["results"] as { artifacts?: { text?: unknown; version?: unknown } | null } | null | undefined;
  const a = results?.artifacts;
  return a && typeof a.text === "string" && a.text !== "" && typeof a.version === "number"
    ? { version: a.version, text: a.text }
    : null;
}

export interface BackEditBandProps {
  ticket: SlotTicket;
  band: TrailBand;
  /** 実行と詳細の読み直し */
  onChanged: () => Promise<void>;
}

export function BackEditBand({ ticket, band, onChanged }: BackEditBandProps): ReactNode {
  const qc = useQueryClient();
  const who = useQuery({ queryKey: ["me"], queryFn: me, ...ONCE });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  /** この画面で保存した版。読み直しが届く前に開き直しても、前の版の字を出さない（K-2072） */
  const [saved, setSaved] = useState<ArtifactText | null>(null);
  /** 先に直されていた版を読み直している間は、前の版の字で開かせない */
  const [rereading, setRereading] = useState(false);
  const sending = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const artifact = newerOf(artifactOf(ticket.detail), saved);
  const assignee = assigneeOf(ticket.detail);
  const mine = !!assignee.id && who.isSuccess && who.data.member_id === assignee.id;
  const why = who.isPending ? MSG.loading : !mine ? catalogMessage(NOT_ASSIGNEE) : artifact ? null : MSG.none;

  const failed = (r: CallErr, from: Draft): AfterSave => {
    if (r.code === "E-APR-020") {
      const v = Number(r.body["current_version"]);
      setDraft({ ...from, stale: true });
      pushNotice(ticket.id, MSG.stale(Number.isInteger(v) && v > 0 ? v : from.version));
      return () => {
        setRereading(true);
        return onChanged().finally(() => setRereading(false));
      };
    }
    pushNotice(ticket.id, messageOf(r));
    if (r.code !== "E-STP-002") return null; // 面は開いたまま書いた字が残る
    setDraft(null);
    return onChanged;
  };

  const send = async (from: Draft): Promise<AfterSave> => {
    let r: CallResult<"editTicketArtifact">;
    try {
      r = await call("editTicketArtifact", {
        params: { id: ticket.id },
        body: { text: from.text, version: from.version },
        screenId: "tickets",
      });
    } catch {
      // 通信が切れた（call は fetch の失敗を投げる）：面は開いたまま書いた字が残る
      pushNotice(ticket.id, catalogMessage(PAGE_ERROR.loadFailed));
      return null;
    }
    if (!r.ok) return failed(r, from);
    const version = Number((r.data as { version?: number }).version ?? from.version + 1);
    setSaved({ version, text: from.text });
    setDraft(null);
    clearNotice(ticket.id);
    pushTrail(ticket.id, MSG.trail(who.data?.display_name || "自分", version));
    return () => Promise.all([onChanged(), qc.invalidateQueries({ queryKey: timelineKey(ticket.id) })]);
  };

  const save = async () => {
    if (!draft || sending.current || draft.stale || isBlank(draft.text)) return;
    sending.current = true;
    setSaving(true);
    let after: AfterSave = null;
    try {
      after = await send(draft);
    } finally {
      sending.current = false;
      setSaving(false);
    }
    await after?.();
  };

  return (
    <>
      <Band
        tone="plain"
        title={band.title}
        {...(band.sub ? { sub: band.sub } : {})}
        acts={
          why === null ? (
            <Button
              variant="outlined"
              ref={button}
              disabled={rereading}
              onClick={() => {
                if (artifact && !draft) setDraft({ ...artifact, stale: false });
              }}
            >
              {MSG.act}
            </Button>
          ) : (
            <InertButton title={why}>{MSG.act}</InertButton>
          )
        }
      />
      {draft ? (
        <EditBox
          baseVersion={draft.version}
          text={draft.text}
          saving={saving}
          stale={draft.stale}
          note={saving ? MSG.saving : draft.stale ? "" : MSG.note}
          onText={(text) => setDraft({ ...draft, text })}
          onSave={() => void save()}
          onQuit={() => {
            setDraft(null);
            button.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}
