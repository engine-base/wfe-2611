"use client";
// 仮説と施策 /hypotheses（K-2054）の口を呼ぶ。読むのは listHypotheses 1 本（目標の行・仮説・施策・チケット・担当にできる人・自分のAI の案の様子が 1 度に来る）。
//   書く口はどれも仮説 1 件を返すので、その 1 件だけを差し替える（一覧は読み直さない）。先にほかの人が変えていた時だけ読み直す。
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { notify } from "@/components/k";
import { roomName } from "@/features/F5/room/room-words";
import { useCloneMe } from "@/features/F5/room/use-clone";
import { isHypBoard, isHypItem, type HypBoard, type HypItem, type IdeaNote } from "@/features/V2/hypotheses/answer";
import type { Body, FormError } from "@/features/V2/hypotheses/form-kit";
import { withItem } from "@/features/V2/hypotheses/hyp-shape";
import type { FormOf, StatusAction } from "@/features/V2/hypotheses/ops";
import type { AiSuggest } from "@/features/V2/hypotheses/views";
import type { Read } from "@/features/F4/create-ticket/ledger-defs";
import { call } from "@/lib/api/call";
import { ONCE } from "@/lib/api/once";
import { BUSY, STALE, readOne, refusedText, useAiStopped, usePoll, useWrite, type Written } from "./goal-api";

export const SCREEN = "hypotheses";
const KEY = ["k2054", "hypotheses"] as const;
const ASK = "候補を出してもらう";
const ALL = "all";

const DONE: Readonly<Record<FormOf["kind"], string>> = {
  hyp: "仮説を足しました",
  measure: "施策を足しました",
  result: "効いたかを残しました",
  ticket: "チケットを足しました",
};
const STATUS_DONE: Readonly<Record<StatusAction, string>> = {
  adopt: "仮説を採りました",
  drop: "やめました。あとから戻せます",
  reopen: "戻しました",
};
const doneText = (f: FormOf): string =>
  (f.kind === "hyp" && f.item) || (f.kind === "measure" && f.measure) ? "保存しました" : DONE[f.kind];
/** 作ったチケットの数を添える */
const madeText = (w: Extract<Written, { ok: true }>): string => {
  const made = w.meta["made"];
  return Array.isArray(made) && made.length > 0 ? `。チケットを ${made.length} 件作りました` : "";
};

/** 開いている小窓の中身を送る口 */
function send(form: FormOf, body: Body) {
  const b = body as never;
  if (form.kind === "hyp")
    return form.item
      ? call("updateHypothesis", { params: { id: form.item.id }, body: b, screenId: SCREEN })
      : call("createHypothesis", { body: b, screenId: SCREEN });
  if (form.kind === "measure")
    return form.measure
      ? call("updateHypothesisMeasure", { params: { id: form.measure.id }, body: b, screenId: SCREEN })
      : call("createHypothesisMeasure", { params: { id: form.item.id }, body: b, screenId: SCREEN });
  if (form.kind === "result")
    return call("recordHypothesisResult", { params: { id: form.item.id }, body: b, screenId: SCREEN });
  return call("createMeasureTicket", { params: { id: form.measure.id }, body: b, screenId: SCREEN });
}

/** 自分のAI の案の札の字。案の様子は、全部の目標について頼んだ分を見る */
export function suggestOf(
  note: IdeaNote | undefined,
  o: { aiName: string; stopped: boolean; ask: () => void; busy: boolean },
): AiSuggest {
  const act = { acts: o.stopped ? [] : [ASK], onAct: () => o.ask(), busy: o.busy };
  if (note?.state === "pending")
    return { name: o.aiName, text: "候補を書いています。書き終わると、状態が「候補」の仮説として並びます。", acts: [] };
  if (note?.state === "ready" && note.text) return { name: o.aiName, text: note.text, ...act };
  if (note?.state === "failed")
    return {
      name: o.aiName,
      text: `候補を書けませんでした。${note.failed_reason ?? ""}`,
      ...act,
    };
  return {
    name: o.aiName,
    text: "目標とこれまでの検証を読んで、仮説の候補を書きます。採るまで何も動きません。",
    ...act,
  };
}

export interface HypothesesApi {
  read: Read<HypBoard> | undefined;
  aiName: string;
  repairHref: string | undefined;
  suggest: AiSuggest;
  asking: boolean;
  onAsk: (() => void) | undefined;
  created: string | undefined;
  busy: boolean;
  form: { of: FormOf; error: FormError | null } | null;
  open: (f: FormOf) => void;
  close: () => void;
  submit: (body: Body) => void;
  setStatus: (h: HypItem, action: StatusAction) => void;
}

export function useHypotheses(): HypothesesApi {
  const client = useQueryClient();
  const board = useQuery({
    queryKey: KEY,
    queryFn: () => readOne(() => call("listHypotheses", { screenId: SCREEN }), isHypBoard),
    ...ONCE,
    gcTime: 0,
  });
  const ai = useAiStopped(SCREEN);
  const me = useCloneMe();
  const { busy, write } = useWrite();
  const [form, setForm] = useState<HypothesesApi["form"]>(null);
  const [created, setCreated] = useState<string>();
  const { refetch } = board;

  const put = useCallback(
    (item: unknown): void => {
      if (!isHypItem(item)) return void refetch();
      client.setQueryData<Read<HypBoard>>(KEY, (old) =>
        old?.kind === "ok" ? { ...old, data: withItem(old.data, item) } : old,
      );
    },
    [client, refetch],
  );

  const submit = (body: Body): void => {
    if (!form) return;
    const { of } = form;
    void write(() => send(of, body)).then((w) => {
      if (!w) return;
      if (!w.ok) {
        setForm({ of, error: w });
        if (w.code === STALE) void refetch();
        return;
      }
      put(w.data);
      if (of.kind === "hyp" && !of.item && isHypItem(w.data)) setCreated(w.data.id);
      setForm(null);
      notify(`${doneText(of)}${of.kind === "ticket" ? "" : madeText(w)}`);
    });
  };

  const setStatus = (h: HypItem, action: StatusAction): void => {
    const body = { version: h.version, action } as never;
    void write(() => call("setHypothesisStatus", { params: { id: h.id }, body, screenId: SCREEN })).then((w) => {
      if (!w) return;
      if (w.ok) {
        put(w.data);
        notify(`${STATUS_DONE[action]}${madeText(w)}`);
        return;
      }
      notify(refusedText(w), { type: "error" });
      void refetch();
    });
  };

  const ask = useCallback((): void => {
    void write(() => call("requestHypothesisIdeas", { body: {} as never, screenId: SCREEN })).then((w) => {
      if (!w) return;
      if (w.ok) notify("候補を頼みました。書き終わるとここに並びます");
      else notify(refusedText(w), { type: "error" });
      if (w.ok || w.code === BUSY) void refetch();
    });
  }, [write, refetch]);

  const read = board.data;
  const note = read?.kind === "ok" ? read.data.ideas.find((n) => n.ref === ALL) : undefined;
  const asking = note?.state === "pending";
  usePoll(asking, refetch);
  const aiName = roomName(me.isSuccess ? me.data : undefined);
  const suggest = useMemo(
    () => suggestOf(note, { aiName, stopped: ai.stopped, ask, busy }),
    [note, aiName, ai.stopped, ask, busy],
  );
  return {
    read: ai.pending || me.isLoading ? undefined : read,
    aiName,
    repairHref: ai.repairHref,
    suggest,
    asking: asking || busy,
    onAsk: ai.stopped ? undefined : ask,
    created,
    busy,
    form,
    open: (of) => setForm({ of, error: null }),
    close: () => setForm(null),
    submit,
    setStatus,
  };
}
