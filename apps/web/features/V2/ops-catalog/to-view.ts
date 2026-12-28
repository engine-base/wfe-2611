// 運営：配るもの の口の答え（catalog-data.ts）→ 下見と同じ部品 OpsCatalogView に渡す行（K-2032）。値を受けて新しい値を返すだけ（口は呼ばない）。
//   まだ出していない直し（draft）が在る行は、直した中身で出し、札「v7 の下書き」を付ける（いまの版は配ったまま）。
//   止めた時に口が残す写し（配るプランを覚えておく物・時刻が止めた時刻と同じ）は、直しではないので札を出さない。
//   印の付いたタグ「目標」は、部品の決まった id（GOAL_TAG_ID）に読み替える（送る時は to-body.ts が戻す）
import { colorOf } from "@/components/k/color-of";
import type { PlanDef } from "@/features/V2/plans-sample";
import type { AbilityBody, CatalogAbility } from "./abilities";
import type { CatalogItem, CatalogKind, CatalogVersion, Content, OpsCatalog } from "./catalog-data";
import type { HookPlace } from "./hook-filter";
import type { CatalogHook, HookAction, HookScope } from "./hooks";
import { hookUsing, planNamesOf } from "./shape";
import { EMPTY_FOLDER, type SkillFolder } from "./skill-folder";
import { GOAL_TAG_ID, type CatalogTag } from "./tags";
import type { CatalogTemplate, TemplateVersion } from "./template";
import type { TemplateDesign } from "./template-design";
import type { TemplateSource } from "./template-file";

const DAY = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric" });
/** 日本の暦の日（「12/27」）。読めない時刻は空 */
export function dayText(iso: string | null): string {
  const t = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isNaN(t) ? "" : DAY.format(t);
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** まだ出していない直しが在るか（止めた時の写しは数えない） */
export function hasEdit(it: Pick<CatalogItem, "draft" | "stopped_at">): boolean {
  if (!it.draft) return false;
  return it.stopped_at === null || Date.parse(it.draft.at) !== Date.parse(it.stopped_at);
}
/** 画面に出す中身・名前・配るプラン（直しが在ればその直し） */
const contentNow = (it: CatalogItem): Content => it.draft?.content ?? it.versions[0]?.content ?? {};
const nameNow = (it: CatalogItem): string => it.draft?.name ?? it.name;
const plansNow = (it: CatalogItem): readonly string[] => it.draft?.plan_ids ?? it.plan_ids;

const label = (v: CatalogVersion): string => `v${v.version} ・ ${dayText(v.at)}`;
const nextNo = (it: CatalogItem): number => it.version + 1;
/** 「v7」：1 度は出した行の、次の版の下書き */
const pendingOf = (it: CatalogItem): string | undefined =>
  it.state !== "draft" && hasEdit(it) ? `v${nextNo(it)}` : undefined;

function versionText(it: CatalogItem): string {
  if (it.state === "draft") return `v${Math.max(it.version, 1)}（下書き）`;
  if (it.state === "stopped" && it.stopped_at) return `v${it.version} ・ ${dayText(it.stopped_at)} に止めた`;
  return it.versions[0] ? label(it.versions[0]) : `v${it.version}`;
}

/** 版の履歴：止めた 1 行・下書きの 1 行・出した版（新しい順） */
function historyOf(it: CatalogItem, notYet: string, stopped: string): { k: string; v: string }[] {
  const at = dayText(it.draft?.at ?? it.created_at);
  const what = it.draft?.note || (it.version === 0 ? "作り始めた" : "中身を直した");
  const draft = it.state === "draft" || pendingOf(it) !== undefined;
  return [
    ...(draft ? [{ k: `v${it.version === 0 ? 1 : nextNo(it)}（下書き）`, v: `${notYet}。${at} に${what}` }] : []),
    ...(it.state === "stopped" && it.stopped_at ? [{ k: `${dayText(it.stopped_at)} に止めた`, v: stopped }] : []),
    ...it.versions.map((v) => ({ k: label(v), v: v.note })),
  ];
}

// ---- スキル ----

type Doc = Pick<AbilityBody, "what" | "steps" | "checks" | "done" | "goal">;
const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** 中身の本文。フォルダを持たない前からの版（K-2021 の口で作った物）は、「何をするか」を目的に出す */
function docOf(c: Content): Doc {
  const b = obj(c["body"]);
  const g = b["goal"] === undefined ? undefined : obj(b["goal"]);
  return {
    what: c["body"] === undefined ? text(c["does"]) : text(b["what"]),
    steps: texts(b["steps"]),
    checks: texts(b["checks"]),
    done: text(b["done"]),
    ...(g ? { goal: { stages: texts(g["stages"]), numbers: texts(g["numbers"]), views: texts(g["views"]) } } : {}),
  };
}
const folderOf = (c: Content): SkillFolder =>
  c["folder"] === undefined ? EMPTY_FOLDER : { ...EMPTY_FOLDER, ...(c["folder"] as SkillFolder) };

function toAbility(it: CatalogItem, cat: OpsCatalog): CatalogAbility {
  const c = contentNow(it);
  const plans = plansNow(it);
  const pending = pendingOf(it);
  const login = text(obj(c["service"])["name"]);
  const draft = it.state === "draft";
  // 前の版：直しを見ている間は、いま配っている版も「前の版」として見比べられる
  const olds = draft ? [] : pending ? it.versions : it.versions.slice(1);
  return {
    id: it.id,
    name: nameNow(it),
    summary: text(c["summary"]),
    version: versionText(it),
    state: it.state,
    plans,
    out: c["out"] === "none" ? "inside" : "approval",
    ...(login ? { login } : {}),
    using: it.using,
    tags: it.tag_ids.map((id) => viewTagId(id, cat)),
    templates: texts(c["templates"]),
    ...(pending ? { pending } : {}),
    folder: folderOf(c),
    body: {
      ...docOf(c),
      olds: olds.map((v) => ({ k: label(v), body: docOf(v.content) })),
      history: historyOf(it, "まだ配っていない", "運営が配るのを止めた"),
      sent: [
        { k: "配るプラン", v: `${planNamesOf(plansOf(cat), plans)}${draft ? "（配る予定）" : ""}` },
        { k: "使っているワークスペース", v: `${it.using} か所` },
      ],
    },
  };
}

// ---- フック ----

/** 名前から id を引けるように、同じ名前の会社には id の頭を足す（部品は、かける先を名前で持つ） */
export function placesOf(cat: OpsCatalog): HookPlace[] {
  const twice = (name: string): boolean => cat.workspaces.filter((w) => w.name === name).length > 1;
  return cat.workspaces.map((w) => ({
    id: w.id,
    name: twice(w.name) ? `${w.name}（${w.id.slice(0, 8)}）` : w.name,
    plan: w.plan_id ?? "",
  }));
}

function toHook(it: CatalogItem, abilities: readonly CatalogAbility[], places: readonly HookPlace[]): CatalogHook {
  const c = contentNow(it);
  const scope = c["scope"] as HookScope;
  const rows: readonly { id: string; name: string }[] = scope === "skill" ? abilities : places;
  const target = scope === "all" ? undefined : (rows.find((r) => r.id === c["target_id"])?.name ?? "（無くなった先）");
  const pending = pendingOf(it);
  const base = {
    scope,
    state: it.state === "draft" ? ("draft" as const) : it.state === "live" ? ("on" as const) : ("off" as const),
    ...(target === undefined ? {} : { target }),
  };
  return {
    id: it.id,
    name: nameNow(it),
    action: c["action"] as HookAction,
    ...base,
    using: hookUsing(base, abilities, places.length),
    message: text(c["message"]),
    version: versionText(it),
    ...(pending ? { pending } : {}),
    why: text(c["why"]),
    cond: text(c["cond"]),
    history: historyOf(it, "まだかけていない", "運営が効き目を止めた"),
  };
}

// ---- テンプレ ----

const versionRow = (v: string, at: string, note: string, c: Content): TemplateVersion => ({
  v,
  at,
  note,
  base: text(c["base"]),
  design: c["design"] as TemplateDesign,
  ...(c["source"] ? { source: c["source"] as TemplateSource } : {}),
});

function toTemplate(it: CatalogItem): CatalogTemplate {
  const d = it.draft;
  const versions: TemplateVersion[] = [
    ...(d && (it.version === 0 || hasEdit(it))
      ? [{ ...versionRow(`v${nextNo(it)}`, dayText(d.at), d.note || "項目を直した", d.content), draft: true }]
      : []),
    ...it.versions.map((v) => versionRow(`v${v.version}`, dayText(v.at), v.note, v.content)),
  ];
  return {
    id: it.id,
    name: nameNow(it),
    kind: (contentNow(it)["design"] as TemplateDesign).kind,
    plans: plansNow(it),
    using: it.using,
    ...(it.state === "stopped" ? { stopped: true } : {}),
    versions,
  };
}

// ---- タグ・プラン ----

/** 口のタグの id → 部品の id（印「目標」だけ決まった id） */
export const viewTagId = (id: string, cat: Pick<OpsCatalog, "tags">): string =>
  cat.tags.find((t) => t.id === id)?.mark === GOAL_TAG_ID ? GOAL_TAG_ID : id;

const tagsView = (cat: OpsCatalog): CatalogTag[] =>
  cat.tags.map((t) => ({ id: viewTagId(t.id, cat), name: t.name, color: colorOf(t) }));

/** 選べるプラン（名前は「プラン」の画面で決めたとおり）。値段・中身はこの画面では使わないので空 */
export const plansOf = (cat: OpsCatalog): PlanDef[] =>
  cat.plans.map((p) => ({
    key: p.id,
    name: p.name,
    price: "",
    places: cat.workspaces.filter((w) => w.plan_id === p.id).length,
    people: "",
    abilities: "",
    duties: "",
    runs: "",
    gives: "",
    recommended: false,
  }));

export interface CatalogView {
  abilities: CatalogAbility[];
  hooks: CatalogHook[];
  templates: CatalogTemplate[];
  tags: CatalogTag[];
  plans: PlanDef[];
  hookPlaces: HookPlace[];
}

export function toView(cat: OpsCatalog): CatalogView {
  const of = (kind: CatalogKind): CatalogItem[] => cat.items.filter((i) => i.kind === kind);
  const abilities = of("skill").map((i) => toAbility(i, cat));
  const hookPlaces = placesOf(cat);
  return {
    abilities,
    hooks: of("hook").map((i) => toHook(i, abilities, hookPlaces)),
    templates: of("template").map(toTemplate),
    tags: tagsView(cat),
    plans: plansOf(cat),
    hookPlaces,
  };
}
