// 運営：プラン の下絵（K-2011）の仮の値。プランの並びは持たない（features/V2/plans-sample.ts の 1 つの見本を、置き場 plans-store.ts 越しに読む）。
//   ここに在るのは、案と記録の最初の値だけ。中身は本体の下絵（features/F12/ops2/views-plans.tsx の見本）と同じ話：
//   佐野がチームの値段を変える案を作り、高本が 1 度差し戻し、直した案が決める人を待っている
import {
  FILE_LIMITS,
  addQuotaRow,
  setFileLimit,
  setManaged,
  setQuotaRow,
  type PlanShapeForm,
} from "@/features/F12/ops2/plan-shape";
import { PLAN_DEFS } from "@/features/V2/plans-sample";
import {
  DECIDER,
  PROPOSER,
  addProposal,
  changeProposal,
  formOf,
  logRow,
  type LogRow,
  type MockProposal,
  type OpsPlansState,
} from "./shape";

const at = (day: string, time: string): string => `2026-${day}T${time}:00+09:00`;
const TEAM = PLAN_DEFS.find((d) => d.key === "team") ?? PLAN_DEFS[0];
const BUSINESS = PLAN_DEFS.find((d) => d.key === "business") ?? PLAN_DEFS[0];
const REASON = "チームの使われ方が増え、人数の上限に当たる会社が多いため。人数を 12 人まで広げ、値段を見直す";

/** チーム v1 → v2 の案（¥18,000・12 人まで・決める人を待っている） */
function teamWaiting(): MockProposal[] {
  if (!TEAM) return [];
  const { form, extra } = formOf(TEAM, undefined);
  return [
    changeProposal({
      d: TEAM,
      form: {
        ...form,
        price: "18000",
        members: "12",
        policy: "after_days",
        days: "90",
        newcomer: "date",
        newFrom: "2027-02-01",
        reason: REASON,
      },
      extra,
      state: "waiting",
      prev: undefined,
      id: "seed-team-v2",
      at: at("12-24", "16:40"),
    }),
  ];
}
/** ビジネスの下書き（¥45,000・AI の使用量の上限を 400 万に） */
function businessDraft(): MockProposal[] {
  if (!BUSINESS) return [];
  const { form, extra } = formOf(BUSINESS, undefined);
  return [
    changeProposal({
      d: BUSINESS,
      form: { ...form, price: "45000", reason: "AI の使用量の上限を広げ、そのぶん値段を見直す" },
      extra: { ...extra, shape: setQuotaRow(extra.shape, 0, { amount: "400" }) },
      state: "draft",
      prev: undefined,
      id: "seed-business-v2",
      at: at("12-26", "10:20"),
    }),
  ];
}
const MANAGED_SET: PlanShapeForm = setQuotaRow(
  setManaged(
    {
      membersNone: false,
      quotas: [
        { key: "", label: "議事録の数", amount: "50", unit: "件", note: "" },
        { key: "", label: "問い合わせ", amount: "", unit: "", note: "平日の昼に答える" },
      ],
      notify: "60",
    },
    true,
  ),
  0,
  { amount: "300" },
);
/** 小窓「上限と知らせ」の見本：運営が用意する API の上限・ファイルの上限 2 つ（K-2066）と、上限の行 2 つ（数で決める行・数を持たない行）と、知らせる % */
export const SHAPE_ROWS: PlanShapeForm = FILE_LIMITS.reduce((f, x, i) => {
  const next = setFileLimit(f, x, true);
  const at = next.quotas.findIndex((q) => q.key === x.key);
  return setQuotaRow(next, at, { amount: i === 0 ? "25" : "100" });
}, MANAGED_SET);
/** 同じ小窓で、上限を持たないプランの形（運営が用意する API もファイルも上限なし・上限の行 0・人数の上限を決めない・知らせる % は空） */
export const SHAPE_NONE: PlanShapeForm = { membersNone: true, quotas: [], notify: "" };
/** ビジネスの、上限の行と知らせる % を変える案（決める人を待っている） */
function businessShape(): MockProposal[] {
  if (!BUSINESS) return [];
  const { form, extra } = formOf(BUSINESS, undefined);
  const rows = addQuotaRow(extra.shape);
  const last = rows.quotas.length - 1;
  return [
    changeProposal({
      d: BUSINESS,
      form: { ...form, reason: "ファイルの量の上限を書き足し、使用量が 6 割で知らせる" },
      extra: {
        ...extra,
        shape: { ...setQuotaRow(rows, last, { label: "ファイルの量", amount: "50", unit: "GB" }), notify: "60" },
      },
      state: "waiting",
      prev: undefined,
      id: "seed-business-shape",
      at: at("12-28", "10:10"),
    }),
  ];
}

/** 新しいプラン「スタート」の案（本体の［プランを足す］の小窓の見本と同じ値） */
const START: MockProposal = addProposal(
  {
    name: "スタート",
    price_monthly: 8000,
    member_limit: 5,
    trial_days: 14,
    base_plan_key: TEAM?.key ?? "",
    reason: "無料とチームの間の、少人数向けのプランを足す",
  },
  TEAM?.name ?? "",
  "seed-start",
  at("12-26", "14:05"),
);

const TEAM_WAITING = teamWaiting();
const first = TEAM_WAITING[0];

const old = (id: string, day: string, time: string, plan: string, key: string): LogRow => ({
  id,
  at: at(day, time),
  actor_name: DECIDER.name,
  action: "plan.decide",
  plan_name: plan,
  plan_key: key,
  to_version: 1,
  reason: null,
  price: null,
  members: null,
});
/** 記録（新しい順）。本体の下絵の 5 行と同じ流れ */
const LOG: readonly LogRow[] = [
  ...(first
    ? [
        {
          ...logRow({ action: "plan.submit", m: first, actor: PROPOSER, at: at("12-24", "16:40") }),
          price: { from: 20000, to: 18000 },
          members: { from: 10, to: 12 },
        },
        {
          ...logRow({
            action: "plan.return",
            m: first,
            actor: DECIDER,
            at: at("12-24", "15:10"),
            reason: "上げ幅が大きい。人数の上限を広げるなら考える",
          }),
          price: null,
          members: null,
        },
        {
          ...logRow({ action: "plan.propose", m: first, actor: PROPOSER, at: at("12-24", "11:20") }),
          price: { from: 15000, to: 20000 },
          members: null,
        },
      ]
    : []),
  old("seed-log-business", "10-14", "09:30", "ビジネス", "business"),
  old("seed-log-first", "04-01", "10:00", "無料・チーム・ビジネス", ""),
];

/** 最初の状態：チームの案が 1 つ、決める人を待っている */
export const OPS_PLANS: OpsPlansState = { proposals: TEAM_WAITING, log: LOG, flash: null, focus: null };
/** ［プランを足す］で案を出した後：新しいプランの案が 1 つ待っている */
export const OPS_PLANS_ADDED: OpsPlansState = {
  ...OPS_PLANS,
  proposals: [START, ...TEAM_WAITING],
  log: [logRow({ action: "plan.add", m: START, actor: PROPOSER, at: START.p.created_at }), ...LOG],
};
/** ビジネスの案を下書きにした後（影響が出ている） */
export const OPS_PLANS_DRAFT: OpsPlansState = {
  ...OPS_PLANS,
  proposals: [...businessDraft(), ...TEAM_WAITING],
  focus: BUSINESS?.key ?? null,
};
/** 上限の行と知らせる % を変える案が、決める人を待っている（状態 shape-review の入口） */
export const OPS_PLANS_SHAPE: OpsPlansState = {
  ...OPS_PLANS,
  proposals: [...businessShape(), ...TEAM_WAITING],
};
