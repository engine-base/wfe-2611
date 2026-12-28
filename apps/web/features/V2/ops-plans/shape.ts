// 運営：プラン の下絵（K-2011）の、下見の 1 つの見本（features/V2/plans-sample.ts の PlanDef）⇄ 本体のプランの形（features/F12/ops2/plans-shape.ts）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   本体の画面の部品（PlansPage ほか）と本体の形の関数（planBox・reviewFacts・decideSteps・historyItem ほか）にそのまま渡せる形に当てはめる。
//   足した物（K-2029）：案で名前を変える・上限の行と知らせる %（種類は決め打ちにしない。本体と同じく案の changes・before に持つ）。
//   見本の llmLimit（features/V2/plans-sample.ts・支払いの画面の下絵と同じ値）は、上限の行 1 つの見本として出すだけ
import {
  planBox,
  yen,
  type PlanBoxView,
  type PlanHistoryRow,
  type PlanImpact,
  type PlanOps,
  type PlanPerson,
  type PlanProposal,
  type PlanValues,
} from "@/features/F12/ops2/plans-shape";
import { addChanges, isAddProposal, type PlanAddBody } from "@/features/F12/ops2/plan-add-shape";
import {
  nameBody,
  nameError,
  shapeBody,
  shapeFormOf,
  shapeNowOf,
  type PlanQuota,
  type PlanShapeForm,
  type PlanShapeNow,
} from "@/features/F12/ops2/plan-shape";
import type { PlanEditForm } from "@/features/F12/ops2/views-plans";
import type { PlanDef } from "@/features/V2/plans-sample";

/** 案の 1 つ：本体の案の形そのまま（名前・上限の行・知らせる % も p.changes・p.before に持つ） */
export interface MockProposal {
  p: PlanProposal;
}
/** 記録の 1 行：本体の記録の形に、絞り込みに使うプランの鍵を添えた物 */
export interface LogRow extends PlanHistoryRow {
  plan_key: string;
}
/** この画面が持つ物（プランの並びそのものは features/V2/plans-store.ts） */
export interface OpsPlansState {
  proposals: readonly MockProposal[];
  log: readonly LogRow[];
  /** 決めた・差し戻した後に一覧で 1 回だけ出す知らせ */
  flash: string | null;
  /** いま見ている案の id、または案を作るプランの鍵 */
  focus: string | null;
}

/** 案を作る人（「値段の案」ができる運営の人）と、決める人（「値段を決める」ができる別の運営の人） */
export const PROPOSER: PlanPerson = { member_id: "op-sano", name: "佐野 健" };
export const DECIDER: PlanPerson = { member_id: "op-takamoto", name: "高本 聖斗" };

/** 字の中の数字だけ（「¥15,000」→ 15000・「10 人まで」→ 10）。数字が無ければ 0 */
export const digits = (text: string): number => Number(text.replace(/[^\d]/g, "")) || 0;
export const versionOf = (d: PlanDef): number => d.version ?? 1;
export const trialOf = (d: PlanDef): number => d.trial ?? 0;
/** 見本の llmLimit を出す上限の行の鍵（下絵の中だけ） */
const LLM_KEY = "llm_monthly";
/** 人数の上限（字に数字が無ければ上限なし） */
export const membersOf = (d: PlanDef): number | null => (/\d/.test(d.people) ? digits(d.people) : null);
const peopleText = (n: number | null): string => (n === null ? "上限なし" : `${n} 人まで`);
/** 見本の 1 行の上限の行（llmLimit が在れば 1 行・無ければ 0 行） */
export const quotasOf = (d: PlanDef): PlanQuota[] =>
  d.llmLimit === undefined
    ? []
    : [{ key: LLM_KEY, label: "AI の使用量（月）", amount: d.llmLimit, unit: "万トークン相当", note: "" }];
/** 見本の 1 行の今の形（知らせる % は見本に無い＝決めていない） */
export const shapeNowOfDef = (d: PlanDef): PlanShapeNow =>
  shapeNowOf({ member_limit: membersOf(d), quotas: quotasOf(d), notify_percent: null });

const isOpen = (m: MockProposal): boolean => m.p.state === "draft" || m.p.state === "waiting";
/** 開いている案（下書き・待っている。新しいプランの案も含む） */
export const openProposals = (list: readonly MockProposal[]): MockProposal[] => list.filter(isOpen);
/** そのプランの、今あるプランを変える案（開いている物・差し戻された物） */
export const changeOf = (list: readonly MockProposal[], key: string, states: readonly string[]) =>
  list.find((m) => !isAddProposal(m.p) && m.p.plan_key === key && states.includes(m.p.state));

/** 見本の 1 行 → 本体の一覧の口の 1 行の形 */
export function planOps(d: PlanDef, list: readonly MockProposal[]): PlanOps {
  const open = changeOf(list, d.key, ["draft", "waiting"]);
  return {
    plan_key: d.key,
    name: d.name,
    version: versionOf(d),
    price_monthly: digits(d.price),
    member_limit: membersOf(d),
    facts: [
      { label: "人数", value: d.people },
      { label: "使えるもの", value: d.gives },
    ],
    places: d.places,
    trial_days: trialOf(d),
    quotas: quotasOf(d),
    notify_percent: null,
    recommended: d.recommended,
    can_recommend: !d.recommended,
    proposal: open
      ? {
          id: open.p.id,
          state: open.p.state,
          to_version: open.p.to_version,
          price_monthly: open.p.changes.price_monthly ?? digits(d.price),
          proposer_name: open.p.proposer.name,
        }
      : null,
  };
}
/** 見本の 1 行 → 本体の箱の値（本体の planBox をそのまま通す） */
export const boxOf = (d: PlanDef, list: readonly MockProposal[]): PlanBoxView & { key: string } => ({
  ...planBox(planOps(d, list)),
  key: d.key,
});

/** 足した物の値：名前（字のまま）と、小窓「上限と知らせ」の値 */
export interface EditExtra {
  name: string;
  shape: PlanShapeForm;
}
export type EditField = "price" | "members" | "trial" | "days" | "reason" | "newFrom";
export type EditErrors = Partial<Record<EditField | "name", string>>;

/** 案を作る形の最初の値（新しい案は今の値・下書きや差し戻された案はその値） */
export function formOf(d: PlanDef, m: MockProposal | undefined): { form: PlanEditForm; extra: EditExtra } {
  const now = { price: digits(d.price), members: digits(d.people), trial: trialOf(d) };
  const base = {
    planName: d.name,
    fromVer: versionOf(d),
    toVer: versionOf(d) + 1,
    places: d.places,
    now,
  };
  if (!m)
    return {
      form: {
        ...base,
        proposer: "",
        price: String(now.price),
        members: String(now.members),
        trial: String(now.trial),
        policy: "after_days",
        days: "90",
        newcomer: "now",
        newFrom: "",
        reason: "",
      },
      extra: { name: d.name, shape: shapeFormOf(shapeNowOfDef(d)) },
    };
  const p = m.p;
  return {
    form: {
      ...base,
      proposer: p.proposer.name.split(/\s+/)[0] ?? p.proposer.name,
      price: String(p.changes.price_monthly ?? now.price),
      members: String(p.changes.member_limit ?? now.members),
      trial: String(p.changes.trial_days ?? now.trial),
      policy: p.existing_policy === "keep" ? "keep" : "after_days",
      days: String(p.notice_days ?? 90),
      newcomer: p.new_from ? "date" : "now",
      newFrom: p.new_from ?? "",
      reason: p.reason,
    },
    extra: { name: p.changes.name ?? d.name, shape: shapeFormOf(shapeNowOfDef(d), p.changes) },
  };
}

/** 半角の数字だけの整数（空・小数・負・全角は null） */
const intOf = (s: string): number | null => (/^\d{1,9}$/.test(s.trim()) ? Number(s.trim()) : null);
/** 案の欄の誤り（無ければ空の箱）。値の範囲は本体の［プランを足す］と同じ */
export function editErrors(form: PlanEditForm, extra: EditExtra, plans: readonly PlanDef[], key: string): EditErrors {
  const e: EditErrors = {};
  const price = intOf(form.price);
  if (price === null || price > 10_000_000) e.price = "0 〜 10,000,000 の整数で入れてください";
  const members = intOf(form.members);
  if (!extra.shape.membersNone && (members === null || members < 1 || members > 10_000))
    e.members = "1 〜 10,000 の整数で入れてください";
  const trial = intOf(form.trial);
  if (trial === null || trial > 365) e.trial = "0 〜 365 の整数で入れてください";
  if (form.policy === "after_days") {
    const days = intOf(form.days);
    if (days === null) e.days = "日数を整数で入れてください";
    else if (days < 30) e.days = "30 日より短くはできません";
  }
  if (form.newcomer === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(form.newFrom)) e.newFrom = "日を選んでください";
  if (form.reason.trim() === "") e.reason = "理由を入れてください";
  // 名前の誤りの字は本体と同じ関数（同じ字を 2 か所に書かない）
  const name = nameError(
    extra.name,
    plans.map((p) => ({ plan_key: p.key, name: p.name })),
    key,
  );
  if (name) e.name = name;
  return e;
}

/** 小窓の値 → 案の changes に重ねる鍵（変えた物だけ）。足したばかりの行には、下絵の中だけの鍵を付ける */
function mockShape(shape: PlanShapeForm, now: PlanShapeNow): Pick<PlanValues, "quotas" | "notify_percent"> {
  const body = shapeBody(shape, now);
  if (!body) return {};
  return {
    ...(body.quotas ? { quotas: body.quotas.map((q, i) => ({ key: `row_${i + 1}`, ...q })) } : {}),
    ...("notify_percent" in body ? { notify_percent: body.notify_percent ?? null } : {}),
  };
}

/** 案を作る形の値 → 案（誤りが無い値を渡す）。prev が在ればその案を直した物 */
export function changeProposal(a: {
  d: PlanDef;
  form: PlanEditForm;
  extra: EditExtra;
  state: "draft" | "waiting";
  prev: MockProposal | undefined;
  id: string;
  at: string;
}): MockProposal {
  const { d, form, extra, prev } = a;
  const now = shapeNowOfDef(d);
  const before: PlanValues = {
    name: d.name,
    price_monthly: digits(d.price),
    member_limit: now.member_limit,
    trial_days: trialOf(d),
    quotas: [...now.quotas],
    notify_percent: now.notify_percent,
  };
  const trial = Number(form.trial.trim());
  return {
    p: {
      id: prev?.p.id ?? a.id,
      plan_key: d.key,
      plan_name: d.name,
      from_version: versionOf(d),
      to_version: versionOf(d) + 1,
      before,
      changes: {
        price_monthly: Number(form.price.trim()),
        member_limit: extra.shape.membersNone ? null : Number(form.members.trim()),
        ...(trial !== trialOf(d) ? { trial_days: trial } : {}),
        ...nameBody(extra.name, d.name),
        ...mockShape(extra.shape, now),
      },
      existing_policy: form.policy,
      notice_days: form.policy === "after_days" ? Number(form.days.trim()) : null,
      new_from: form.newcomer === "date" && form.newFrom ? form.newFrom : null,
      reason: form.reason.trim(),
      state: a.state,
      proposer: PROPOSER,
      decider: null,
      return_reason: null,
      created_at: prev?.p.created_at ?? a.at,
      submitted_at: a.state === "waiting" ? a.at : null,
      decided_at: null,
      can_edit: a.state === "draft",
      can_decide: a.state === "waiting",
    },
  };
}

/** ［プランを足す］の小窓の値 → 新しいプランの案（前の版が無い＝本体と同じ見分け方） */
export function addProposal(body: PlanAddBody, baseName: string, id: string, at: string): MockProposal {
  const changes = {
    price_monthly: body.price_monthly,
    member_limit: body.member_limit,
    trial_days: body.trial_days,
    base_plan_key: body.base_plan_key,
    base_plan_name: baseName,
    ...(body.quotas ? { quotas: body.quotas } : {}),
  };
  return {
    p: {
      id,
      plan_key: "",
      plan_name: body.name,
      from_version: null as unknown as number,
      to_version: 1,
      before: {},
      changes: changes as PlanValues,
      existing_policy: "keep",
      notice_days: null,
      new_from: null,
      reason: body.reason,
      state: "waiting",
      proposer: PROPOSER,
      decider: null,
      return_reason: null,
      created_at: at,
      submitted_at: at,
      decided_at: null,
      can_edit: false,
      can_decide: true,
    },
  };
}

/** お知らせから days 日たった日の月（YYYY-MM）。読めない時刻は null */
function monthAfter(iso: string, days: number): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const t = new Date(d.getTime() + days * 86_400_000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}
const WORKSPACES: readonly (readonly [string, string, number])[] = [
  ["ws-minato", "ミナト企画", 8],
  ["ws-engine-base", "ENGINE BASE", 5],
  ["ws-kitamura", "北村デザイン", 4],
  ["ws-haru", "ハル製作所", 6],
];
/** 影響（本体の影響の口の形）。会社の行は仮の 4 つまで・最後の 1 つは止めている会社 */
export function impactOf(d: PlanDef, m: MockProposal): PlanImpact {
  const p = m.p;
  const now = p.before.price_monthly ?? digits(d.price);
  const after = p.changes.price_monthly ?? now;
  const keep = p.existing_policy === "keep";
  const from = keep ? null : monthAfter(p.submitted_at ?? p.created_at, p.notice_days ?? 90);
  const shown = WORKSPACES.slice(0, Math.min(WORKSPACES.length, d.places));
  const stopped = shown.length === WORKSPACES.length ? 1 : 0;
  return {
    customers: d.places,
    stopped,
    monthly_revenue_diff: keep ? 0 : (after - now) * (d.places - stopped),
    immediate: false,
    existing_from: from,
    new_from: p.new_from,
    by_workspace: shown.map(([id, name, members], i) => ({
      workspace: { id, name },
      members,
      now_price: now,
      after_price: keep ? now : after,
      from_month: from,
      stopped: stopped === 1 && i === shown.length - 1,
    })),
  };
}

/** まだ使っていない新しいプランの鍵（plan_1・plan_2…） */
function newKey(plans: readonly PlanDef[]): string {
  const taken = new Set(plans.map((p) => p.key));
  let n = 1;
  while (taken.has(`plan_${n}`)) n += 1;
  return `plan_${n}`;
}

/** 案を決めた後のプランの並び（今あるプランは新しい版に・新しいプランは 1 行増える。おすすめの印は変えない） */
export function decided(plans: readonly PlanDef[], m: MockProposal): PlanDef[] {
  if (isAddProposal(m.p)) {
    const c = addChanges(m.p);
    const baseKey = (m.p.changes as Record<string, unknown>)["base_plan_key"];
    const base = plans.find((x) => x.key === baseKey) ?? plans[0];
    const added: PlanDef = {
      key: newKey(plans),
      name: m.p.plan_name,
      price: yen(c.price),
      places: 0,
      people: peopleText(c.members),
      abilities: base?.abilities ?? "",
      duties: base?.duties ?? "",
      runs: base?.runs ?? "",
      gives: base ? `${base.name}と同じ` : "",
      recommended: false,
      version: 1,
      trial: c.trial,
      // 上限の行を写さない案（quotas が空）は上限を持たない。写す案は元にするプランの値
      ...(m.p.changes.quotas !== undefined || base?.llmLimit === undefined ? {} : { llmLimit: base.llmLimit }),
    };
    return [...plans, added];
  }
  return plans.map((d) => (d.key === m.p.plan_key ? decidedDef(d, m.p.changes, m.p.to_version) : d));
}
/** 決めた後の見本の 1 行。見本が持てる上限は llmLimit の 1 つだけなので、上限の行のうちその鍵の数だけを写す（ほかの行と知らせる % は、下絵では決めた後に残らない） */
function decidedDef(d: PlanDef, c: PlanValues, version: number): PlanDef {
  const { llmLimit: kept, ...rest } = d;
  const amount = c.quotas?.find((q) => q.key === LLM_KEY)?.amount;
  const limit = c.quotas === undefined ? kept : typeof amount === "number" ? amount : undefined;
  return {
    ...rest,
    name: c.name ?? d.name,
    price: yen(c.price_monthly ?? digits(d.price)),
    people: "member_limit" in c ? peopleText(c.member_limit ?? null) : d.people,
    version,
    trial: c.trial_days ?? trialOf(d),
    ...(limit === undefined ? {} : { llmLimit: limit }),
  };
}

/** 記録の 1 行（本体の記録の形）。前の値と違う物だけ前後を持つ */
export function logRow(a: {
  action: string;
  m: MockProposal;
  actor: PlanPerson;
  at: string;
  reason?: string | null;
}): LogRow {
  const p = a.m.p;
  const add = isAddProposal(p);
  const price = p.changes.price_monthly;
  const members = p.changes.member_limit;
  return {
    id: `${p.id}-${a.action}-${a.at}`,
    at: a.at,
    actor_name: a.actor.name,
    action: a.action,
    plan_name: p.plan_name,
    plan_key: p.plan_key,
    to_version: p.to_version,
    reason: a.reason ?? null,
    price:
      price === undefined
        ? null
        : { from: add ? (null as unknown as number) : (p.before.price_monthly ?? price), to: price },
    members:
      members === undefined || members === null
        ? null
        : { from: add ? (null as unknown as number) : (p.before.member_limit ?? members), to: members },
  };
}
/** おすすめを替えた記録の 1 行（値段と人数は変わらない） */
export const recommendRow = (d: PlanDef, actor: PlanPerson, at: string): LogRow => ({
  id: `recommend-${d.key}-${at}`,
  at,
  actor_name: actor.name,
  action: "plan.recommend",
  plan_name: d.name,
  plan_key: d.key,
  to_version: versionOf(d),
  reason: null,
  price: null,
  members: null,
});

/** 案を入れ替える（同じ id が在れば替え、無ければ頭に足す） */
export const withProposal = (list: readonly MockProposal[], m: MockProposal): MockProposal[] =>
  list.some((x) => x.p.id === m.p.id) ? list.map((x) => (x.p.id === m.p.id ? m : x)) : [m, ...list];
