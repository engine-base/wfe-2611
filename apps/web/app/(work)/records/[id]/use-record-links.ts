"use client";
// 台帳の 1 件（K-2019）の「子を足す」「つながりを足す」「外す」。今あるチケットを探して選ぶ小窓と、外す確かめの状態を持つ。
//   足す：linkLedgerRecordTicket に { ticket_id, kind } を 1 回 → 201 で閉じて答えの 1 件に替える／断りは小窓の中に文で開いたまま。
//   外す：unlinkLedgerRecordTicket を 1 回 → 200 で閉じて答えの 1 件に替える／断りは確かめの中に文で開いたまま。
//   探すのは use-ticket-search の道具だけ（打ち終わりごとに 1 回）
import { useRef, useState } from "react";
import { colorOf, notify } from "@/components/k";
import type { LinkAddDialogProps, LinkCandidate, LinkRow } from "@/features/F4/links/views";
import { useTicketSearch, type TicketSearchRow } from "@/features/F4/pick/use-ticket-search";
import { isDetail, type DetailA, type TicketA } from "@/features/V2/records/answer";
import { call, type CallErr } from "@/lib/api/call";
import { downText, refusalText } from "../read";

const SCREEN = "record-detail";
const CANDIDATE_FAILED = "候補を読み込めませんでした";
type Kind = TicketA["kind"];
const KINDS: NonNullable<LinkAddDialogProps["kinds"]> = [
  { value: "child", label: "子チケット", help: "この件のために進める仕事。この件の動きに並ぶ" },
  { value: "related", label: "関連", help: "つながりがあるだけ。順番は決めない" },
];

export interface UnlinkAsk {
  open: boolean;
  link: Pick<LinkRow, "kind" | "number" | "title">;
  busy: boolean;
  /** 確かめの中に出す断りの文 */
  error?: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}
export interface RecordLinksApi {
  acts: { onAddChild: () => void; onAddLink: () => void; onUnlink: (id: string) => void };
  /** 足す小窓に渡す物（notice は画面が error から作る） */
  add: Omit<LinkAddDialogProps, "notice">;
  addError?: string;
  /** 外す確かめ（開いていなければ undefined） */
  unlink: UnlinkAsk | undefined;
}

export function useRecordLinks(o: { detail: DetailA; put: (next: DetailA) => void }): RecordLinksApi {
  const { detail, put } = o;
  const search = useTicketSearch();
  const [kind, setKind] = useState<Kind | null>(null);
  const [chosen, setChosen] = useState<TicketSearchRow | null>(null);
  const [addError, setAddError] = useState<string | undefined>(undefined);
  const [off, setOff] = useState<TicketA | null>(null);
  const [offError, setOffError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  /** 同じチケットを同じ種類で付けているか（別の種類なら選べる） */
  const linkedNow = (id: string, k: Kind): boolean => detail.tickets.some((t) => t.ticket_id === id && t.kind === k);

  const openAdd = (k: Kind): void => {
    search.reset();
    setChosen(null);
    setAddError(undefined);
    setKind(k);
  };
  const closeAdd = (): void => {
    setKind(null);
    setChosen(null);
    setAddError(undefined);
    search.reset();
  };
  const closeOff = (): void => {
    setOff(null);
    setOffError(undefined);
  };

  /** 口を 1 回呼び、答えの 1 件に替える。断りは文で返す（通ったら null） */
  const send = async (
    ask: () => Promise<CallErr | { ok: true; data: unknown }>,
  ): Promise<string | null | undefined> => {
    if (locked.current) return undefined;
    locked.current = true;
    setBusy(true);
    try {
      const r = await ask();
      if (!r.ok) return refusalText(r);
      const next: unknown = r.data;
      if (!isDetail(next)) return downText();
      put(next);
      return null;
    } catch {
      return downText(); // 網が切れた
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const submitAdd = async (): Promise<void> => {
    if (!chosen || !kind) return;
    setAddError(undefined);
    const body = { ticket_id: chosen.id, kind };
    const refused = await send(() =>
      call("linkLedgerRecordTicket", { params: { id: detail.id }, body: body as never, screenId: SCREEN }),
    );
    if (refused === undefined) return;
    if (refused !== null) return setAddError(refused);
    closeAdd();
    notify("チケットを付けました");
  };
  const submitOff = async (): Promise<void> => {
    if (!off) return;
    setOffError(undefined);
    const refused = await send(() =>
      call("unlinkLedgerRecordTicket", { params: { id: detail.id, ticket_id: off.ticket_id }, screenId: SCREEN }),
    );
    if (refused === undefined) return;
    if (refused !== null) return setOffError(refused);
    closeOff();
    notify("つながりを外しました");
  };

  const failed = search.state === "failed";
  const candidates: LinkCandidate[] = search.rows.map((r) => ({
    number: r.number,
    title: r.title,
    stage: r.stage?.name ?? "",
    color: colorOf(r.stage),
    group: r.scope?.name ?? "",
    ...(kind && linkedNow(r.id, kind) ? { linked: true } : {}),
  }));

  return {
    acts: {
      onAddChild: () => openAdd("child"),
      onAddLink: () => openAdd("related"),
      onUnlink: (id) => {
        const t = detail.tickets.find((x) => x.ticket_id === id && x.kind === "related");
        if (!t) return;
        setOffError(undefined);
        setOff(t);
      },
    },
    add: {
      open: kind !== null,
      mode: "create",
      ticket: { number: detail.number, title: detail.title },
      targetLabel: `${detail.number} ${detail.title}`,
      confirmLabel: "足す",
      kind: "related",
      kinds: KINDS,
      kindValue: kind ?? "related",
      onKindValue: (v) => {
        const k: Kind = v === "child" ? "child" : "related";
        setKind(k);
        if (chosen && linkedNow(chosen.id, k)) setChosen(null);
      },
      query: search.text,
      candidates,
      selected: failed ? null : (chosen?.number ?? null),
      idle: search.state === "idle",
      busy,
      ...(failed ? { candidateError: CANDIDATE_FAILED } : {}),
      onQuery: (text) => search.setText(text),
      onSelect: (number) => {
        const r = search.rows.find((x) => x.number === number);
        if (r && kind && !linkedNow(r.id, kind)) setChosen(r);
      },
      onSubmit: () => void submitAdd(),
      onCancel: () => {
        if (!busy) closeAdd();
      },
    },
    ...(addError ? { addError } : {}),
    unlink: off
      ? {
          open: true,
          link: { kind: "related", number: off.number, title: off.title },
          busy,
          ...(offError ? { error: offError } : {}),
          onOpenChange: (open) => {
            if (!open && !busy) closeOff();
          },
          onConfirm: () => void submitOff(),
        }
      : undefined,
  };
}
