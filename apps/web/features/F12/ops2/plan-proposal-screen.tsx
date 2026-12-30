"use client";
// プラン › 案（/ops/plans/new?plan=<key>・/ops/plans/proposals/<id>・K-991）。
//   新しい案・下書き・差し戻された案（作った本人）は「作る形」（PlanEditPage）、待っている・決めた案は「決める人の形」（PlanReviewPage）。
//   1 件の案は listPlanProposals から id で拾う（無ければ「見つかりませんでした」）。影響は案ができてから getPlanProposalImpact。
//   決めるは本人確認の取り直しが要る：口が 403 STEP_UP_REQUIRED → 取り直しの小窓（形は StepUp が決める・運営はパスキー） → 通ったら同じ体で 1 回だけやり直す。
//   自分の案（作った本人で can_decide が偽）は帯と押せない形（口を呼ばない）。口の 409 E-OPS-022 も同じ帯。送っている間は 2 回目を送らない
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { OpsLoading } from "@/features/F12/ops/ops-parts";
import { FromTo, PlanEditExtra } from "@/features/V2/ops-plans/views";
import { CATALOG } from "@kaname/errors/catalog";
import { PAGE_ERROR, errorCodeOf } from "@/components/k/error-of";
import type { CallErr } from "@/lib/api/call";
import { StepUp } from "@/features/F1/security/step-up";
import {
  decideSteps,
  defaultNotice,
  familyName,
  impactView,
  reviewFacts,
  reviewHead,
  type PlanImpact,
  type PlanOps,
  type PlanProposal,
} from "./plans-shape";
import { ReturnDialog } from "./return-dialog";
import { ADD_NOTICE, addFacts, addSteps, addTitle, isAddProposal } from "./plan-add-shape";
import { usePlanCrumbs } from "./plan-crumbs";
import { proposalTitle, reviewTitle } from "./plan-crumbs-shape";
import {
  nameBody,
  nameError,
  shapeBody,
  shapeChanges,
  shapeErrors,
  shapeFormOf,
  shapeNowOf,
  shapeSummary,
  shapeValues,
  hasShapeErrors,
  type PlanShapeForm,
} from "./plan-shape";
import {
  NAME_TAKEN,
  PLANS_PATH,
  PlansFallback,
  openProposals,
  plansHrefs,
  proposalPath,
  useRelogin,
} from "./plans-screen";
import {
  PLANS_KEY,
  PROPOSALS_KEY,
  createProposal,
  decideProposal,
  impactKey,
  returnProposal,
  setFlash,
  submitProposal,
  updateProposal,
  useMe,
  useOpsPlans,
  usePlanImpact,
  usePlanProposals,
  type ProposalInput,
  type Read,
} from "./use-ops-plans";
import { PlanShapeCell, PlanShapeDialog } from "./views-plan-shape";
import { PlanEditPage, PlanReviewPage, PlansChips, type ImpactData, type PlanEditForm } from "./views-plans";

const STEP_UP_REASON = "値段を決める前に、本人か確かめます"; // （仮）
const DECIDED = "決めました"; // （仮）
const RETURNED = "差し戻しました"; // （仮）
const IMPACT_FAILED = "影響を読めませんでした"; // （仮）
const SHORT_NOTICE = "30 日より短くはできません";
const SHAPE_REFUSED = "上限と知らせの値を直してください";
const SELF_REFUSED = "E-OPS-022";
const textOf = (code: string): string => CATALOG[code]?.message ?? "";
const failText = (r: CallErr): string =>
  textOf(r.code) || r.message || textOf(errorCodeOf(r)) || textOf(PAGE_ERROR.loadFailed);

type Res = { ok: true; data: unknown } | CallErr;

/** 書く口を呼ぶ。取り直しが要れば 1 回だけ取り直してから同じ体でやり直す。送っている間は 2 回目を送らない */
function useWriter() {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [stepUp, setStepUp] = useState(false);
  const [offline, setOffline] = useState<string | null>(null);
  const pending = useRef<(() => Promise<void>) | null>(null);
  const sending = useRef(false);
  // 口が取り直しを求めた後は、やめて押し直しても送らず取り直しの小窓から（前の送りを繰り返さない・K-820 の形に揃える PM の決め 2026-11-28）
  const needStepUp = useRef(false);

  const step = async (job: () => Promise<Res>, done: (r: Res) => Promise<void> | void, retried: boolean) => {
    if (!retried && needStepUp.current) {
      pending.current = () => send(job, done, true);
      setStepUp(true);
      return;
    }
    const r = await job();
    if (r.ok || r.kind !== "step_up") needStepUp.current = false;
    if (!r.ok && r.kind === "step_up" && !retried) {
      pending.current = () => send(job, done, true);
      needStepUp.current = true;
      setStepUp(true);
      return;
    }
    if (!r.ok && r.status === 401) {
      router.replace(`/ops/login?next=${encodeURIComponent(pathname)}` as Route);
      return;
    }
    await done(r);
  };
  const send = async (job: () => Promise<Res>, done: (r: Res) => Promise<void> | void, retried = false) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setOffline(null);
    try {
      await step(job, done, retried);
    } catch {
      setOffline(textOf(PAGE_ERROR.offline)); // 網が切れた（口に届かない）
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const node = (
    <StepUp
      open={stepUp}
      reason={STEP_UP_REASON}
      screenId="ops-skills"
      onDone={() => {
        setStepUp(false);
        const again = pending.current;
        pending.current = null;
        if (again) void again();
      }}
      onCancel={() => {
        setStepUp(false);
        pending.current = null; // やめた：何も送らない
      }}
    />
  );
  return { send, busy, offline, stepUpNode: node };
}

const num = (s: string): number => Number(s.trim());
/** 作る形の値 → 口の体（無料期間は今の版と違うときだけ） */
function bodyOf(f: PlanEditForm, planTrial: number): ProposalInput {
  return {
    price_monthly: num(f.price),
    member_limit: num(f.members),
    existing_policy: f.policy,
    ...(f.policy === "after_days" ? { notice_days: num(f.days) } : {}),
    new_from: f.newcomer === "date" && f.newFrom ? f.newFrom : null,
    ...(num(f.trial) !== planTrial ? { trial_days: num(f.trial) } : {}),
    reason: f.reason.trim(),
  };
}
/** 直すときは変えた欄だけ */
function changedOf(now: ProposalInput, before: ProposalInput): ProposalInput {
  const keys = new Set([...Object.keys(now), ...Object.keys(before)]) as Set<keyof ProposalInput>;
  return Object.fromEntries(
    [...keys].filter((k) => k in now && JSON.stringify(now[k]) !== JSON.stringify(before[k])).map((k) => [k, now[k]]),
  ) as ProposalInput;
}
const FIELD_OF: Record<string, keyof NonNullable<Parameters<typeof PlanEditPage>[0]["errors"]>> = {
  price_monthly: "price",
  member_limit: "members",
  trial_days: "trial",
  notice_days: "days",
  reason: "reason",
  new_from: "newFrom",
};
/** 422 が指した欄（口は detail.field か field で返す） */
function refusedFields(r: CallErr): Record<string, string> {
  const top = typeof r.body["field"] === "string" ? { [r.body["field"]]: "" } : {};
  return { ...top, ...r.fields };
}
/** 422 の項目ごとの理由 */
function fieldErrors(r: CallErr, f: PlanEditForm): Partial<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(refusedFields(r)).flatMap(([field, msg]) => {
      const k = FIELD_OF[field];
      if (!k) return [];
      if (k === "days" && num(f.days) < 30) return [[k, SHORT_NOTICE]];
      return [[k, msg || failText(r)]];
    }),
  );
}

const impactOf = (r: Read<PlanImpact> | undefined, plan: { price_monthly: number; name: string }): ImpactData | null =>
  r?.kind === "ok" ? impactView(r.data, plan) : null;

function formOf(plan: PlanOps | undefined, p: PlanProposal | null, places: number): PlanEditForm {
  const trial = plan?.trial_days ?? 0;
  if (!p)
    return {
      planName: plan?.name ?? "",
      fromVer: plan?.version ?? 1,
      toVer: (plan?.version ?? 1) + 1,
      proposer: "",
      places,
      now: { price: plan?.price_monthly ?? 0, members: plan?.member_limit ?? null, trial },
      price: String(plan?.price_monthly ?? ""),
      members: String(plan?.member_limit ?? ""),
      trial: String(trial),
      policy: "after_days",
      days: "90",
      newcomer: "now",
      newFrom: "",
      reason: "",
    };
  const nowPrice = p.before.price_monthly ?? plan?.price_monthly ?? 0;
  const nowMembers = p.before.member_limit ?? plan?.member_limit ?? null; // null は人数の上限なし
  return {
    planName: p.plan_name,
    fromVer: p.from_version,
    toVer: p.to_version,
    proposer: familyName(p.proposer.name),
    places,
    now: { price: nowPrice, members: nowMembers, trial },
    price: String(p.changes.price_monthly ?? nowPrice),
    members: String(p.changes.member_limit ?? nowMembers ?? ""),
    trial: String(p.changes.trial_days ?? trial),
    policy: p.existing_policy === "keep" ? "keep" : "after_days",
    days: String(p.notice_days ?? 90),
    newcomer: p.new_from ? "date" : "now",
    newFrom: p.new_from ?? "",
    reason: p.reason,
  };
}

/** 名前・人数の上限なし・上限の行・知らせる % を、口の形で全部（今ある案を直す時の比べに使う・K-2029） */
function extraOf(name: string, shape: PlanShapeForm, f: PlanEditForm): ProposalInput {
  return { name: name.trim(), member_limit: shape.membersNone ? null : num(f.members), ...shapeValues(shape) };
}

/** 作る形（新しい案・下書き・差し戻された案） */
function ProposalEdit({
  planKey,
  plan,
  plans,
  proposal,
  impact,
  open,
}: {
  planKey: string;
  plan: PlanOps | undefined;
  /** 今あるプラン（同じ名前を見る） */
  plans: readonly PlanOps[];
  proposal: PlanProposal | null;
  impact: Read<PlanImpact> | undefined;
  open: { count: number; first: string | null };
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const w = useWriter();
  const places = impact?.kind === "ok" ? impact.data.customers : (plan?.places ?? 0);
  const [initial] = useState(() => formOf(plan, proposal, places));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [dateField, setDateField] = useState(false);
  const planTrial = plan?.trial_days ?? 0;
  // 名前・上限と知らせ（K-2029）：最初の値は案がもう持つ値、無ければ今の版の値
  const planName = plan?.name ?? form.planName;
  const shapeNow = shapeNowOf(plan ?? {});
  const [initialName] = useState(() => proposal?.changes.name ?? planName);
  const [name, setName] = useState(initialName);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [initialShape] = useState(() => shapeFormOf(shapeNow, proposal?.changes ?? {}));
  const [shape, setShape] = useState(initialShape);
  const [shapeErr, setShapeErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlanShapeForm | null>(null);
  const [tried, setTried] = useState(false);

  const refuse = (r: CallErr) => {
    const fe = r.kind === "invalid" ? fieldErrors(r, form) : {};
    const refused = r.kind === "invalid" ? refusedFields(r) : {};
    const badName = "name" in refused;
    const badShape = "quotas" in refused || "notify_percent" in refused;
    setErrors(fe);
    setNameErr(badName ? NAME_TAKEN : null);
    setShapeErr(badShape ? SHAPE_REFUSED : null);
    setAlert(Object.keys(fe).length > 0 || badName || badShape ? null : failText(r));
  };
  const reread = async (id: string) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: PROPOSALS_KEY }),
      qc.invalidateQueries({ queryKey: PLANS_KEY }),
      qc.invalidateQueries({ queryKey: impactKey(id) }),
    ]);
  };
  /** 下書きにする（新しいなら作る・あれば変えた欄だけ直す）→ できた案の id */
  const save = (then: (id: string) => Promise<void> | void) => {
    setErrors({});
    setAlert(null);
    setShapeErr(null);
    const bad = nameError(name, plans, planKey);
    setNameErr(bad ?? null);
    if (bad) return; // 名前の誤り：送らない
    const base = bodyOf(form, planTrial);
    // 新しい案：変えた鍵だけを重ねる。人数の上限なしの間は、人数の欄の字を読まずに null
    const body: ProposalInput = {
      ...base,
      ...nameBody(name, planName),
      ...(shapeBody(shape, shapeNow) ?? {}),
      ...(shape.membersNone ? { member_limit: null } : {}),
    };
    const job = proposal
      ? () => {
          const diff = changedOf(
            { ...base, ...extraOf(name, shape, form) },
            { ...bodyOf(initial, planTrial), ...extraOf(initialName, initialShape, initial) },
          );
          return Object.keys(diff).length === 0
            ? Promise.resolve<Res>({ ok: true, data: proposal })
            : updateProposal(proposal.id, diff);
        }
      : () => createProposal({ plan_key: planKey, ...body });
    void w.send(job, async (r) => {
      if (!r.ok) return refuse(r);
      const id = (r.data as { id?: unknown } | null)?.id;
      await then(typeof id === "string" ? id : (proposal?.id ?? ""));
    });
  };
  const onSaveDraft = () =>
    save(async (id) => {
      await reread(id);
      if (!proposal) router.push(proposalPath(id) as Route);
    });
  const onSubmit = () =>
    save(async (id) => {
      const r = await submitProposal(id);
      if (!r.ok) return refuse(r);
      await reread(id);
      if (!proposal) router.push(proposalPath(id) as Route);
    });

  return (
    <>
      <PlanEditPage
        form={form}
        onChange={(patch) => {
          if (patch.newcomer === "date") setDateField(true);
          setForm((f) => ({ ...f, ...patch }));
        }}
        onSaveDraft={onSaveDraft}
        onSubmit={onSubmit}
        impact={proposal ? impactOf(impact, { price_monthly: num(form.price), name: form.planName }) : null}
        {...(proposal && impact?.kind !== "ok" ? { impactNote: IMPACT_FAILED } : {})}
        errors={
          shape.membersNone ? Object.fromEntries(Object.entries(errors).filter(([k]) => k !== "members")) : errors
        }
        alert={alert ?? w.offline}
        busy={w.busy}
        dateField={dateField}
        hrefs={plansHrefs(open.first)}
        extra={
          <PlanEditExtra
            name={name}
            now={planName}
            error={nameErr}
            onChange={(v) => {
              setName(v);
              setNameErr(null);
            }}
          >
            <PlanShapeCell
              summary={shapeSummary(shape)}
              error={shapeErr}
              onOpen={() => {
                setTried(false);
                setDraft(shape);
              }}
            />
          </PlanEditExtra>
        }
      />
      {draft ? (
        <PlanShapeDialog
          form={draft}
          now={shapeNow}
          errors={tried ? shapeErrors(draft) : { rows: {} }}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onDone={() => {
            if (hasShapeErrors(shapeErrors(draft))) return setTried(true);
            setShape(draft);
            setShapeErr(null);
            setDraft(null);
          }}
        />
      ) : null}
      {w.stepUpNode}
    </>
  );
}

/** 決める人の形（待っている・決めた・差し戻した案） */
function ProposalReview({
  me,
  plan,
  proposal: p,
  impact,
  open,
}: {
  me: string | null;
  plan: PlanOps | undefined;
  proposal: PlanProposal;
  impact: Read<PlanImpact> | undefined;
  open: { count: number; first: string | null };
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const w = useWriter();
  const data = impact?.kind === "ok" ? impact.data : null;
  const [notice, setNotice] = useState(() => defaultNotice(p, data));
  const [refused, setRefused] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const self = refused || (!p.can_decide && me !== null && p.proposer.member_id === me);
  const facts = reviewFacts(p, data, plan ?? {});

  const done = async (text: string) => {
    setFlash(text);
    await Promise.all([
      qc.invalidateQueries({ queryKey: PLANS_KEY }),
      qc.invalidateQueries({ queryKey: PROPOSALS_KEY }),
      qc.invalidateQueries({ queryKey: ["k991", "history"] }),
    ]);
    router.push(PLANS_PATH as Route);
  };
  const refuse = (r: CallErr) => {
    if (r.code === SELF_REFUSED) return setRefused(true);
    setAlert(failText(r));
  };
  // 新しいプランの案（K-1935）：顧客が居ないのでお知らせは出ない。口の欄は必須なので決まった字を送る
  const added = isAddProposal(p);
  const body = added ? ADD_NOTICE : notice;
  const onDecide = () => {
    setAlert(null);
    void w.send(
      () => decideProposal(p.id, body),
      async (r) => (r.ok ? done(DECIDED) : refuse(r)),
    );
  };
  const onReturn = () => {
    const why = reason.trim();
    if (!why) return;
    void w.send(
      () => returnProposal(p.id, why),
      async (r) => {
        setReturning(false);
        return r.ok ? done(RETURNED) : refuse(r);
      },
    );
  };

  return (
    <>
      <PlanReviewPage
        self={self}
        locked={!p.can_decide}
        {...(added ? { added: addFacts(p) } : {})}
        proposal={{
          title: reviewTitle(p),
          head: reviewHead(p, me),
          price: facts.price,
          members: facts.members,
          trial: facts.trial,
          existing: facts.existing,
          newcomer: facts.newcomer,
          reason: p.reason,
          steps: added ? addSteps(p) : decideSteps(p, data),
        }}
        impact={impactOf(impact, { price_monthly: p.changes.price_monthly ?? 0, name: p.plan_name })}
        {...(data ? {} : { impactNote: IMPACT_FAILED })}
        notice={notice}
        onNotice={setNotice}
        onDecide={onDecide}
        onReturn={() => setReturning(true)}
        busy={w.busy}
        alert={alert ?? w.offline}
        hrefs={plansHrefs(open.first)}
        proposals={open.count}
        moreRows={
          added ? [] : shapeChanges(p).map((c) => [c.label, <FromTo key={c.label} from={c.from} to={c.to} />] as const)
        }
      />
      <ReturnDialog
        open={returning}
        reason={reason}
        onReason={setReason}
        onClose={() => setReturning(false)}
        onReturn={onReturn}
        busy={w.busy}
      />
      {w.stepUpNode}
    </>
  );
}

/** 案の頁の題（いまの場所の終わり）。出せない間は null */
function crumbTitleOf(
  waiting: boolean,
  id: string | null,
  planKey: string | null,
  plans: Read<PlanOps[]> | undefined,
  proposals: Read<PlanProposal[]> | undefined,
): string | null {
  if (waiting || plans?.kind !== "ok") return null;
  const rowOf = (key: string | null) => plans.data.find((r) => r.plan_key === key);
  if (id === null) return proposalTitle(rowOf(planKey), null);
  if (proposals?.kind !== "ok") return null;
  const p = proposals.data.find((x) => x.id === id);
  return p ? proposalTitle(rowOf(p.plan_key), p) : null;
}

export function PlanProposalScreen({ id, plan: planKey }: { id: string | null; plan: string | null }) {
  const plans = useOpsPlans();
  const proposals = usePlanProposals(id !== null);
  const impact = usePlanImpact(id);
  const me = useMe(id !== null);
  const reads = [plans.data, id ? proposals.data : undefined, id ? impact.data : undefined];
  useRelogin(reads.some((r) => r?.kind === "login"));

  const waiting = plans.isPending || (id !== null && (proposals.isPending || impact.isPending || me.isPending));
  // 外枠のいまの場所（プラン › 題）：題は今の読みの答えから決める。待つ間・読めない・案が無い間は「プラン」だけ
  usePlanCrumbs(crumbTitleOf(waiting, id, planKey, plans.data, proposals.data));
  if (reads.some((r) => r?.kind === "login")) return null;
  // 答えを待つ間：頁の枠は出したまま、中身の所だけを棒にする（K-1576・K-2038）。プランの札は、決める頁（直せない案）にだけ在る
  if (waiting) {
    const known = proposals.data?.kind === "ok" ? proposals.data.data.find((x) => x.id === id) : undefined;
    const chips = id !== null && known?.can_edit !== true;
    return (
      <OpsLoading
        {...(chips ? { tools: <PlansChips on="proposal" hrefs={plansHrefs(id).chips ?? {}} count={null} /> } : {})}
      />
    );
  }
  const title = "プラン";
  const fallback = (res: Read<unknown> | undefined, retry: () => void): ReactNode =>
    res?.kind === "forbidden" ? (
      <PlansFallback title={title} kind="forbidden" />
    ) : (
      <PlansFallback title={title} kind="failed" retry={retry} />
    );
  if (plans.data?.kind !== "ok") return fallback(plans.data, () => void plans.refetch());
  const rows = plans.data.data;
  const open = openProposals(rows);

  if (id === null) {
    const row = rows.find((r) => r.plan_key === planKey);
    if (!row) return <PlansFallback title={title} kind="missing" />;
    return (
      <ProposalEdit
        key={row.plan_key}
        planKey={row.plan_key}
        plan={row}
        plans={rows}
        proposal={null}
        impact={undefined}
        open={open}
      />
    );
  }
  if (proposals.data?.kind !== "ok") return fallback(proposals.data, () => void proposals.refetch());
  const p = proposals.data.data.find((x) => x.id === id);
  if (!p) return <PlansFallback title={title} kind="missing" />;
  const row = rows.find((r) => r.plan_key === p.plan_key);
  if (p.can_edit)
    return (
      <ProposalEdit
        key={`${p.id}-${p.state}`}
        planKey={p.plan_key}
        plan={row}
        plans={rows}
        proposal={p}
        impact={impact.data}
        open={open}
      />
    );
  return (
    <ProposalReview
      key={`${p.id}-${p.state}`}
      me={me.data ?? null}
      plan={row}
      proposal={p}
      impact={impact.data}
      open={open}
    />
  );
}
