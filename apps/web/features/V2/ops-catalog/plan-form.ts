// 運営：配るもの の「プランを足す」「直す」の小窓に入れた値を確かめて、プランの 1 行にする決まり（K-2011）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。
//   足す：名前・月の値段・上限（人数・くり返すチケット・自分で動く回数）・配るもの（元にするプランと同じ＝D-192.18）。直す：名前と月の値段だけ
import type { PlanDef } from "@/features/V2/plans-sample";

/** 小窓に入れてある値（数字の欄も、打ったままの字で持つ） */
export interface PlanDraft {
  /** 直しているプランの鍵（足す時は null） */
  key: string | null;
  name: string;
  /** 月の値段（税別・円）。数字だけ */
  price: string;
  /** 人数の上限（人） */
  people: string;
  /** くり返すチケットの上限。空なら上限なし */
  duties: string;
  /** 自分で動く回数の上限（1 日・回） */
  runs: string;
  /** 配るものを同じにする、元のプランの鍵 */
  base: string;
}
export type PlanDraftErrors = Partial<Record<"name" | "price" | "people" | "duties" | "runs", string>>;

/** 全角の数字と , と ¥ を外して、半角の数字だけの字に（数字でなければ null） */
function digits(text: string): string | null {
  const t = text.normalize("NFKC").replace(/[,，¥￥円\s]/g, "");
  return /^\d+$/.test(t) ? String(Number(t)) : null;
}

/** 3 桁ごとに , を入れた円の字（「¥15,000」） */
const yen = (n: string): string => `¥${n.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

/** 「プランを足す」の何も入れていない小窓（元にするプランは、いまのおすすめ。無ければ頭のプラン） */
export function blankPlanDraft(plans: readonly PlanDef[]): PlanDraft {
  const base = plans.find((p) => p.recommended) ?? plans[0];
  return { key: null, name: "", price: "", people: "", duties: "", runs: "", base: base?.key ?? "" };
}

/** プランの行 → 「直す」の小窓に入れてある値 */
export function draftOfPlan(p: PlanDef): PlanDraft {
  const num = (text: string): string => /\d[\d,]*/.exec(text)?.[0].replace(/,/g, "") ?? "";
  return {
    key: p.key,
    name: p.name,
    price: num(p.price),
    people: num(p.people),
    duties: num(p.duties),
    runs: num(p.runs),
    base: p.key,
  };
}

/** 小窓の誤り。直す時は名前と値段だけを見る */
export function planDraftErrors(d: PlanDraft, plans: readonly PlanDef[]): PlanDraftErrors {
  const name = d.name.trim();
  const taken = plans.some((p) => p.name === name && p.key !== d.key);
  const head: PlanDraftErrors = {
    ...(name === ""
      ? { name: "プランの名前を入れてください" }
      : taken
        ? { name: "同じ名前のプランがもう在ります" }
        : {}),
    ...(digits(d.price) === null ? { price: "月の値段を数字で入れてください（無料は 0）" } : {}),
  };
  if (d.key !== null) return head;
  const one = (text: string): boolean => {
    const n = digits(text);
    return n !== null && Number(n) >= 1;
  };
  return {
    ...head,
    ...(one(d.people) ? {} : { people: "人数の上限を 1 以上の数字で入れてください" }),
    ...(d.duties.trim() === "" || one(d.duties) ? {} : { duties: "1 以上の数字で入れてください（空なら上限なし）" }),
    ...(one(d.runs) ? {} : { runs: "1 日の回数を 1 以上の数字で入れてください" }),
  };
}

/** まだ使っていない機械の鍵（plan-1・plan-2…） */
function freshKey(plans: readonly PlanDef[]): string {
  let n = 1;
  while (plans.some((p) => p.key === `plan-${n}`)) n += 1;
  return `plan-${n}`;
}

/** 小窓の値を入れた後のプランの並び（誤りが無い値を渡す）。足す＝末尾に 1 行・直す＝その行の名前と値段だけ替わる */
export function plansWithDraft(d: PlanDraft, plans: readonly PlanDef[]): PlanDef[] {
  const name = d.name.trim();
  const price = yen(digits(d.price) ?? "0");
  if (d.key !== null) return plans.map((p) => (p.key === d.key ? { ...p, name, price } : p));
  const base = plans.find((p) => p.key === d.base);
  const duties = digits(d.duties);
  const added: PlanDef = {
    key: freshKey(plans),
    name,
    price,
    places: 0,
    people: `${digits(d.people) ?? "1"} 人まで`,
    abilities: base?.abilities ?? "0",
    duties: duties === null ? "上限なし" : `${duties} まで`,
    runs: `${digits(d.runs) ?? "1"} 回`,
    gives: base ? `${base.name} と同じ` : "まだ無い",
    recommended: false,
  };
  return [...plans, added];
}
