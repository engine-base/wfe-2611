// プランの形（K-2029）：上限の行と知らせる %・人数の上限なし・案で名前を変える・おすすめ。
//   口の値（listOpsPlans の 1 行・案の changes）→ 小窓の値 → 誤りの字 → 口の体（変えた鍵だけ）→ 決める頁・箱の字。
//   画面の外の純粋な関数（@/ を読まない・単体の試験 k2029-plan-shape.test.ts）。値の範囲は契約（05_flow/screen_api.d/K-988.py）と同じ字。
//   数・値・種類を決め打ちにしない：上限の行は運営が自由に決める（名前・数・単位・説明）。渡された値は書き換えない
import type { PlanValues } from "./plans-shape";

/** 上限の行 1 つ（口の値） */
export interface PlanQuota {
  key: string;
  label: string;
  amount: number | null;
  unit: string;
  note: string;
}
/** 小窓の 1 行（字のまま。足したばかりの行は key が ""） */
export interface QuotaRow {
  key: string;
  label: string;
  amount: string;
  unit: string;
  note: string;
}
export interface PlanShapeForm {
  membersNone: boolean;
  quotas: readonly QuotaRow[];
  notify: string;
}
export interface PlanShapeNow {
  member_limit: number | null;
  quotas: readonly PlanQuota[];
  notify_percent: number | null;
}
interface ShapeSource {
  member_limit?: number | null;
  quotas?: readonly PlanQuota[];
  notify_percent?: number | null;
}

export const QUOTA_MAX = 20;
export const QUOTA_LABEL_MAX = 40;
export const QUOTA_UNIT_MAX = 20;
export const QUOTA_NOTE_MAX = 200;
export const QUOTA_AMOUNT_MAX = 2_000_000_000;
export const NAME_MAX = 40;

const NUM = new Intl.NumberFormat("ja-JP");
const len = (s: string): number => [...s].length;
/** 半角の数字だけの整数（空・小数・負・全角は null） */
const intOf = (s: string): number | null => (/^\d{1,10}$/.test(s.trim()) ? Number(s.trim()) : null);

/** 今の版の形。欠けた鍵は「持たない」値 */
export function shapeNowOf(plan: ShapeSource): PlanShapeNow {
  return {
    member_limit: plan.member_limit ?? null,
    quotas: plan.quotas ?? [],
    notify_percent: plan.notify_percent ?? null,
  };
}

const rowOf = (q: PlanQuota): QuotaRow => ({
  key: q.key,
  label: q.label,
  amount: q.amount === null ? "" : String(q.amount),
  unit: q.unit,
  note: q.note,
});

/** 小窓の最初の値。案の changes に鍵が在ればその値、無ければ今の値 */
export function shapeFormOf(now: PlanShapeNow, changes: ShapeSource = {}): PlanShapeForm {
  const members = "member_limit" in changes ? changes.member_limit : now.member_limit;
  const quotas = changes.quotas ?? now.quotas;
  const notify = "notify_percent" in changes ? changes.notify_percent : now.notify_percent;
  return {
    membersNone: members === null,
    quotas: quotas.map(rowOf),
    notify: notify === null || notify === undefined ? "" : String(notify),
  };
}

export function addQuotaRow(f: PlanShapeForm): PlanShapeForm {
  if (f.quotas.length >= QUOTA_MAX) return { ...f, quotas: [...f.quotas] };
  return { ...f, quotas: [...f.quotas, { key: "", label: "", amount: "", unit: "", note: "" }] };
}
export function removeQuotaRow(f: PlanShapeForm, index: number): PlanShapeForm {
  return { ...f, quotas: f.quotas.filter((_, i) => i !== index) };
}
export function setQuotaRow(f: PlanShapeForm, index: number, patch: Partial<QuotaRow>): PlanShapeForm {
  return { ...f, quotas: f.quotas.map((q, i) => (i === index ? { ...q, ...patch } : q)) };
}

type RowField = "label" | "amount" | "unit" | "note";
export interface ShapeErrors {
  notify?: string;
  rows: Record<number, Partial<Record<RowField, string>>>;
}

const E_AMOUNT = "0 〜 2,000,000,000 の整数で入れてください（数で決めないなら空のまま）";
const E_NOTIFY = "1 〜 100 の整数で入れてください（決めないなら空のまま）";

/** 1 行の誤り（seen は前の行の名前） */
function rowErrors(q: QuotaRow, seen: readonly string[]): Partial<Record<RowField, string>> {
  const e: Partial<Record<RowField, string>> = {};
  const label = q.label.trim();
  if (label === "") e.label = "名前を入れてください";
  else if (len(label) > QUOTA_LABEL_MAX) e.label = `名前は ${QUOTA_LABEL_MAX} 字までです`;
  else if (seen.includes(label)) e.label = "同じ名前の行がもうあります";
  const amount = q.amount.trim();
  const n = intOf(amount);
  if (amount !== "" && (n === null || n > QUOTA_AMOUNT_MAX)) e.amount = E_AMOUNT;
  else if (amount === "" && q.note.trim() === "") e.amount = "数か説明のどちらかを入れてください";
  if (len(q.unit.trim()) > QUOTA_UNIT_MAX) e.unit = `単位は ${QUOTA_UNIT_MAX} 字までです`;
  if (len(q.note.trim()) > QUOTA_NOTE_MAX) e.note = `説明は ${QUOTA_NOTE_MAX} 字までです`;
  return e;
}

/** 小窓の誤りの字。無ければ { rows: {} } */
export function shapeErrors(f: PlanShapeForm): ShapeErrors {
  const rows: ShapeErrors["rows"] = {};
  f.quotas.forEach((q, i) => {
    const e = rowErrors(
      q,
      f.quotas.slice(0, i).map((x) => x.label.trim()),
    );
    if (Object.keys(e).length > 0) rows[i] = e;
  });
  const notify = f.notify.trim();
  const n = intOf(notify);
  const bad = notify !== "" && (n === null || n < 1 || n > 100);
  return bad ? { notify: E_NOTIFY, rows } : { rows };
}
export const hasShapeErrors = (e: ShapeErrors): boolean => e.notify !== undefined || Object.keys(e.rows).length > 0;

type QuotaBody = Omit<PlanQuota, "key"> | PlanQuota;
export interface ShapeBody {
  member_limit?: null;
  quotas?: QuotaBody[];
  notify_percent?: number | null;
}

const quotaBody = (q: QuotaRow): QuotaBody => {
  const amount = q.amount.trim();
  const rest = {
    label: q.label.trim(),
    amount: amount === "" ? null : Number(amount),
    unit: q.unit.trim(),
    note: q.note.trim(),
  };
  return q.key === "" ? rest : { key: q.key, ...rest };
};
const sameQuotas = (a: readonly QuotaBody[], b: readonly PlanQuota[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i]!;
    return (
      "key" in x &&
      x.key === y.key &&
      x.label === y.label &&
      x.amount === y.amount &&
      x.unit === y.unit &&
      x.note === y.note
    );
  });

/** 小窓の値 → 口の体（変えた鍵だけ）。誤りが在れば null・何も変えていなければ {} */
export function shapeBody(f: PlanShapeForm, now: PlanShapeNow): ShapeBody | null {
  if (hasShapeErrors(shapeErrors(f))) return null;
  const quotas = f.quotas.map(quotaBody);
  const notify = f.notify.trim() === "" ? null : Number(f.notify.trim());
  return {
    ...(f.membersNone && now.member_limit !== null ? { member_limit: null } : {}),
    ...(sameQuotas(quotas, now.quotas) ? {} : { quotas }),
    ...(notify === now.notify_percent ? {} : { notify_percent: notify }),
  };
}

/** 小窓の値を口の形で全部（今ある案を直す時、案がもう持つ値と比べて変えた鍵だけを送るため）。値は誤りが無い前提 */
export function shapeValues(f: PlanShapeForm): { quotas: QuotaBody[]; notify_percent: number | null } {
  return {
    quotas: f.quotas.map(quotaBody),
    notify_percent: f.notify.trim() === "" ? null : Number(f.notify.trim()),
  };
}

/** 上限の行の字：数（桁区切り）＋単位＋（説明）。数なしは説明 */
export const quotaText = (q: PlanQuota): string =>
  q.amount === null ? q.note : `${NUM.format(q.amount)}${q.unit ? ` ${q.unit}` : ""}${q.note ? `（${q.note}）` : ""}`;
export const notifyText = (p: number | null | undefined): string =>
  typeof p === "number" ? `${p}% で知らせる` : "決めていない";
/** 升の 1 行 */
export function shapeSummary(f: PlanShapeForm): string {
  const notify = f.notify.trim();
  return `上限の行 ${f.quotas.length} 行 ・ 人数 ${f.membersNone ? "上限なし" : "上の欄の値"} ・ 知らせ ${notify === "" ? "決めていない" : `${notify}%`}`;
}

export interface ShapeChange {
  label: string;
  from: string;
  to: string;
}
const membersText = (n: number | null | undefined): string => (typeof n === "number" ? `${n} 人まで` : "上限なし");
const quotasText = (list: readonly PlanQuota[] | undefined): string =>
  list && list.length > 0 ? list.map((q) => `${q.label} ${quotaText(q)}`).join("、") : "なし";

/** 決める頁の「変わること」に足す行：案の changes に鍵が在る物だけ、名前・人数（上限なしにする時だけ）・上限の行・知らせ の順 */
export function shapeChanges(p: { before: PlanValues; changes: PlanValues }): ShapeChange[] {
  const { before, changes } = p;
  const out: ShapeChange[] = [];
  if (changes.name !== undefined) out.push({ label: "名前", from: before.name ?? "", to: changes.name });
  if ("member_limit" in changes && changes.member_limit === null)
    out.push({ label: "人数", from: membersText(before.member_limit), to: "上限なし" });
  if (changes.quotas !== undefined)
    out.push({ label: "上限の行", from: quotasText(before.quotas), to: quotasText(changes.quotas) });
  if ("notify_percent" in changes)
    out.push({ label: "知らせ", from: notifyText(before.notify_percent), to: notifyText(changes.notify_percent) });
  return out;
}
export function shapeRows(p: { before: PlanValues; changes: PlanValues }): (readonly [string, string])[] {
  return shapeChanges(p).map((c) => [c.label, `${c.from} → ${c.to}`] as const);
}

/** 名前の欄の誤り（前後の空白を落として見る）。無ければ undefined */
export function nameError(
  name: string,
  plans: readonly { plan_key: string; name: string | null }[],
  key: string,
): string | undefined {
  const n = name.trim();
  if (n === "") return "名前を入れてください";
  if (len(n) > NAME_MAX) return `名前は ${NAME_MAX} 字までです`;
  if (plans.some((p) => p.plan_key !== key && p.name === n)) return "同じ名前のプランがもうあります";
  return undefined;
}
/** 今と違う時だけ、前後の空白を落とした名前を体に入れる */
export function nameBody(name: string, now: string): { name?: string } {
  const n = name.trim();
  return n === now ? {} : { name: n };
}

/** 箱の札（mark）か［おすすめにする］（act）か、どちらも出さないか */
export function recommendView(p: { recommended?: boolean; can_recommend?: boolean }): "mark" | "act" | null {
  if (p.recommended === true) return "mark";
  return p.can_recommend === true ? "act" : null;
}
export const recommendDone = (name: string): string =>
  `${name}をおすすめにしました。顧客の「支払い方法を登録する」と「プランを変える」に札が出ます`;
