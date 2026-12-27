// 運営：配るもの の下絵で、「自分のAI と話して作る」の下書きと、フックの小窓に入れた値を、表の行にする決まり（K-2011）。
//   値を受けて新しい値を返すだけ（画面も置き場も持たない）。作った物は下書きの行（版「v1（下書き）」）になり、「版を出す」で配る。
//   「スキルを作る」の小窓は無い（決める人 2026-12-27）：下書きの行を先に作り、スキルのフォルダの形（skill-folder-view.tsx）で開いて、その中で作る
import type { AbilityBody, AbilityOut, CatalogAbility, PlanKey, PlanName } from "./abilities";
import type { CatalogHook, HookDraft, HookDraftErrors } from "./hooks";
import { hookUsing, planNamesOf } from "./shape";
import { EMPTY_FOLDER, freeName, type SkillFolder } from "./skill-folder";

const DRAFT_VERSION = "v1（下書き）";

/** 自分のAI が書く下書きの見本（「下書きを書いてもらう」で、開いている下書きに入る中身） */
export interface TalkSample {
  name: string;
  summary: string;
  out: AbilityOut;
  body: Pick<AbilityBody, "what" | "steps" | "checks" | "done">;
  folder: Pick<SkillFolder, "slug" | "description" | "refs" | "scripts" | "tries">;
}

/** 「自分のAI と話して作る」を押した時にできる、空の下書きの行（スキルのフォルダの形で開き、帯で自分のAI に頼む） */
export function abilityOfTalk(id: string, name: string, defs: readonly PlanName[], today: string): CatalogAbility {
  const plans: readonly PlanKey[] = defs.map((d) => d.key);
  return {
    id,
    name,
    summary: "",
    version: DRAFT_VERSION,
    state: "draft",
    plans,
    out: "inside",
    using: 0,
    tags: [],
    templates: [],
    folder: { ...EMPTY_FOLDER, talk: { ask: "", done: false } },
    body: {
      what: "",
      steps: [],
      checks: [],
      done: "",
      history: [{ k: DRAFT_VERSION, v: `まだ配っていない。${today} に、自分のAI と話して作り始めた` }],
      sent: [
        { k: "配るプラン", v: `${planNamesOf(defs, plans)}（配る予定）` },
        { k: "使っているワークスペース", v: "0 か所" },
      ],
    },
  };
}

/** 自分のAI が下書きを書いた後の行：名前・すること・SKILL.md・ほかのファイル・頼み方の例が入る（まだ試していない）。taken＝ほかのスキルの名前 */
export function draftedAbility(a: CatalogAbility, s: TalkSample, taken: readonly string[]): CatalogAbility {
  return {
    ...a,
    name: freeName(s.name, taken),
    summary: s.summary,
    out: s.out,
    folder: { ...s.folder, tried: false, talk: { ask: a.folder.talk?.ask ?? "", done: true } },
    body: { ...a.body, ...s.body },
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
