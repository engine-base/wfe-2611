"use client";
// 2 段階認証で入れなくなった人の本人確認の口（K-2045）。どの口も答えは同じ形（今の様子＋知らせのメールが送れたか）なので、
//   受け取ったら開いている 1 件（鍵 ["k976","one",id]）の two_factor_help を差し替える。retry しない（番号のメールを 2 通送らない）
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { call, type CallErr } from "@/lib/api/call";
import { OPS_SHELL_KEY } from "@/features/F12/ops/use-ops-shell";
import type { InqDetail } from "./inbox-shape";
import { isHelp, tidyCode, type ContactMethod, type TwoFactorHelp } from "./recovery-shape";
import { inboxOneKey, InboxWriteError } from "./use-ops-inbox";
import type { RecoverySettings } from "./views-recovery";

const SCREEN = "ops-support";
export type RecoveryStep =
  | { do: "send" }
  | { do: "check"; code: string }
  | { do: "contact"; contact_id: string; method: ContactMethod; note: string }
  | { do: "reset"; reason: string }
  | { do: "refuse"; reason: string };
type RecoveryAnswer = TwoFactorHelp & { mail_failed: boolean };

const isAnswer = (v: unknown): v is RecoveryAnswer =>
  isHelp(v) && typeof (v as unknown as Record<string, unknown>)["mail_failed"] === "boolean";

function send(id: string, s: RecoveryStep) {
  const base = { params: { id }, screenId: SCREEN };
  switch (s.do) {
    case "send":
      return call("sendOpsRecoveryCode", { ...base, body: {} });
    case "check":
      return call("checkOpsRecoveryCode", { ...base, body: { code: tidyCode(s.code) } });
    case "contact":
      return call("saveOpsRecoveryContact", {
        ...base,
        body: { contact_id: s.contact_id, method: s.method, note: s.note.trim() },
      });
    case "reset":
      return call("resetOpsTwoFactor", { ...base, body: { reason: s.reason.trim() } });
    case "refuse":
      return call("refuseOpsRecovery", { ...base, body: { reason: s.reason.trim() } });
  }
}

/** 確かめを 1 つ進める・外す・断る。成功したら 1 件の様子を差し替え、担当・状態が変わるので読み直しの印を付ける */
export function useRecoveryStep(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (s: RecoveryStep): Promise<RecoveryAnswer> => {
      const r: { ok: true; data: unknown } | CallErr = await send(id, s);
      if (!r.ok) throw new InboxWriteError(r);
      if (!isAnswer(r.data)) throw new Error("ops recovery: 答えの形が違う");
      return r.data;
    },
    onSuccess: ({ mail_failed: _mail, ...help }) => {
      void _mail;
      qc.setQueryData<InqDetail>(inboxOneKey(id), (d) => (d ? { ...d, two_factor_help: help } : d));
      void qc.invalidateQueries({ queryKey: inboxOneKey(id) });
      void qc.invalidateQueries({ queryKey: ["k976", "list"], refetchType: "none" });
      void qc.invalidateQueries({ queryKey: OPS_SHELL_KEY });
    },
  });
}

const isSettings = (v: unknown): v is RecoverySettings =>
  v !== null &&
  typeof v === "object" &&
  typeof (v as Record<string, unknown>)["code_required"] === "boolean" &&
  typeof (v as Record<string, unknown>)["contact_required"] === "boolean";

/** 要る確かめの設定を読む（小窓を開いたときだけ） */
export async function readSettings(): Promise<RecoverySettings> {
  const r: { ok: true; data: unknown } | CallErr = await call("getOpsRecoverySettings", { screenId: SCREEN });
  if (!r.ok) throw new InboxWriteError(r);
  if (!isSettings(r.data)) throw new Error("ops recovery settings: 答えの形が違う");
  return { code_required: r.data.code_required, contact_required: r.data.contact_required };
}
export async function saveSettings(body: RecoverySettings): Promise<void> {
  const r: { ok: true; data: unknown } | CallErr = await call("updateOpsRecoverySettings", { body, screenId: SCREEN });
  if (!r.ok) throw new InboxWriteError(r);
}
