"use client";
// 運営：プラン の下絵の入れ物（K-2011・決める人 2026-12-27「今の本体の運営画面には、もともとプランを作る所が作ってある」）。
//   本体のプランの画面（/ops/plans・features/F12/ops2 の PlansPage・PlanAddDialog・PlanEditPage・PlanReviewPage・PlanLogPage）を
//   そのまま描き、押した結果を持つだけ（口は呼ばない）。本体と同じく頁が分かれている：
//   いまのプラン →［プランを足す］→ 小窓 →「案として出す」→ 箱「新しいプランの案」→「案を見る」→ 決める → 一覧に増える
//   いまのプラン →［変える案を作る］→ 値段・人数・無料期間・名前・上限と知らせを変える →「決める人に回す」→ 決める → 箱の値が替わる
//   足した物：箱の札「おすすめ」と「おすすめにする」（1 つだけ）・名前を変える欄・升と小窓「上限と知らせ」（上限の行と知らせる %・K-2029）。
//   プランの並びは features/V2/plans-store.ts（支払いの画面の下絵と同じ置き場）に書くので、ここで足した・変えた・おすすめにしたプランがそのまま支払いの画面に出る。
//   頁を移っても案と記録が残るよう、案と記録も下見の間だけの置き場（store.ts）に書く。状態 key ごとの入口（?state=…）は、頁の種類と、置き場が空の時の見本の値
import { useEffect, useState, type ReactNode } from "react";
import {
  addBody,
  addBox,
  addErrors,
  emptyAddForm,
  isAddProposal,
  waitingAdds,
  type PlanAddField,
  type PlanAddForm,
} from "@/features/F12/ops2/plan-add-shape";
import { recommendDone, recommendView } from "@/features/F12/ops2/plan-shape";
import { PlanAddDialog } from "@/features/F12/ops2/views-add";
import { PlansPage, type PlanBox, type PlansHrefs } from "@/features/F12/ops2/views-plans";
import type { PlanDef } from "@/features/V2/plans-sample";
import type { V2FrameIo } from "@/features/V2/types";
import { usePlans } from "@/features/V2/plans-store";
import { WRITE_FAILED, viewHref, type OpsPlansCtx, type OpsPlansView } from "./ctx";
import { LogFlow, McpFlow } from "./log-flow";
import { EditFlow, ReviewFlow } from "./proposal-flow";
import {
  DECIDER,
  PROPOSER,
  addProposal,
  boxOf,
  changeOf,
  logRow,
  openProposals,
  planOps,
  recommendRow,
  type MockProposal,
  type OpsPlansState,
} from "./shape";
import { SHAPE_NONE, SHAPE_ROWS } from "./sample";
import { useOpsPlansStore } from "./store";
import { RecommendAct, RecommendConfirm, RecommendMark } from "./views";

export interface OpsPlansFlowProps {
  /** 頁の種類（状態の入口ごと） */
  view: OpsPlansView;
  /** 置き場が空の時の、案と記録の最初の値 */
  seed: OpsPlansState;
  /** 開いた時に置き場を消して、見本の値に戻す（状態 reset の入口） */
  reset?: boolean;
  /** 下見の枠への口（中の頁のパンくず「プラン › その頁の題」）。渡さなければパンくずは「プラン」のまま */
  io?: V2FrameIo | undefined;
}

const ADDED = "新しいプランの案を出しました。「値段を決める」ができる別の人が決めると増えます";
const NAME_TAKEN = "同じ名前のプランか、決める人を待っている同じ名前の案がもうあります。名前を変えてください";
const RESET_DONE = "見本の値に戻しました（この下絵で足した・変えたプランと案を消しました）";

/** 開いている案の最初の 1 つの頁（新しいプランの案・待っている案・下書き） */
function openView(m: MockProposal | undefined): OpsPlansView | null {
  if (!m) return null;
  if (isAddProposal(m.p)) return "add-review";
  return m.p.state === "waiting" ? "review" : "edit";
}

/** 本体の部品に渡す行き先：プランの見方の札。プランは「配るもの」の外（左のメニューの独立した項目）なので、頭の「配るものの中」の行き先は出さない（決める人 2026-12-27） */
function hrefsOf(first: OpsPlansView | null): PlansHrefs {
  return {
    nav: null,
    chips: {
      now: viewHref("now"),
      log: viewHref("log"),
      mcp: viewHref("mcp"),
      ...(first ? { proposal: viewHref(first) } : {}),
    },
  };
}

/** 案を作る頁で変えるプランと、直す案。見ている先（focus）がプランの鍵ならそのプラン、無ければ下書きの案のプラン、それも無ければ開いている案の無い有料のプラン */
function editTarget(ctx: OpsPlansCtx): { d: PlanDef; prev: MockProposal | undefined } | null {
  const list = ctx.state.proposals;
  const draft = list.find((m) => !isAddProposal(m.p) && m.p.state === "draft");
  const d =
    ctx.plans.find((p) => p.key === ctx.state.focus) ??
    ctx.plans.find((p) => p.key === draft?.p.plan_key) ??
    ctx.plans.find((p) => p.price !== "¥0" && !changeOf(list, p.key, ["draft", "waiting"])) ??
    ctx.plans[0];
  return d ? { d, prev: changeOf(list, d.key, ["draft", "returned"]) } : null;
}

/** 案を決める頁で見る案。見ている先（focus）の案が待っていればそれ、無ければ待っている最初の案、それも無ければ見本の案（押せない形） */
function reviewTarget(
  ctx: OpsPlansCtx,
  seed: OpsPlansState,
  add: boolean,
): { m: MockProposal; locked: boolean } | null {
  const fits = (m: MockProposal): boolean => isAddProposal(m.p) === add && m.p.state === "waiting";
  const live = ctx.state.proposals.find((m) => m.p.id === ctx.state.focus && fits(m)) ?? ctx.state.proposals.find(fits);
  if (live) return { m: live, locked: false };
  const sample = seed.proposals.find(fits);
  return sample ? { m: sample, locked: true } : null;
}

interface NowFlowProps {
  ctx: OpsPlansCtx;
  start: OpsPlansView;
  /** 頁を移ってきた時の知らせ（決めました・差し戻しました・見本に戻しました） */
  flash: string | null;
}

/** いまのプラン：箱の一覧・［プランを足す］の小窓・「おすすめにする」の確かめ */
function NowFlow({ ctx, start, flash }: NowFlowProps): ReactNode {
  const { plans, state } = ctx;
  const [status, setStatus] = useState<string | null>(null);
  const [form, setForm] = useState<PlanAddForm | null>(() =>
    start === "add"
      ? emptyAddForm(plans[0]?.key ?? "")
      : start === "add-none"
        ? { ...emptyAddForm(plans[0]?.key ?? ""), membersNone: true, noQuotas: true }
        : null,
  );
  const [tried, setTried] = useState<boolean>(false);
  const [target, setTarget] = useState<string | null>(() =>
    start === "recommend" ? ([...plans].reverse().find((p) => !p.recommended)?.key ?? null) : null,
  );

  const waiting = waitingAdds(state.proposals.map((m) => m.p));
  const taken = (name: string): boolean =>
    plans.some((p) => p.name === name) || waiting.some((p) => p.plan_name === name);
  const errors: Partial<Record<PlanAddField, string>> =
    form && tried ? { ...addErrors(form), ...(taken(form.name.trim()) ? { name: NAME_TAKEN } : {}) } : {};

  const submitAdd = (): void => {
    if (!form) return;
    setTried(true);
    const body = addBody(form);
    if (!body || taken(body.name)) return;
    const at = new Date().toISOString();
    const base = plans.find((p) => p.key === body.base_plan_key);
    const m = addProposal(body, base?.name ?? "", `p-${Date.now()}`, at);
    const ok = ctx.save({
      ...state,
      proposals: [m, ...state.proposals],
      log: [logRow({ action: "plan.add", m, actor: PROPOSER, at }), ...state.log],
    });
    setForm(null);
    setStatus(ok ? ADDED : `${ADDED}。${WRITE_FAILED}`);
  };
  const propose = (key: string): void => {
    const open = changeOf(state.proposals, key, ["waiting"]);
    const fail = ctx.go({ ...state, focus: open ? open.p.id : key }, open ? "review" : "edit");
    if (fail) setStatus(fail);
  };
  const picked = plans.find((p) => p.key === target);
  const recommend = (): void => {
    if (!picked) return;
    const at = new Date().toISOString();
    const ok = ctx.savePlans(plans.map((p) => ({ ...p, recommended: p.key === picked.key })));
    ctx.save({ ...state, log: [recommendRow(picked, DECIDER, at), ...state.log] });
    setTarget(null);
    setStatus(ok ? recommendDone(picked.name) : `${picked.name}をおすすめにしました。${WRITE_FAILED}`);
  };

  // 札とボタンは本体と同じ決め方（口の答えの印 recommended・can_recommend）
  const boxes: PlanBox[] = plans.map((d) => {
    const view = recommendView(planOps(d, state.proposals));
    return {
      ...boxOf(d, state.proposals),
      ...(view === "mark" ? { mark: <RecommendMark /> } : {}),
      ...(view === "act" ? { acts: <RecommendAct name={d.name} onClick={() => setTarget(d.key)} /> } : {}),
    };
  });
  return (
    <>
      <PlansPage
        plans={boxes}
        onPropose={propose}
        hrefs={ctx.hrefs}
        proposals={ctx.open}
        status={status ?? flash}
        onAdd={() => {
          setTried(false);
          setForm(emptyAddForm(plans[0]?.key ?? ""));
        }}
        adds={waiting.map((p) => ({ ...addBox(p), href: viewHref("add-review") }))}
      />
      {form ? (
        <PlanAddDialog
          form={form}
          onChange={setForm}
          errors={errors}
          bases={plans.map((p) => ({ value: p.key, label: p.name }))}
          onClose={() => setForm(null)}
          onSubmit={submitAdd}
        />
      ) : null}
      {picked ? (
        <RecommendConfirm
          name={picked.name}
          now={plans.find((p) => p.recommended)?.name ?? null}
          onClose={() => setTarget(null)}
          onConfirm={recommend}
        />
      ) : null}
    </>
  );
}

export function OpsPlansFlow({ view, seed, reset = false, io }: OpsPlansFlowProps): ReactNode {
  const plansStore = usePlans();
  const store = useOpsPlansStore(seed);
  const [flash, setFlash] = useState<string | null>(null);

  const resetPlans = plansStore.reset;
  const resetState = store.reset;
  useEffect(() => {
    if (!reset) return;
    resetPlans();
    resetState();
    setFlash(RESET_DONE);
  }, [reset, resetPlans, resetState]);

  // 頁を移ってきた時の知らせは 1 回だけ出す（読んだら置き場から消す）
  const { state, ready, save } = store;
  useEffect(() => {
    if (!ready || state.flash === null) return;
    setFlash(state.flash);
    save({ ...state, flash: null });
  }, [ready, state, save]);

  const opens = openProposals(state.proposals);
  const ctx: OpsPlansCtx = {
    plans: plansStore.plans,
    savePlans: plansStore.save,
    state,
    save,
    go: (next, to) => {
      if (!save(next)) return WRITE_FAILED;
      window.location.assign(viewHref(to));
      return null;
    },
    hrefs: hrefsOf(openView(opens[0])),
    open: opens.length,
    io,
  };
  // 置き場を読み終えたら、欄の最初の値を作り直す（案を作る頁・決める頁は、最初の値を 1 回だけ読むため）
  const stamp = ready ? "stored" : "sample";

  if (view === "log") return <LogFlow ctx={ctx} />;
  if (view === "mcp") return <McpFlow ctx={ctx} />;
  if (view === "edit" || view === "shape" || view === "shape-none") {
    const t = editTarget(ctx);
    const dialog = view === "shape" ? SHAPE_ROWS : view === "shape-none" ? SHAPE_NONE : undefined;
    if (t) return <EditFlow key={`${stamp}-${t.d.key}`} ctx={ctx} d={t.d} prev={t.prev} dialog={dialog} />;
  }
  if (
    view === "review" ||
    view === "review-self" ||
    view === "return" ||
    view === "add-review" ||
    view === "shape-review"
  ) {
    const t = reviewTarget(ctx, seed, view === "add-review");
    if (t)
      return (
        <ReviewFlow
          key={`${stamp}-${t.m.p.id}`}
          ctx={ctx}
          m={t.m}
          d={ctx.plans.find((p) => p.key === t.m.p.plan_key)}
          self={view === "review-self"}
          locked={t.locked}
          returning={view === "return"}
        />
      );
  }
  return <NowFlow key={stamp} ctx={ctx} start={view} flash={flash} />;
}
