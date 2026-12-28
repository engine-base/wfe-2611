// 目標を足す・直す・実績を入れる小窓の値（K-2053）：目標の行 ⇄ 欄の字 ⇄ 口の体。決まりの関数だけ
import type { GoalBoard, GoalRow, ShowTo } from "./answer";
import { SHOW_TEXT, goalTitle, byIdOf } from "./goal-shape";

/** 実績の入れ方（口の actual_from と entry_mode の組） */
export type FillKey = "add" | "latest" | "tickets";
export type RollKey = "sum" | "avg" | "convert" | "none";
export const FILL_TEXT: Readonly<Record<FillKey, string>> = {
  add: "人が入れる（入れた数を足していく）",
  latest: "人が入れる（いまの数を入れ直す）",
  tickets: "結んだタスクの完了を数える",
};
export const ROLL_TEXT: Readonly<Record<RollKey, string>> = {
  sum: "そのまま足す",
  avg: "平均する",
  convert: "変換して足す",
  none: "足さない（つなぐだけ）",
};
/** つながない（上の目標なし）の選びの値 */
export const NO_PARENT = "none";

export interface GoalForm {
  /** 持ち主：me・ai・scope:<グループの id> */
  owner: string;
  parent: string;
  title: string;
  why: string;
  target: string;
  unit: string;
  from: string | null;
  to: string | null;
  fill: FillKey;
  roll: RollKey;
  factor: string;
  note: string;
}
export type FormErrors = Readonly<Partial<Record<keyof GoalForm, string>>>;

export interface Choice {
  value: string;
  label: string;
}
const has = (names: Readonly<Record<string, string>>): Choice[] =>
  Object.entries(names).map(([value, label]) => ({ value, label }));
export const FILL_CHOICES = has(FILL_TEXT);
export const ROLL_CHOICES = has(ROLL_TEXT);

/** 持ち主に選べる物：自分・自分のAI・自分が直せるグループ（会社の根を含む） */
export const ownerChoices = (board: Pick<GoalBoard, "groups" | "ai_name">): Choice[] => [
  ...board.groups.filter((g) => g.can_edit).map((g) => ({ value: `scope:${g.id}`, label: g.name })),
  { value: "me", label: "自分" },
  { value: "ai", label: board.ai_name },
];
/** 上の目標に選べる物：自分が直せて、直す目標自身とその下でない物 */
export function parentChoices(rows: readonly GoalRow[], today: string, self?: string): Choice[] {
  const byId = byIdOf(rows);
  const under = (r: GoalRow): boolean => {
    for (let at: GoalRow | undefined = r; at; at = at.parent_id ? byId.get(at.parent_id) : undefined)
      if (at.id === self) return true;
    return false;
  };
  return [
    { value: NO_PARENT, label: "つながない" },
    ...rows
      .filter((r) => r.can_edit && !under(r))
      .map((r) => ({ value: r.id, label: goalTitle(r, r.parent_id ? byId.get(r.parent_id) : undefined, today) })),
  ];
}

/** 足す小窓の始めの値。親を渡すと、持ち主・単位・期を親から引く */
export function newForm(board: Pick<GoalBoard, "groups" | "rows">, parentId: string | null): GoalForm {
  const up = board.rows.find((r) => r.id === parentId);
  const root = board.groups.find((g) => g.parent_id === null && g.can_edit);
  const ownerOf = (r: GoalRow): string =>
    r.owner_kind === "scope" ? `scope:${r.owner_scope_id}` : r.owner_kind === "ai" ? "ai" : "me";
  return {
    owner: up ? ownerOf(up) : root && board.rows.length === 0 ? `scope:${root.id}` : "me",
    parent: up?.id ?? NO_PARENT,
    title: "",
    why: "",
    target: "",
    unit: up?.unit ?? "",
    from: up?.period_start ?? null,
    to: up?.period_end ?? null,
    fill: "add",
    roll: "sum",
    factor: "",
    note: "",
  };
}
export const formOf = (r: GoalRow): GoalForm => ({
  owner: "me",
  parent: r.parent_id ?? NO_PARENT,
  title: r.title,
  why: r.why ?? "",
  target: r.target_value === null ? "" : String(r.target_value),
  unit: r.unit ?? "",
  from: r.period_start,
  to: r.period_end,
  fill: r.actual_from === "tickets" ? "tickets" : r.entry_mode === "latest" ? "latest" : "add",
  roll: r.rollup_kind ?? "sum",
  factor: r.rollup_spec?.factor === undefined ? "" : String(r.rollup_spec.factor),
  note: r.rollup_spec?.note ?? "",
});

/** 欄の字 → 数。空は null・数でなければ undefined。全角の数字と桁の区切りも読む */
export function readNumber(text: string): number | null | undefined {
  const t = text.normalize("NFKC").replaceAll(",", "").trim();
  if (t === "") return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}
const NUM = "0 以上の数で入れてください";

/** 送る前の確かめ（口も同じ事を確かめる） */
export function checkForm(f: GoalForm): FormErrors {
  const target = readNumber(f.target);
  const factor = readNumber(f.factor);
  return {
    ...(f.title.trim() === "" ? { title: "目標の題を入れてください" } : {}),
    ...(target === undefined || (target !== null && target < 0) ? { target: NUM } : {}),
    ...(f.from && f.to && f.to < f.from ? { to: "終わりは始まりより後の日にしてください" } : {}),
    ...(f.parent !== NO_PARENT && f.roll === "convert" && !(factor && factor > 0)
      ? { factor: "下の 1 が、上の いくつ に当たるかを 0 より大きい数で入れてください" }
      : {}),
  };
}

const fillBody = (f: GoalForm) => ({
  actual_from: f.fill === "tickets" ? "tickets" : "manual",
  entry_mode: f.fill === "latest" ? "latest" : "add",
});
const linkBody = (f: GoalForm) =>
  f.parent === NO_PARENT
    ? {}
    : {
        rollup_kind: f.roll,
        ...(f.roll === "convert" ? { factor: readNumber(f.factor) ?? null } : {}),
        note: f.note.trim(),
      };
export const createBody = (f: GoalForm) => ({
  owner_kind: f.owner.startsWith("scope:") ? "scope" : f.owner === "ai" ? "ai" : "member",
  ...(f.owner.startsWith("scope:") ? { owner_scope_id: f.owner.slice("scope:".length) } : {}),
  ...(f.parent === NO_PARENT ? {} : { parent_id: f.parent }),
  title: f.title.trim(),
  ...(f.why.trim() ? { why: f.why.trim() } : {}),
  target_value: readNumber(f.target) ?? null,
  ...(f.unit.trim() ? { unit: f.unit.trim() } : {}),
  ...(f.from ? { period_start: f.from } : {}),
  ...(f.to ? { period_end: f.to } : {}),
  ...fillBody(f),
  ...linkBody(f),
});
/** 直す：数と期間は送らない（改訂で版を残す）。つなぎ先は変わった時だけ送る */
export const updateBody = (f: GoalForm, r: GoalRow) => {
  const parent = f.parent === NO_PARENT ? null : f.parent;
  return {
    version: r.version,
    title: f.title.trim(),
    why: f.why.trim(),
    ...fillBody(f),
    ...(parent === r.parent_id ? {} : { parent_id: parent }),
    ...linkBody(f),
  };
};

// ---- 見せる相手 ----

const RANK: readonly ShowTo[] = ["top", "owner", "managers", "group", "all"];
/** 目標 1 本の見せる相手に選べる物：層の決まり（rule）より広くはできない */
export const showChoices = (rule: ShowTo): Choice[] => [
  { value: "", label: `層の決まりのまま（${SHOW_TEXT[rule]}）` },
  ...RANK.slice(0, RANK.indexOf(rule) + 1).map((v) => ({ value: v, label: SHOW_TEXT[v] })),
];
