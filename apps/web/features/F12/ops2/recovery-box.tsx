"use client";
// 受信箱の 1 件の中の「本人確認と 2 段階認証」（K-2045）の入れ物：書きかけと小窓を持ち、口を呼び、部品 RecoveryPanel に値を渡す。
//   外すときは毎回、運営の本人の取り直し（StepUp）を通してから口を 1 回だけ呼ぶ。送っている間は 2 回目を送らない。
//   409・404 は今の様子が変わっているので、上書きせず 1 件を読み直す
import { useQueryClient } from "@tanstack/react-query";
import { CATALOG } from "@kaname/errors/catalog";
import { useRef, useState } from "react";
import { errorCodeOf, errorText, PAGE_ERROR } from "@/components/k/error-of";
import { StepUp } from "@/features/F1/security/step-up";
import { waitText } from "@/features/F1/sign-up/wait-text";
import type { TwoFactorHelp } from "./recovery-shape";
import { inboxOneKey, InboxWriteError } from "./use-ops-inbox";
import { readSettings, saveSettings, useRecoveryStep, type RecoveryStep } from "./use-recovery";
import {
  EMPTY_DRAFT,
  RecoveryPanel,
  RecoverySettingsDialog,
  type RecoveryDraft,
  type RecoverySettings,
} from "./views-recovery";

export const STEP_UP_REASON = "2 段階認証を外す前に、本人か確かめます";

function failText(e: unknown): string {
  if (!(e instanceof InboxWriteError)) return errorText(PAGE_ERROR.loadFailed).title;
  if (e.err.status === 429 && e.err.retryAfterSec !== null) return waitText(e.err.retryAfterSec);
  const code = errorCodeOf(e.err);
  if (code in CATALOG) return errorText(code).title;
  return e.err.message ?? errorText(PAGE_ERROR.loadFailed).title;
}

export function RecoveryBox({ id, help, taken }: { id: string; help: TwoFactorHelp; taken: boolean }) {
  const qc = useQueryClient();
  const step = useRecoveryStep(id);
  const [draft, setDraft] = useState<RecoveryDraft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [mailFailed, setMailFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [settings, setSettings] = useState<RecoverySettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const sending = useRef(false);

  const run = (s: RecoveryStep) => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    step.mutate(s, {
      onSuccess: (r) => {
        setMailFailed(r.mail_failed);
        setDraft((d) => (s.do === "send" || s.do === "check" ? { ...d, code: "" } : d));
      },
      onError: (e) => {
        setError(failText(e));
        if (s.do === "check") setDraft((d) => ({ ...d, code: "" }));
        // 番号が違う（422）は残りの回数が、409・404 は様子が変わっている：読み直す
        if (e instanceof InboxWriteError && [404, 409, 422].includes(e.err.status))
          void qc.invalidateQueries({ queryKey: inboxOneKey(id) });
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  const openSettings = async () => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    setSettingsError(null);
    try {
      setSettings(await readSettings());
    } catch (e) {
      setError(failText(e));
    } finally {
      sending.current = false;
    }
  };
  const store = async () => {
    if (!settings || settingsBusy) return;
    setSettingsBusy(true);
    setSettingsError(null);
    try {
      await saveSettings(settings);
      setSettings(null);
      void qc.invalidateQueries({ queryKey: inboxOneKey(id) });
    } catch (e) {
      setSettingsError(failText(e));
    } finally {
      setSettingsBusy(false);
    }
  };

  return (
    <>
      <RecoveryPanel
        help={help}
        draft={draft}
        onDraft={setDraft}
        taken={taken}
        busy={step.isPending}
        error={error}
        mailFailed={mailFailed}
        onSendCode={() => run({ do: "send" })}
        onCheckCode={() => run({ do: "check", code: draft.code })}
        onSaveContact={() => {
          if (draft.contactId === null || draft.method === null) return;
          run({ do: "contact", contact_id: draft.contactId, method: draft.method, note: draft.note });
        }}
        onReset={() => setConfirming(true)}
        onRefuse={() => run({ do: "refuse", reason: draft.reason })}
        onSettings={() => void openSettings()}
      />
      {confirming ? (
        <StepUp
          open
          reason={STEP_UP_REASON}
          screenId="ops-support"
          onCancel={() => setConfirming(false)}
          onDone={() => {
            setConfirming(false);
            run({ do: "reset", reason: draft.reason });
          }}
        />
      ) : null}
      {settings ? (
        <RecoverySettingsDialog
          value={settings}
          onValue={setSettings}
          busy={settingsBusy}
          error={settingsError}
          onSave={() => void store()}
          onClose={() => setSettings(null)}
        />
      ) : null}
    </>
  );
}
