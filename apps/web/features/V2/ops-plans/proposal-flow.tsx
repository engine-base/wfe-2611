"use client";
// 運営：プラン の下絵（K-2011）の、案を作る頁と案を決める頁の入れ物。見た目は本体の部品（PlanEditPage・PlanReviewPage）をそのまま使い、
//   字と並びも本体の形の関数（reviewFacts・decideSteps・defaultNotice・addFacts ほか）で作る。ここは押した結果を持つだけ（口は呼ばない）。
//   本体と同じ流れ：案を作る人（佐野）が下書きにする・決める人に回す → 別の人（高本）が影響を見て決める・差し戻す → いまのプランへ戻って知らせ。
//   下絵では、決める頁を決める人の役で開く（review-self だけ、作った本人が開いた時の、押せない形）
import { useState, type ReactNode } from "react";
import { addFacts, addSteps, addTitle, isAddProposal } from "@/features/F12/ops2/plan-add-shape";
import { ReturnDialog } from "@/features/F12/ops2/return-dialog";
import {
  hasShapeErrors,
  shapeChanges,
  shapeErrors,
  shapeSummary,
  type PlanShapeForm,
} from "@/features/F12/ops2/plan-shape";
import { decideSteps, defaultNotice, impactView, reviewFacts, reviewHead } from "@/features/F12/ops2/plans-shape";
import { PlanShapeCell, PlanShapeDialog } from "@/features/F12/ops2/views-plan-shape";
import { PlanEditPage, PlanReviewPage, type PlanEditForm } from "@/features/F12/ops2/views-plans";
import type { PlanDef } from "@/features/V2/plans-sample";
import { WRITE_FAILED, usePlanCrumb, type OpsPlansCtx } from "./ctx";
import {
  DECIDER,
  PROPOSER,
  changeProposal,
  decided,
  editErrors,
  formOf,
  impactOf,
  logRow,
  shapeNowOfDef,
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
  /** 最初から小窓「上限と知らせ」を開いておく時の、小窓の値（状態 shape・shape-none の入口） */
  dialog?: PlanShapeForm | undefined;
}

/** 変える案を作る：下書きにする（影響が出る）・決める人に回す（案を決める頁へ） */
export function EditFlow({ ctx, d, prev, dialog }: EditFlowProps): ReactNode {
  const [init] = useState(() => formOf(d, prev));
  const [form, setForm] = useState<PlanEditForm>(init.form);
  const [extra, setExtra] = useState<EditExtra>(init.extra);
  const [errors, setErrors] = useState<EditErrors>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [dateField, setDateField] = useState<boolean>(init.form.newcomer === "date");
  const [saved, setSaved] = useState<MockProposal | undefined>(prev);
  // 小窓「上限と知らせ」の下書き（［この形にする］で extra.shape に入る・［やめる］で捨てる）
  const [draft, setDraft] = useState<PlanShapeForm | null>(dialog ?? null);
  const [tried, setTried] = useState<boolean>(false);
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

  const page = (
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
          now={d.name}
          error={errors.name}
          onChange={(name) => setExtra((x) => ({ ...x, name }))}
        >
          <PlanShapeCell
            summary={shapeSummary(extra.shape)}
            onOpen={() => {
              setTried(false);
              setDraft(extra.shape);
            }}
          />
        </PlanEditExtra>
      }
    />
  );
  const done = (): void => {
    if (!draft) return;
    if (hasShapeErrors(shapeErrors(draft))) return setTried(true);
    setExtra((x) => ({ ...x, shape: draft }));
    setDraft(null);
  };
  return (
    <>
      {page}
      {draft ? (
        <PlanShapeDialog
          form={draft}
          now={shapeNowOfDef(d)}
          errors={tried ? shapeErrors(draft) : { rows: {} }}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onDone={done}
        />
      ) : null}
    </>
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

/** 足した物の「変わること」の行（名前・人数の上限なし・上限の行・知らせ。案が持つ鍵だけ・本体と同じ関数） */
const moreRows = (m: MockProposal): (readonly [string, ReactNode])[] =>
  shapeChanges(m.p).map((c) => [c.label, <FromTo key={c.label} from={c.from} to={c.to} />] as const);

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
        moreRows={added ? [] : moreRows(m)}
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
