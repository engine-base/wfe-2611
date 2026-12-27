// 運営：配るもの の下絵で、押した結果の行を作る決まり（K-2011）。値を受けて新しい値を返すだけ（画面も置き場も持たない・元の値は変えない）。
//   版を配る：スキルは「v6 ・ 12/20」→「v7 ・ 12/27」・下書きは今の版のまま配る・止まっていた物は配ると動く。テンプレは版ごとに中身を持つ（template.ts）。
//   その場で直す：開いた中身で題名・項目・本文を直すと、次の版の下書きになる（いまの版は配ったまま。まだ配っていない下書きの行は、その下書きを直す）。
//   止める：配るのを止める（行は残る）。フック：かかっているワークスペースの数は、かける先から数える
import type { AbilityBody, AbilityState, CatalogAbility, PlanKey, PlanName } from "./abilities";
import type { CatalogHook } from "./hooks";
import type { SkillFolder } from "./skill-folder";
import type { ReleaseDraft } from "./views";

/** 外に出るスキルの版を配る時に、確かめの小窓に足す注意の 1 行 */
export const OUTWARD_CAUTION = "外に出るスキルです。新しい版でも、実行の前に人の承認を挟みます。";

/** 版の字（「v6 ・ 12/20」「v3」「v1（下書き）」）の番号。読めなければ 0 */
export const versionNo = (version: string): number => Number(/v(\d+)/.exec(version)?.[1] ?? "0");

/** 鍵の並び →「無料・チーム・ビジネス」の形の字（名前は「プラン」の画面で決めたとおり） */
export const planNamesOf = (defs: readonly PlanName[], keys: readonly PlanKey[]): string =>
  keys.map((k) => defs.find((d) => d.key === k)?.name ?? k).join("・");

/** まだ配っていない行か（版の字が「（下書き）」で終わる） */
export const isDraftVersion = (version: string): boolean => version.endsWith("（下書き）");

/** 鍵を 1 つ外した写し（元の値は変えない） */
function without<T extends object, K extends keyof T>(o: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)) as Omit<T, K>;
}

/** スキルの版を配る確かめの中身。アップロードした新しい版の下書き（pending）が在れば、その版を配る */
export function abilityRelease(a: CatalogAbility, defs: readonly PlanName[]): ReleaseDraft {
  const first = a.state === "draft";
  return {
    name: a.name,
    from: first ? "" : `v${versionNo(a.version)}`,
    to: a.pending ?? `v${first ? Math.max(versionNo(a.version), 1) : versionNo(a.version) + 1}`,
    to_plans: planNamesOf(defs, a.plans),
    using: a.using,
    ...(a.out === "approval" ? { outward: OUTWARD_CAUTION } : {}),
    ...(a.folder.tries.length > 0 && !a.folder.tried ? { untried: true } : {}),
  };
}

/** 版を配った後のスキルの行：版が上がり、状態は「配っている」・下書きの印は消え、版の履歴の頭に 1 行足す */
export function releasedAbility(a: CatalogAbility, to: string, today: string): CatalogAbility {
  const rest = without(a, "pending");
  const body = without(a.body, "broken");
  const why: Record<AbilityState, string> = {
    live: "新しい版を配った",
    broken: "止まっていた所を直して配った。止まっていたチケットは続きから進む",
    draft: "最初に配った",
    stopped: "作り直して、もう一度配った",
  };
  const version = `${to} ・ ${today}`;
  const history = body.history.filter((h) => !isDraftVersion(h.k));
  return {
    ...rest,
    version,
    state: "live",
    body: { ...body, history: [{ k: version, v: why[a.state] }, ...history] },
  };
}

/** 止めた後のスキルの行：状態は「止めた」・使っているワークスペースは 0・版の履歴の頭に 1 行足す */
export function stoppedAbility(a: CatalogAbility, today: string): CatalogAbility {
  const rest = without(a, "pending");
  const body = without(a.body, "broken");
  return {
    ...rest,
    version: `v${versionNo(a.version)} ・ ${today} に止めた`,
    state: "stopped",
    using: 0,
    body: { ...body, history: [{ k: `${today} に止めた`, v: "運営が配るのを止めた" }, ...body.history] },
  };
}

/** フックがかかっているワークスペースの数：止めた・下書き＝0・全部＝全部のワークスペース・ワークスペースごと＝1・スキルごと＝そのスキルを使っている数 */
export function hookUsing(
  h: Pick<CatalogHook, "scope" | "state" | "target">,
  abilities: readonly CatalogAbility[],
  places: number,
): number {
  if (h.state !== "on") return 0;
  if (h.scope === "all") return places;
  if (h.scope === "workspace") return 1;
  return abilities.find((a) => a.name === h.target)?.using ?? 0;
}

// ---- 開いた中身で、その場で直す ----

/** スキルの直した所（直した欄だけを持つ）。login は空の字で「要らない」。templates＝使えるテンプレ（スキルが実行の時に読む物が替わるので、付け外しも次の版の下書きになる）。タグの付け外しは版を作らないので、ここには入れない（taggedAbility） */
export type AbilityPatch = Partial<Pick<CatalogAbility, "name" | "summary" | "plans" | "out" | "templates">> & {
  login?: string;
  body?: Partial<Pick<AbilityBody, "what" | "steps" | "checks" | "done" | "goal">>;
  /** スキルのフォルダの直した所（SKILL.md の name・description、references/ のファイル、自分のAI に頼む事） */
  folder?: Partial<Pick<SkillFolder, "slug" | "description" | "refs" | "talk">>;
};

/** タグを付け外しした後のスキルの行。タグは運営が一覧を分けるための物で、配る中身ではないので、版は変わらない（下書きにもならない） */
export const taggedAbility = (a: CatalogAbility, tags: readonly string[]): CatalogAbility => ({ ...a, tags });

/** 頼み方の例で試した後のスキルの行（試すだけでは版は変わらない） */
export const triedAbility = (a: CatalogAbility): CatalogAbility => ({ ...a, folder: { ...a.folder, tried: true } });
/** 下書きの版の履歴の 1 行 */
const draftLine = (pending: string, today: string): { k: string; v: string } => ({
  k: `${pending}（下書き）`,
  v: `まだ配っていない。${today} に中身を直した`,
});

/** その場で直した後のスキルの行：直した欄が替わり、次の版の下書きの印が付く（版の履歴の頭に下書きの 1 行） */
export function editedAbility(a: CatalogAbility, patch: AbilityPatch, today: string): CatalogAbility {
  const { login, body, folder, ...top } = patch;
  const base = login === undefined ? a : login === "" ? without(a, "login") : { ...a, login };
  // 配る中身（名前と配るプランのほか）を直したら、頼み方の例で試した結果は「まだ試していない」に戻る
  const content = Object.keys(patch).some((k) => k !== "name" && k !== "plans");
  const pending = a.state === "draft" ? undefined : (a.pending ?? `v${versionNo(a.version) + 1}`);
  const history = pending
    ? [draftLine(pending, today), ...a.body.history.filter((h) => !isDraftVersion(h.k))]
    : a.body.history;
  return {
    ...base,
    ...top,
    ...(pending ? { pending } : {}),
    folder: { ...a.folder, ...folder, tried: content ? false : a.folder.tried },
    body: { ...a.body, ...body, history },
  };
}

/** フックの直した所（直した欄だけを持つ）。target は空の字で「かける先の名前なし」（全部） */
export type HookPatch = Partial<Pick<CatalogHook, "name" | "action" | "scope" | "why" | "cond" | "message">> & {
  target?: string;
};

/** その場で直した後のフックの行：次の版の下書きの印が付く。かかっているワークスペースの数は、かける先から数え直す */
export function editedHook(
  h: CatalogHook,
  patch: HookPatch,
  today: string,
  abilities: readonly CatalogAbility[],
  places: number,
): CatalogHook {
  const { target, ...top } = patch;
  const base = target === undefined ? h : target === "" ? without(h, "target") : { ...h, target };
  const next = { ...base, ...top };
  // まだ 1 度もかけていない下書きの行は、その下書きを直す（札は増えない）
  if (h.state === "draft") return next;
  const pending = h.pending ?? `v${versionNo(h.version) + 1}`;
  return {
    ...next,
    pending,
    using: hookUsing(next, abilities, places),
    history: [draftLine(pending, today), ...h.history.filter((x) => !isDraftVersion(x.k))],
  };
}

/** フックの版をかける確かめの中身。下書き（まだ 1 度もかけていない）は、いまの版（v1）のままかける */
export function hookRelease(h: CatalogHook, where: string): ReleaseDraft {
  const first = h.state === "draft";
  return {
    name: h.name,
    from: first ? "" : `v${versionNo(h.version)}`,
    to: h.pending ?? `v${first ? Math.max(versionNo(h.version), 1) : versionNo(h.version) + 1}`,
    to_plans: where,
    using: h.using,
    hook: true,
  };
}

/** 版をかけた後のフックの行：版が上がり、下書きの印は消える。下書きだった物は、かけた時から効く（止めていた物は、止めたまま版だけ上がる） */
export function releasedHook(
  h: CatalogHook,
  to: string,
  today: string,
  abilities: readonly CatalogAbility[],
  places: number,
): CatalogHook {
  const version = `${to} ・ ${today}`;
  const first = h.state === "draft";
  const next = { ...without(h, "pending"), state: first ? ("on" as const) : h.state };
  return {
    ...next,
    version,
    using: hookUsing(next, abilities, places),
    history: [
      {
        k: version,
        v: first ? "最初にかけた" : h.pending ? "直した中身をかけた" : "中身は前の版のまま、新しい版としてかけた",
      },
      ...h.history.filter((x) => !isDraftVersion(x.k)),
    ],
  };
}
