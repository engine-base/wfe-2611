"use client";
// 運営：DPA の雛形を置く・差し替える小窓の動き（K-2063・D-217）。見た目は features/V2/ops-disclosure/dialogs.tsx の DpaDialog。
//   流れ：上げ先を求める（startOpsDpaUpload）→ 上げ先へ直に置く（lib/upload-net）→ 確かめて新しい版にする（placeOpsDpaTemplate）→ 答えで画面を替える。
//   上げている間に閉じると止まり、何も置かれない。口が確かめて置いている間は閉じられない（置けたかが分からなくなるため）。
//   上げ終わった後の失敗は、押し直すと同じ印で最後の口だけをやり直す（上げ直さない）。印が使えないと断られたら上げ直す
import { CATALOG } from "@kaname/errors/catalog";
import { useEffect, useRef, useState } from "react";
import { DpaDialog, type DpaPhase } from "@/features/V2/ops-disclosure/dialogs";
import {
  DPA_NOT_PDF,
  EMPTY_DPA_FORM,
  asPdf,
  dpaFileRefusal,
  dpaFormReady,
  dpaTooBig,
  isDisclosure,
  isDpaTarget,
  type DpaForm,
  type OpsDisclosure,
} from "@/features/V2/ops-disclosure/disclosure-shape";
import type { CallErr } from "@/lib/api/call";
import { putSignedUpload } from "@/lib/upload-net";
import { placeDpaTemplate, startDpaUpload } from "./use-ops-disclosure";

const FAILED = "置けませんでした。もう一度押してください";
const INVALID = "入れた内容を受け付けられませんでした。日と確かめた中身を直してください";
const TOKEN_GONE = "上げた PDF を使えませんでした。もう一度押すと、上げ直します";
/** 前の答えを受け取れなかった後に、印がもう使われていた：置けている見込みなので、一覧で確かめてもらう */
const MAYBE_PLACED = "前に押した分で置けている見込みです。DPA の雛形の版を確かめてください";

export interface DpaPlacerProps {
  data: OpsDisclosure;
  onClose: () => void;
  /** 置けた（新しい答え） */
  onPlaced: (next: OpsDisclosure) => void;
  /** 小窓を閉じ、字があれば知らせを出して読み直す */
  onReread: (text?: string) => void;
  /** 「お知らせ」ができる人でなくなった */
  onDenied: () => void;
  onLogin: () => void;
}

export function DpaPlacer({ data, onClose, onPlaced, onReread, onDenied, onLogin }: DpaPlacerProps) {
  const [form, setForm] = useState<DpaForm>(EMPTY_DPA_FORM);
  const [phase, setPhase] = useState<DpaPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  /** 動いている 1 回（在る間は 2 回目を始めない） */
  const running = useRef<AbortController | null>(null);
  /** 上げ終わった PDF の印。unsure＝最後の口の答えを受け取れなかった */
  const sent = useRef<{ file: File; token: string; unsure: boolean } | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const pick = (raw: File) => {
    const refusal = dpaFileRefusal(raw, data.dpa_max_bytes);
    sent.current = null;
    setError(refusal);
    setForm((f) => ({ ...f, file: refusal ? null : asPdf(raw) }));
  };

  const refused = (r: CallErr): void => {
    if (r.status === 401) return onLogin();
    if (r.status === 403) return onDenied();
    if (r.code === "E-DISC-008" || r.code === "E-DISC-009") {
      sent.current = null;
      setForm((f) => ({ ...f, file: null })); // 同じファイルは何度送っても断られるので、選び直してもらう
      // 008 は「PDF でない」と「中身が壊れている」の両方なので、正本の文を出す
      return setError(
        r.code === "E-DISC-008"
          ? (CATALOG[r.code]?.message ?? r.message ?? DPA_NOT_PDF)
          : dpaTooBig(data.dpa_max_bytes),
      );
    }
    if (r.code === "E-DISC-010") {
      const unsure = sent.current?.unsure === true;
      sent.current = null;
      if (unsure) return onReread(MAYBE_PLACED);
      return setError(CATALOG[r.code]?.message ?? r.message ?? TOKEN_GONE);
    }
    setError(r.status === 422 ? INVALID : FAILED);
  };

  /** 上げ先を求めて置く。印を返す（断られた・止めた時は null） */
  const upload = async (file: File, signal: AbortSignal): Promise<string | null> => {
    const start = await startDpaUpload(file, signal);
    if (signal.aborted) return null;
    if (!start.ok) {
      refused(start);
      return null;
    }
    const target: unknown = start.data;
    const put = isDpaTarget(target) ? await putSignedUpload(target, file, signal) : null;
    if (signal.aborted) return null;
    if (!put?.ok || !isDpaTarget(target)) {
      setError(FAILED);
      return null;
    }
    sent.current = { file, token: target.token, unsure: false };
    return target.token;
  };

  const place = async (token: string): Promise<void> => {
    setPhase("placing");
    let r: Awaited<ReturnType<typeof placeDpaTemplate>>;
    try {
      r = await placeDpaTemplate({ token, checked_on: form.checkedOn, checked_note: form.note.trim() });
    } catch {
      if (sent.current) sent.current = { ...sent.current, unsure: true };
      return setError(FAILED); // 網が切れた：置けたかは分からない
    }
    if (!r.ok) return refused(r);
    const next: unknown = r.data;
    if (isDisclosure(next)) onPlaced(next);
    else onReread(); // 形が違う答えは信じず、読み直す
  };

  const submit = async (): Promise<void> => {
    const file = form.file;
    if (running.current || !file || !dpaFormReady(form, data.today)) return;
    const ac = new AbortController();
    running.current = ac;
    setError(null);
    try {
      const before = sent.current?.file === file ? sent.current.token : null;
      if (!before) setPhase("uploading");
      const token = before ?? (await upload(file, ac.signal));
      if (token) await place(token);
    } catch {
      if (!ac.signal.aborted) setError(FAILED); // 上げている間に網が切れた
    } finally {
      running.current = null;
      setPhase("idle");
    }
  };

  return (
    <DpaDialog
      replacing={data.dpa !== null}
      form={form}
      onFile={pick}
      onChange={(key, value) => setForm((f) => ({ ...f, [key]: value }))}
      maxBytes={data.dpa_max_bytes}
      today={data.today}
      phase={phase}
      error={error}
      // 置けたか分からないまま閉じる時は、一覧を読み直して本当の版を出す
      onCancel={() => (sent.current?.unsure ? onReread() : onClose())}
      onSubmit={() => void submit()}
    />
  );
}
