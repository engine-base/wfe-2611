// 運営：配るもの の下絵で、作る小窓・フックの小窓に入れた値を確かめて、表の行にする決まり（K-2011）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。作った物は下書きの行（版「v1（下書き）」）になり、「版を出す」で配る
import type { AbilityOut, CatalogAbility, PlanKey, PlanName } from "./abilities";
import type { CatalogHook, HookDraft, HookDraftErrors } from "./hooks";
import { hookUsing, planNamesOf } from "./shape";

/** 「スキルを作る」の小窓に入れてある値（フック・テンプレは別の小窓） */
export interface CreateDraft {
  name: string;
  /** すること（1 行）。目標の立て方の型なら、何を決めるか */
  text: string;
  /** 手順の決まり（1 行に 1 つ） */
  extra: string;
  /** 外に出るか */
  out: AbilityOut;
  /** 使うのに要るログイン情報の名前（要らなければ空） */
  login: string;
  plans: readonly PlanKey[];
  /** 付けるタグの id（いくつでも。目標の立て方の型なら「目標」を付ける） */
  tags: readonly string[];
  /** 使えるテンプレの id（いくつでも） */
  templates: readonly string[];
}
export type CreateErrors = Partial<Record<"name" | "text" | "extra" | "plans", string>>;

/** 何も入れていない小窓（配るプランは全部に印） */
export function blankCreate(defs: readonly PlanName[]): CreateDraft {
  return {
    name: "",
    text: "",
    extra: "",
    out: "inside",
    login: "",
    plans: defs.map((d) => d.key),
    tags: [],
    templates: [],
  };
}

const lines = (text: string): string[] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");

/** 作る小窓の誤り。names＝もう在るスキルの名前 */
export function createErrors(d: CreateDraft, names: readonly string[]): CreateErrors {
  const name = d.name.trim();
  return {
    ...(name === ""
      ? { name: "名前を入れてください" }
      : names.includes(name)
        ? { name: "同じ名前の物がもう在ります。別の名前にしてください" }
        : {}),
    ...(d.text.trim() === "" ? { text: "入れてください" } : {}),
    ...(lines(d.extra).length === 0 ? { extra: "手順を 1 行に 1 つ、1 つ以上書いてください" } : {}),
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
    tags: d.tags,
    templates: d.templates,
    body: {
      what: d.text.trim(),
      steps: lines(d.extra),
      checks: [],
      done: "",
      history: [{ k: DRAFT_VERSION, v: `まだ配っていない。${today} に作り始めた` }],
      sent: [
        { k: "配るプラン", v: `${planNamesOf(defs, d.plans)}（配る予定）` },
        { k: "使っているワークスペース", v: "0 か所" },
      ],
    },
  };
}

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

/** フックの小窓の値 → フックの下書きの行（足しただけでは効かない：状態「下書き」・版「v1（下書き）」・かかっている数 0。
 *  止める訳と条件を開いた中身で書き、「v1 をかける」で効く。スキルを作る時と同じ順） */
export function hookOfDraft(
  d: HookDraft,
  id: string,
  abilities: readonly CatalogAbility[],
  places: number,
  today: string,
): CatalogHook {
  const target = targetLabel(d);
  const base = { scope: d.scope, state: "draft" as const, ...(target ? { target } : {}) };
  return {
    id,
    name: d.name.trim(),
    action: d.action,
    ...base,
    using: hookUsing(base, abilities, places),
    message: d.message.trim(),
    version: DRAFT_VERSION,
    why: "",
    cond: d.action === "quiet" ? `${d.hours.trim()} の間` : "",
    history: [{ k: DRAFT_VERSION, v: `まだかけていない。${today} に作り始めた` }],
  };
}
