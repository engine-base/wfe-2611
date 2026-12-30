// CSV の 1 行 → チケットを作る口（createTicket）に渡す体（K-2067・D-219）。DB に触らない純粋な関数だけ。
//   名前（種別・担当者・状態・優先度・マイルストーン）を会社のマスタの id に引く。書いてあるのに使えない値は、
//     on_unknown が skip ならその行を入れない（訳つき）・default なら決めた値で入れて、何を替えたかを notes に残す。
//   作る時の決まり（題名の字数・期限・段階・必須の項目・権限）はここに書かない。作る口がそのまま断る。
import { nameKey, readDate, readHours } from "./values.js";
import type { ImportOptions, ImportRow } from "./input.js";

export interface Named {
  id: string;
  name: string;
}
export interface Stage extends Named {
  key: string | null;
  /** 作る時に選べない段（仕組みの段・完了・保留） */
  closed: boolean;
}
export interface Priority {
  key: string;
  name: string;
  reason_required: boolean;
}
export interface Masters {
  kinds: readonly Named[];
  people: readonly Named[];
  stages: readonly Stage[];
  priorities: readonly Priority[];
  milestones: readonly Named[];
}
/** 確かめの表と結果に出す、その行の値（名前） */
export interface RowView {
  kind: string | null;
  assignee: string | null;
  due_on: string | null;
  stage: string | null;
  priority: string | null;
}
export type Resolved = { input: Record<string, unknown>; view: RowView; notes: string[] } | { reason: string };

/** Backlog の初めからある状態の名前 → Kaname の段の key。同じ名前の段が会社に在れば、そちらを使う */
const BACKLOG_STAGES: Readonly<Record<string, string>> = { 未対応: "todo", 処理中: "doing", 完了: "done" };
const MID = "mid";

/** その行を入れない訳 */
class Refused extends Error {}

/** 書いてあるのに使えない値：入れない（例外）か、決めた値に替えて notes に残す */
function unusable(o: ImportOptions, notes: string[], why: string, instead: string | null): void {
  if (o.on_unknown === "skip" || instead === null) throw new Refused(why);
  notes.push(`${why}（${instead}）`);
}

/** 名前で 1 つに決める。0 か 2 つ以上なら訳 */
function byName<T extends { name: string }>(all: readonly T[], label: string, text: string): T | string {
  const hits = all.filter((x) => nameKey(x.name) === nameKey(text));
  if (hits.length === 1) return hits[0]!;
  return hits.length === 0
    ? `${label}「${text.trim()}」が見つかりません`
    : `${label}「${text.trim()}」が ${hits.length} つあり、どれか決められません`;
}

/** 必ず要る値（種別・担当者）：空なら決めた値、それも無ければ入れない */
function needed(
  o: ImportOptions,
  notes: string[],
  all: readonly Named[],
  label: string,
  text: string,
  fallback: string | null,
): Named {
  const def = all.find((x) => x.id === fallback);
  if (nameKey(text) === "") {
    if (!def) throw new Refused(`${label}がありません`);
    return def;
  }
  const hit = byName(all, label, text);
  if (typeof hit !== "string") return hit;
  unusable(o, notes, hit, def ? `「${def.name}」で入れます` : null);
  return def!;
}

function dueOf(o: ImportOptions, notes: string[], text: string, today: string): string {
  const def = o.defaults.due_on;
  if (text.trim() === "") {
    if (def === null) throw new Refused("期限がありません");
    return def;
  }
  const due = readDate(text);
  if (due !== null && due >= today) return due;
  const why = due === null ? `期限「${text.trim()}」を日付として読めません` : `期限（${due}）が今日より前です`;
  unusable(o, notes, why, def === null ? null : `${def} で入れます`);
  return def!;
}

function startOf(o: ImportOptions, notes: string[], text: string, due: string): string | null {
  if (text.trim() === "") return null;
  const start = readDate(text);
  if (start !== null && start <= due) return start;
  const why = start === null ? `開始日「${text.trim()}」を日付として読めません` : `開始日（${start}）が期限より後です`;
  unusable(o, notes, why, "開始日は今日で入れます");
  return null;
}

/** 状態：空は会社の先頭の段（作る口の既定）。作る時に選べない段（完了・保留・仕組みの段）は、on_unknown に関わらず入れない */
function stageOf(o: ImportOptions, notes: string[], all: readonly Stage[], text: string): Stage | null {
  if (nameKey(text) === "") return null;
  let hit = byName(all, "状態", text);
  if (typeof hit === "string" && o.source === "backlog") {
    const key = BACKLOG_STAGES[nameKey(text)];
    hit = all.find((s) => key !== undefined && s.key === key) ?? hit;
  }
  if (typeof hit === "string") {
    unusable(o, notes, hit, "初めの状態で入れます");
    return null;
  }
  if (hit.closed) throw new Refused(`状態「${text.trim()}」のチケットは、取り込みでは作れません`);
  return hit;
}

/** 優先度：空と、理由が無いのに理由の要る段は「中」 */
function priorityOf(o: ImportOptions, notes: string[], all: readonly Priority[], text: string, reason: string) {
  const mid = all.find((p) => p.key === MID) ?? null;
  const fallback = { level: mid, reason: "" };
  if (nameKey(text) === "") return fallback;
  const instead = `「${mid?.name ?? "中"}」で入れます`;
  const hit = byName(all, "優先度", text);
  if (typeof hit === "string") {
    unusable(o, notes, hit, instead);
    return fallback;
  }
  if (hit.reason_required && reason.trim() === "") {
    unusable(o, notes, `優先度「${hit.name}」には理由が要りますが、書いてありません`, instead);
    return fallback;
  }
  // 理由を書けない段に付いていた理由は、作る口が断るので渡さない
  return { level: hit, reason: hit.reason_required ? reason.trim() : "" };
}

function minutesOf(o: ImportOptions, notes: string[], text: string): number | null {
  if (text.trim() === "") return null;
  const min = readHours(text);
  if (min === null) unusable(o, notes, `予定時間「${text.trim()}」を時間の数として読めません`, "空で入れます");
  return min;
}

function milestoneOf(o: ImportOptions, notes: string[], all: readonly Named[], text: string): string | null {
  if (nameKey(text) === "") return null;
  const hit = byName(all, "マイルストーン", text);
  if (typeof hit !== "string") return hit.id;
  unusable(o, notes, hit, "空で入れます");
  return null;
}

/** 親：parent は、ファイルの中か今あるチケットで見つけた id か、見つからない訳。書いていなければ null */
export type ParentPick = { id: string } | { why: string } | null;

function build(
  row: ImportRow,
  m: Masters,
  o: ImportOptions,
  scopeId: string,
  parent: ParentPick,
  today: string,
): Exclude<Resolved, { reason: string }> {
  const notes: string[] = [];
  if (row.title.trim() === "") throw new Refused("題名がありません");
  const kind = needed(o, notes, m.kinds, "種別", row.kind, o.defaults.kind_id);
  const person = needed(o, notes, m.people, "担当者", row.assignee, o.defaults.assignee_member_id);
  const due = dueOf(o, notes, row.due_on, today);
  const start = startOf(o, notes, row.start_on, due);
  const stage = stageOf(o, notes, m.stages, row.stage);
  const prio = priorityOf(o, notes, m.priorities, row.priority, row.priority_reason);
  const minutes = minutesOf(o, notes, row.estimate_hours);
  const milestone = milestoneOf(o, notes, m.milestones, row.milestone);
  if (parent && "why" in parent) unusable(o, notes, parent.why, "親なしで入れます");
  return {
    input: {
      scope_id: scopeId,
      kind_id: kind.id,
      assignee_member_id: person.id,
      due_on: due,
      ...(start ? { start_on: start } : {}),
      ...(stage ? { stage_id: stage.id } : {}),
      ...(prio.level ? { priority: prio.level.key } : {}),
      ...(prio.reason ? { priority_reason: prio.reason } : {}),
      ...(minutes !== null ? { estimate_minutes: minutes } : {}),
      ...(milestone ? { milestone_id: milestone } : {}),
      ...(parent && "id" in parent ? { parent_ticket_id: parent.id } : {}),
    },
    view: {
      kind: kind.name,
      assignee: person.name,
      due_on: due,
      stage: stage?.name ?? null,
      priority: prio.level?.name ?? null,
    },
    notes,
  };
}

export function resolveRow(
  row: ImportRow,
  m: Masters,
  o: ImportOptions,
  scopeId: string,
  parent: ParentPick,
  today: string,
): Resolved {
  try {
    return build(row, m, o, scopeId, parent, today);
  } catch (e) {
    if (e instanceof Refused) return { reason: e.message };
    throw e;
  }
}

/** ファイルの中の親子の並べ方。order は親が先。parentAt は親の行の番目（ファイルの中に無ければ null）・problem は親子の訳 */
export interface Family {
  order: number[];
  parentAt: (number | null)[];
  /** その行の番号（キー）が前の行と重なる：入れない */
  twice: Map<number, string>;
  /** 親をたどると自分に戻る：親を付けられない */
  loop: Set<number>;
}
export function familyOf(rows: readonly ImportRow[]): Family {
  const at = new Map<string, number>();
  const twice = new Map<number, string>();
  rows.forEach((r, i) => {
    const key = nameKey(r.key);
    if (key === "") return;
    const first = at.get(key);
    if (first === undefined) at.set(key, i);
    else twice.set(i, `キー「${r.key.trim()}」が ${rows[first]!.line} 行目と重なっています`);
  });
  const parentAt = rows.map((r) => (nameKey(r.parent_key) === "" ? null : (at.get(nameKey(r.parent_key)) ?? null)));
  const order: number[] = [];
  const seen = new Set<number>();
  const loop = new Set<number>();
  for (let i = 0; i < rows.length; i++) {
    // 親へたどれるだけたどってから、上から順に並べる（深い親子でも積み上がらないよう、くり返しで書く）
    const path: number[] = [];
    let cur: number | null = i;
    while (cur !== null && !seen.has(cur)) {
      seen.add(cur);
      path.push(cur);
      cur = parentAt[cur] ?? null;
    }
    if (cur !== null && path.includes(cur)) loop.add(path[path.length - 1]!);
    order.push(...path.reverse());
  }
  return { order, parentAt, twice, loop };
}
