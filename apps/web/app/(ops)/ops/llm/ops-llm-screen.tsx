"use client";
// 運営：AI の動かし方と使用量（/ops/llm・K-2025）の入れ物。getOpsLlm を 1 回読み → 下絵と同じ部品 OpsLlmView に表の値と押したときの関数を渡す。
//   「許可する」「止める」は押すだけ（許可の口 → 読み直す）。「上限を変える」は 1 社の上限を 1 回読んで小窓を開き、
//   「決める」「プランの値に戻す」の後、送る前に毎回、本人確認の取り直し（StepUp）を通してから変える口を呼ぶ（下絵の形）。
//   数が変わらない時は口も本人確認も呼ばずに閉じる。409 E-OPS-027 は上書きせず、今の値と履歴を読み直して小窓に出す。送っている間は 2 回目を送らない
import { useQueryClient } from "@tanstack/react-query";
import { CATALOG } from "@kaname/errors/catalog";
import { useRef, useState, type ReactNode } from "react";
import { Callout, ErrorState, PageBody, PageHeader } from "@/components/k";
import { StepUp } from "@/features/F1/security/step-up";
import { isReasonEmpty } from "@/features/F12/ops/reason-field";
import { tabSearch } from "@/features/F12/ops/ws-tenant-shape";
import { useRelogin } from "@/features/F12/ops2/plans-screen";
import { LimitConfirmProvider, type LimitConfirmSlotProps } from "@/features/V2/ops-llm/confirm-slot";
import { CONFIRM_REASON, LIMIT_ERROR, historyItems } from "@/features/V2/ops-llm/limits";
import {
  changesOf,
  resetBody,
  saveBody,
  viewOf,
  type BodyOf,
  type LimitBody,
  type OpsLlmData,
  type OpsLlmLimitDetail,
} from "@/features/V2/ops-llm/ops-llm-shape";
import { OpsLlmView, type LimitEdit } from "@/features/V2/ops-llm/views";
import { LLM_KEY, fetchLimit, saveLimit, savePermit, useOpsLlm } from "./use-ops-llm";

const TITLE = "AI の動かし方と使用量";
const SAVE_FAILED = "保存できませんでした。何も変わっていません。もう一度押してください";
const PERMIT_FAILED = "運営のキーの許可を変えられませんでした。何も変わっていません。もう一度押してください";
const LIMIT_UNREAD = "上限を読み込めませんでした。もう一度押してください";
const textOf = (code: string): string => CATALOG[code]?.message ?? SAVE_FAILED;

/** 小窓の書きかけ（読んだ 1 社の上限・入れている字・理由・誤りの文） */
interface Draft {
  detail: OpsLlmLimitDetail;
  value: string;
  reason: string;
  error: string | null;
  saveError: string | null;
}
const draftOf = (detail: OpsLlmLimitDetail, reason = ""): Draft => ({
  detail,
  value: detail.limit_man === null ? "" : String(detail.limit_man),
  reason,
  error: null,
  saveError: null,
});
type Counted = OpsLlmLimitDetail & { limit_man: number; plan_limit_man: number };
/** 上限を数えている会社の答えか（プランの値と今の値の両方が在る） */
const counted = (d: OpsLlmLimitDetail): d is Counted => d.limit_man !== null && d.plan_limit_man !== null;

const stepUpOf = (s: LimitConfirmSlotProps): ReactNode => (
  <StepUp open reason={s.reason} onDone={s.onSubmit} onCancel={s.onCancel} screenId="ops-llm" />
);

/** 答えを待つ間に views へ渡す空の値 */
const WAIT_VIEW = { permits: [], usage: [], costs: [], metered: [], planLimits: [] } as const;

export function OpsLlmScreen() {
  const q = useOpsLlm();
  useRelogin(q.data?.kind === "login");
  if (q.data?.kind === "login") return null;
  if (q.isPending) return <OpsLlmView {...WAIT_VIEW} loading />;
  if (q.data?.kind !== "ok")
    return (
      <PageBody labelledBy="ops-llm-failed">
        <PageHeader id="ops-llm-failed" title={TITLE} />
        <ErrorState code="E-PAGE-003" acts={[() => void q.refetch()]} />
      </PageBody>
    );
  return <OpsLlmEditor data={q.data.data} />;
}

function OpsLlmEditor({ data }: { data: OpsLlmData }) {
  const qc = useQueryClient();
  const [relogin, setRelogin] = useState(false);
  useRelogin(relogin);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<LimitBody | null>(null);
  const [busy, setBusy] = useState(false);
  const [permitBusy, setPermitBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const opening = useRef(false);
  const sending = useRef(false);
  const permitting = useRef(false);

  const reread = () => qc.invalidateQueries({ queryKey: LLM_KEY });
  const close = () => {
    setDraft(null);
    setPending(null);
  };

  const onPermit = async (id: string, allowed: boolean) => {
    if (permitting.current || !data.can_edit) return;
    permitting.current = true;
    setPermitBusy(id);
    try {
      let r: Awaited<ReturnType<typeof savePermit>> | null;
      try {
        r = await savePermit(id, allowed);
      } catch {
        r = null; // 網が切れた：下で知らせを出す（飲み込まない）
      }
      if (r?.ok) {
        setNotice(null);
        await reread();
        return;
      }
      if (r && r.status === 401) return setRelogin(true);
      if (r && (r.status === 403 || r.status === 404)) return void (await reread());
      setNotice(PERMIT_FAILED);
    } finally {
      permitting.current = false;
      setPermitBusy(null);
    }
  };

  const onOpen = async (id: string) => {
    if (opening.current || !data.can_edit) return;
    opening.current = true;
    try {
      const r = await fetchLimit(id);
      if (r.kind === "login") return setRelogin(true);
      if (r.kind !== "ok" || !counted(r.data)) return setNotice(LIMIT_UNREAD);
      setNotice(null);
      setPending(null);
      setDraft(draftOf(r.data));
    } finally {
      opening.current = false;
    }
  };

  /** 「決める」「プランの値に戻す」の後：誤りは欄の下・数が変わらなければ閉じる・変わるなら本人確認へ */
  const ask = (of: (d: Draft, detail: Counted) => BodyOf) => {
    if (!draft || busy || isReasonEmpty(draft.reason) || !counted(draft.detail)) return;
    const b = of(draft, draft.detail);
    if (b.kind === "invalid") return setDraft({ ...draft, error: LIMIT_ERROR });
    if (b.kind === "same") return close();
    setDraft({ ...draft, saveError: null });
    setPending(b.body);
  };

  const put = async (id: string, body: LimitBody, now: Draft): Promise<void> => {
    let r: Awaited<ReturnType<typeof saveLimit>>;
    try {
      r = await saveLimit(id, body);
    } catch {
      setDraft({ ...now, saveError: SAVE_FAILED }); // 網が切れた
      return;
    }
    if (r.ok) {
      close();
      await reread();
      return;
    }
    if (r.status === 401) return setRelogin(true);
    if (r.status === 409 && r.code === "E-OPS-027") {
      // 上書きしない：今の値と履歴を読み直して小窓に出す（理由は残す）
      const latest = await fetchLimit(id);
      const next = latest.kind === "ok" && counted(latest.data) ? draftOf(latest.data, now.reason) : now;
      setDraft({ ...next, saveError: textOf(r.code) });
      await reread();
      return;
    }
    if (r.status === 409 && r.code === "E-OPS-028") return setDraft({ ...now, saveError: textOf(r.code) });
    if ((r.status === 403 && r.kind !== "step_up") || r.status === 404) {
      close();
      await reread();
      return;
    }
    setDraft({ ...now, saveError: SAVE_FAILED });
  };

  /** 本人確認が通った後に 1 回だけ送る（送っている間は上限の小窓に戻して出す） */
  const send = async () => {
    if (sending.current || !draft || !pending) return;
    sending.current = true;
    setBusy(true);
    setPending(null);
    try {
      await put(draft.detail.tenant_id, pending, draft);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const view = viewOf(data);
  const limitEdit: LimitEdit | null =
    draft && counted(draft.detail)
      ? {
          companyId: draft.detail.tenant_id,
          company: draft.detail.name,
          planName: draft.detail.plan_name ?? draft.detail.plan_key ?? "—",
          planLimit: draft.detail.plan_limit_man,
          value: draft.value,
          error: draft.error,
          reason: draft.reason,
          custom: draft.detail.custom,
          history: historyItems(changesOf(draft.detail), draft.detail.tenant_id),
          busy,
          saveError: draft.saveError,
        }
      : null;

  return (
    <LimitConfirmProvider value={stepUpOf}>
      <OpsLlmView
        {...view}
        canEdit={data.can_edit}
        notice={notice ? <Callout tone="warn">{notice}</Callout> : null}
        plansHref="/ops/plans"
        auditHref={draft ? `/ops/tenants/${draft.detail.tenant_id}${tabSearch("log")}` : undefined}
        permitBusy={permitBusy}
        onPermit={(id, allowed) => void onPermit(id, allowed)}
        limitEdit={limitEdit}
        limitConfirm={
          pending && limitEdit
            ? { reason: CONFIRM_REASON[pending.limit_man === null ? "reset" : "save"], error: null }
            : null
        }
        onLimitConfirm={() => void send()}
        onLimitConfirmCancel={() => setPending(null)}
        onLimitOpen={(id) => void onOpen(id)}
        onLimitInput={(value) => setDraft(draft && !busy ? { ...draft, value, error: null } : draft)}
        onLimitReason={(reason) => setDraft(draft ? { ...draft, reason } : draft)}
        onLimitSave={() => ask((d, now) => saveBody(d.value, now.limit_man, now.plan_limit_man, d.reason))}
        onLimitReset={() => ask((d, now) => resetBody(now.limit_man, now.custom, d.reason))}
        onLimitClose={() => {
          if (!busy) close();
        }}
      />
    </LimitConfirmProvider>
  );
}
