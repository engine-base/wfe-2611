"use client";
// 運営：プラン の下絵（K-2011）の、案を作る頁と案を決める頁の入れ物。見た目は本体の部品（PlanEditPage・PlanReviewPage）をそのまま使い、
//   字と並びも本体の形の関数（reviewFacts・decideSteps・defaultNotice・addFacts ほか）で作る。ここは押した結果を持つだけ（口は呼ばない）。
//   本体と同じ流れ：案を作る人（佐野）が下書きにする・決める人に回す → 別の人（高本）が影響を見て決める・差し戻す → いまのプランへ戻って知らせ。
//   下絵では、決める頁を決める人の役で開く（review-self だけ、作った本人が開いた時の、押せない形）
import { useState, type ReactNode } from "react";
import { addFacts, addSteps, addTitle, isAddProposal } from "@/features/F12/ops2/plan-add-shape";
import { ReturnDialog } from "@/features/F12/ops2/return-dialog";
import { decideSteps, defaultNotice, impactView, reviewFacts, reviewHead } from "@/features/F12/ops2/plans-shape";
import { PlanEditPage, PlanReviewPage, type PlanEditForm } from "@/features/F12/ops2/views-plans";
import type { PlanDef } from "@/features/V2/plans-sample";
import { WRITE_FAILED, usePlanCrumb, type OpsPlansCtx } from "./ctx";
import {
  DECIDER,
  LIMIT_LABEL,
  PROPOSER,
  changeProposal,
  decided,
  editErrors,
  formOf,
  impactOf,
  limitText,
  logRow,
  trialOf,
  withProposal,
  type EditErrors,
  type EditExtra,
  type MockProposal,
} from "./shape";
import { FromTo, PlanEditExtra } from "./views";

const DECIDED = "決めました";
const RETURNED = "差し戻しました";

export interface EditFlowProps {
  ctx: OpsPlansCtx;
  /** 変えるプラン */
  d: PlanDef;
  /** 直す案（下書き・差し戻された案）。無ければ新しい案 */
  prev: MockProposal | undefined;
}

/** 変える案を作る：下書きにする（影響が出る）・決める人に回す（案を決める頁へ） */
export function EditFlow({ ctx, d, prev }: EditFlowProps): ReactNode {
  const [init] = useState(() => formOf(d, prev));
  const [form, setForm] = useState<PlanEditForm>(init.form);
  const [extra, setExtra] = useState<EditExtra>(init.extra);
  const [errors, setErrors] = useState<EditErrors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [dateField, setDateField] = useState<boolean>(init.form.newcomer === "date");
  const [saved, setSaved] = useState<MockProposal | undefined>(prev);
  // パンくずの終わりは、この頁の題（本体の部品 PlanEditPage の題）と同じ字
  usePlanCrumb(ctx.io, `${form.planName}の値段を変える案`);

  /** 欄を確かめて案にする（誤りが在れば欄の下に出して null） */
  const build = (state: "draft" | "waiting"): { m: MockProposal; at: string } | null => {
    const e = editErrors(form, extra, ctx.plans, d.key);
    setErrors(e);
    if (Object.keys(e).length > 0) return null;
    const at = new Date().toISOString();
    return { m: changeProposal({ d, form, extra, state, prev: saved, id: `p-${Date.now()}`, at }), at };
  };
  const nextState = (m: MockProposal, action: string, at: string, focus: string) => ({
    ...ctx.state,
    proposals: withProposal(ctx.state.proposals, m),
    log: [logRow({ action, m, actor: PROPOSER, at }), ...ctx.state.log],
    focus,
  });
  const onSaveDraft = (): void => {
    const built = build("draft");
    if (!built) return;
    const ok = ctx.save(nextState(built.m, saved ? "plan.update" : "plan.propose", built.at, d.key));
    setSaved(built.m);
    setAlert(ok ? null : WRITE_FAILED);
  };
  const onSubmit = (): void => {
    const built = build("waiting");
    if (!built) return;
    setAlert(ctx.go(nextState(built.m, "plan.submit", built.at, built.m.p.id), "review"));
  };

  const onChange = (patch: Partial<typeof form>): void => {
    if (patch.newcomer === "date") setDateField(true);
    setForm((f) => ({ ...f, ...patch }));
  };

  return (
    <PlanEditPage
      form={form}
      onChange={onChange}
      onSaveDraft={onSaveDraft}
      onSubmit={onSubmit}
      impact={
        saved ? impactView(impactOf(d, saved), { price_monthly: Number(form.price) || 0, name: form.planName }) : null
      }
      errors={errors}
      alert={alert}
      dateField={dateField}
      hrefs={ctx.hrefs}
      extra={
        <PlanEditExtra
          name={extra.name}
          llmLimit={extra.llmLimit}
          now={{ name: d.name, llmLimit: d.llmLimit }}
          errors={{ name: errors.name, llmLimit: errors.llmLimit }}
          onChange={(patch) => setExtra((x) => ({ ...x, ...patch }))}
        />
      }
    />
  );
}

export interface ReviewFlowProps {
  ctx: OpsPlansCtx;
  m: MockProposal;
  /** 変えるプラン（新しいプランの案・もう無いプランは undefined） */
  d: PlanDef | undefined;
  /** 作った本人が開いた（決められない・押せない形） */
  self: boolean;
  /** 押せない形だけ（見本の案を見ている・もう決まった案） */
  locked: boolean;
  /** 最初から差し戻す理由の小窓を開いておく */
  returning: boolean;
}

/** 今日足した欄の「変わること」の行（名前・AI の使用量の上限。変えた物だけ） */
function moreRows(m: MockProposal, d: PlanDef | undefined): (readonly [string, ReactNode])[] {
  return [
    ...(m.name !== undefined && d ? [["名前", <FromTo key="name" from={d.name} to={m.name} />] as const] : []),
    ...(m.llmLimit !== undefined
      ? [
          [
            LIMIT_LABEL,
            <FromTo
              key="limit"
              from={d?.llmLimit === undefined ? "決めていない" : limitText(d.llmLimit)}
              to={limitText(m.llmLimit)}
            />,
          ] as const,
        ]
      : []),
  ];
}

/** 案を決める：決める（プランの並びが替わる）・差し戻す（理由を書く）→ いまのプランへ戻って知らせ */
export function ReviewFlow({ ctx, m, d, self, locked, returning: startReturning }: ReviewFlowProps): ReactNode {
  const p = m.p;
  const added = isAddProposal(p);
  const impact = !added && d ? impactOf(d, m) : null;
  const [notice, setNotice] = useState<string>(() => defaultNotice(p, impact));
  const [returning, setReturning] = useState<boolean>(startReturning);
  const [reason, setReason] = useState<string>("");
  const [alert, setAlert] = useState<string | null>(null);
  const facts = reviewFacts(p, impact, { trial_days: d ? trialOf(d) : 0 });
  // 題とパンくずの終わりに同じ字を出す
  const title = added ? addTitle(p) : `${p.plan_name} v${p.from_version} → v${p.to_version} の案`;
  usePlanCrumb(ctx.io, title);

  const finish = (state: "decided" | "returned", why: string | null): void => {
    const at = new Date().toISOString();
    const done: MockProposal = {
      ...m,
      p: {
        ...p,
        state,
        decider: DECIDER,
        decided_at: at,
        return_reason: why,
        can_decide: false,
        can_edit: state === "returned",
      },
    };
    if (state === "decided" && !ctx.savePlans(decided(ctx.plans, m))) {
      setAlert(WRITE_FAILED);
      return;
    }
    setAlert(
      ctx.go(
        {
          ...ctx.state,
          proposals: withProposal(ctx.state.proposals, done),
          log: [
            logRow({ action: state === "decided" ? "plan.decide" : "plan.return", m, actor: DECIDER, at, reason: why }),
            ...ctx.state.log,
          ],
          flash: state === "decided" ? DECIDED : RETURNED,
          focus: null,
        },
        "now",
      ),
    );
  };
  const onReturn = (): void => {
    const why = reason.trim();
    if (why === "") return;
    setReturning(false);
    finish("returned", why);
  };

  return (
    <>
      <PlanReviewPage
        self={self}
        locked={locked}
        {...(added ? { added: addFacts(p) } : {})}
        moreRows={moreRows(m, d)}
        proposal={{
          title,
          head: reviewHead(p, self ? PROPOSER.member_id : DECIDER.member_id),
          ...facts,
          reason: p.reason,
          steps: added ? addSteps(p) : decideSteps(p, impact),
        }}
        impact={impact ? impactView(impact, { price_monthly: p.changes.price_monthly ?? 0, name: p.plan_name }) : null}
        notice={notice}
        onNotice={setNotice}
        onDecide={() => finish("decided", null)}
        onReturn={() => setReturning(true)}
        alert={alert}
        hrefs={ctx.hrefs}
        proposals={ctx.open}
      />
      {returning && !self && !locked ? (
        <ReturnDialog
          open
          reason={reason}
          onReason={setReason}
          onClose={() => setReturning(false)}
          onReturn={onReturn}
        />
      ) : null}
    </>
  );
}
