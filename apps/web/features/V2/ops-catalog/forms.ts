// 運営：配るもの の下絵で、作る小窓・フックの小窓に入れた値を確かめて、表の行にする決まり（K-2011）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。作った物は下書きの行（版「v1（下書き）」）になり、「版を出す」で配る
import type { AbilityOut, CatalogAbility, PlanKey, PlanName } from "./abilities";
import type { CatalogHook, HookDraft, HookDraftErrors } from "./hooks";
import { hookUsing, planNamesOf } from "./shape";
import type { CatalogDuty, CatalogSkill, CatalogTemplate } from "./views";

/** 作れる 4 つの種類（フックとプランは別の小窓） */
export type CreateKind = "abilities" | "duties" | "templates" | "skills";

/** 作る小窓に入れてある値。種類ごとに使う欄だけを出す */
export interface CreateDraft {
  kind: CreateKind;
  name: string;
  /** スキル＝すること（1 行）／テンプレ＝使いみち／目標スキル＝何を決めるか（ひな形は使わない） */
  text: string;
  /** スキル＝手順の決まり（1 行に 1 つ）／ひな形＝使うスキルの名前／目標スキル＝業種（テンプレは使わない） */
  extra: string;
  /** スキルだけ：外に出るか */
  out: AbilityOut;
  /** スキルだけ：使うのに要るログイン情報の名前（要らなければ空） */
  login: string;
  plans: readonly PlanKey[];
}
export type CreateErrors = Partial<Record<"name" | "text" | "extra" | "plans", string>>;

/** 何も入れていない小窓（配るプランは全部に印） */
export function blankCreate(kind: CreateKind, defs: readonly PlanName[]): CreateDraft {
  return { kind, name: "", text: "", extra: "", out: "inside", login: "", plans: defs.map((d) => d.key) };
}

const lines = (text: string): string[] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");

/** 作る小窓の誤り。names＝同じ種類にもう在る名前 */
export function createErrors(d: CreateDraft, names: readonly string[]): CreateErrors {
  const name = d.name.trim();
  const needText = d.kind !== "duties";
  const needExtra = d.kind !== "templates";
  const extraMsg: Record<CreateKind, string> = {
    abilities: "手順を 1 行に 1 つ、1 つ以上書いてください",
    duties: "使うスキルを選んでください",
    templates: "",
    skills: "業種を入れてください",
  };
  return {
    ...(name === ""
      ? { name: "名前を入れてください" }
      : names.includes(name)
        ? { name: "同じ名前の物がもう在ります。別の名前にしてください" }
        : {}),
    ...(needText && d.text.trim() === "" ? { text: "入れてください" } : {}),
    ...(needExtra && lines(d.extra).length === 0 ? { extra: extraMsg[d.kind] } : {}),
    ...(d.plans.length === 0 ? { plans: "配るプランを 1 つ以上選んでください" } : {}),
  };
}

const DRAFT_VERSION = "v1（下書き）";

/** 作る小窓の値 → スキルの下書きの行 */
export function abilityOfCreate(d: CreateDraft, id: string, defs: readonly PlanName[], today: string): CatalogAbility {
  const login = d.login.trim();
  return {
    id,
    name: d.name.trim(),
    summary: d.text.trim(),
    version: DRAFT_VERSION,
    state: "draft",
    plans: d.plans,
    out: d.out,
    ...(login ? { login } : {}),
    using: 0,
    body: {
      what: d.text.trim(),
      steps: lines(d.extra),
      history: [{ k: DRAFT_VERSION, v: `まだ配っていない。${today} に作り始めた` }],
      sent: [
        { k: "配るプラン", v: `${planNamesOf(defs, d.plans)}（配る予定）` },
        { k: "使っているワークスペース", v: "0 か所" },
      ],
    },
  };
}

/** 作る小窓の値 → くり返すチケットのひな形の下書きの行 */
export const dutyOfCreate = (d: CreateDraft, id: string): CatalogDuty => ({
  id,
  name: d.name.trim(),
  ability: d.extra.trim(),
  version: DRAFT_VERSION,
  plans: d.plans,
  using: 0,
});

/** 作る小窓の値 → テンプレの下書きの行 */
export const templateOfCreate = (d: CreateDraft, id: string): CatalogTemplate => ({
  id,
  name: d.name.trim(),
  use: d.text.trim(),
  version: DRAFT_VERSION,
  plans: d.plans,
});

/** 作る小窓の値 → 目標スキルの下書きの行 */
export const skillOfCreate = (d: CreateDraft, id: string): CatalogSkill => ({
  id,
  name: d.name.trim(),
  industry: d.extra.trim(),
  decides: d.text.trim(),
  version: DRAFT_VERSION,
  plans: d.plans,
  using: 0,
});

// ---- フック ----

/** フックの小窓の誤り */
export function hookErrors(d: HookDraft): HookDraftErrors {
  return {
    ...(d.name.trim() === "" ? { name: "フックの名前を入れてください" } : {}),
    ...(d.scope !== "all" && d.target === ""
      ? { target: d.scope === "skill" ? "かけるスキルを選んでください" : "かけるワークスペースを選んでください" }
      : {}),
    ...(d.action === "quiet" && d.hours.trim() === "" ? { hours: "外に出さない時間を入れてください" } : {}),
    ...(d.message.trim() === "" ? { message: "止まった時にユーザーに出す文を入れてください" } : {}),
  };
}

/** かける先の名前（選ぶ欄の値 → 画面に出す名前）。全部なら無い */
function targetLabel(d: HookDraft): string | undefined {
  if (d.scope === "all") return undefined;
  const options = d.scope === "skill" ? d.skills : d.workspaces;
  return options.find((o) => o.value === d.target)?.label ?? d.target;
}

/** フックの小窓の値 → フックの行（足した物は「効いている」・直した物は元の状態のまま） */
export function hookOfDraft(
  d: HookDraft,
  id: string,
  before: CatalogHook | undefined,
  abilities: readonly CatalogAbility[],
  places: number,
): CatalogHook {
  const target = targetLabel(d);
  const state = before?.state ?? "on";
  const base = { scope: d.scope, state, ...(target ? { target } : {}) };
  return {
    id,
    name: d.name.trim(),
    action: d.action,
    ...base,
    using: hookUsing(base, abilities, places),
    message: d.message.trim(),
  };
}

/** フックの行 → 「直す」の小窓に入れてある値。choices＝選ぶ欄の中身（足す小窓と同じ） */
export function draftOfHook(h: CatalogHook, choices: Pick<HookDraft, "skills" | "workspaces" | "hours">): HookDraft {
  const options = h.scope === "skill" ? choices.skills : h.scope === "workspace" ? choices.workspaces : [];
  return {
    id: h.id,
    name: h.name,
    scope: h.scope,
    target: options.find((o) => o.label === h.target)?.value ?? "",
    skills: choices.skills,
    workspaces: choices.workspaces,
    action: h.action,
    hours: choices.hours,
    message: h.message,
  };
}
