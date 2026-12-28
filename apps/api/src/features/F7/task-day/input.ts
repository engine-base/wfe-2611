// タスクの「今日の分」の口（K-2017）の入力の確かめ。形（必須・字数・候補）は契約の入口が先に見る（contractAtEntry）ので、
//   ここは契約に書けない決まり（在る日か・日付の範囲・重なり・目標の組み合わせ・案の中身）と、二重の守りだけ。
//   日は日本の暦（D-128.130）。今日の 31 日前から 30 日先まで。
import { isUuid } from "../../F3/embedding/shape.js";

export interface Detail {
  field: string;
  message: string;
}
type Row = Record<string, unknown>;
export type Checked = { ok: true; value: Row } | { ok: false; details: Detail[] };

/** 入力の守りの大きさ（契約 05_flow/screen_api.d/K-2017.py の VALUE_RANGES と同じ） */
export const LIMITS = {
  daysBack: 31,
  daysAhead: 30,
  rows: 50,
  capacity: 1440,
  nextMove: 200,
  failed: 400,
  lead: 120,
  text: 2000,
  aside: 400,
  candidateText: 400,
  suggestLabel: 30,
  itemTitle: 120,
  itemNote: 300,
  count: 1_000_000,
} as const;
export const NOTE_KINDS = ["letter", "candidates", "evening", "digest"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
const VIEWS: readonly string[] = ["blocked", "pool", "orphan"];
const ASIDES: readonly string[] = ["blocked", "pool", "orphan", "finished", "add"];
const GROUPS: readonly string[] = ["learned", "merged", "raise", "dropped", "upper"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const isObj = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const chars = (s: string): number => [...s].length;
const bad = (field: string, message: string): Checked => ({ ok: false, details: [{ field, message }] });
const unknownKey = (o: Row, keys: readonly string[]): string | undefined =>
  Object.keys(o).find((k) => !keys.includes(k));

/** 在る日の YYYY-MM-DD か。違えば null */
export function dateOf(v: unknown): string | null {
  if (typeof v !== "string" || !DATE.test(v)) return null;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v) ? v : null;
}

/** 読める・書ける日の範囲（今日の 31 日前から 30 日先まで）に在るか */
function dayIn(v: unknown, today: string): string | null {
  const d = dateOf(v);
  if (d === null) return null;
  const far = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  return far >= -LIMITS.daysBack && far <= LIMITS.daysAhead ? d : null;
}
const badDate = (): Checked =>
  bad("date", `日付は今日の ${LIMITS.daysBack} 日前から ${LIMITS.daysAhead} 日先までで入れてください`);

/** 読む口の問い合わせ：date だけ（書かなければ今日） */
export function checkRead(query: Row, today: string): Checked {
  const extra = unknownKey(query, ["date"]);
  if (extra !== undefined) return bad(extra, "使えない問い合わせです");
  if (query["date"] === undefined) return { ok: true, value: { date: today } };
  const date = dayIn(query["date"], today);
  return date === null ? badDate() : { ok: true, value: { date } };
}

/** 確定の体：渡した順の id と、使える時間（渡した時だけ変える） */
export function checkCommit(body: Row, today: string): Checked {
  const date = dayIn(body["date"], today);
  if (date === null) return badDate();
  const ids = body["ticket_ids"];
  if (!Array.isArray(ids) || ids.length > LIMITS.rows || !ids.every(isUuid))
    return bad("ticket_ids", `チケットは ${LIMITS.rows} 本まで選べます`);
  const clean = (ids as string[]).map((x) => x.toLowerCase());
  if (new Set(clean).size !== clean.length) return bad("ticket_ids", "同じチケットが 2 回入っています");
  const cap = body["capacity_minutes"];
  if (
    cap !== undefined &&
    cap !== null &&
    (typeof cap !== "number" || !Number.isInteger(cap) || cap < 0 || cap > LIMITS.capacity)
  )
    return bad("capacity_minutes", `使える時間は 0 から ${LIMITS.capacity} までの整数で入れてください`);
  return { ok: true, value: { date, ids: clean, capacity: cap ?? null, hasCapacity: cap !== undefined } };
}

/** 行き先の並び（夕方の締め・夕方の案で共にする）。形の外れは null */
function movesOf(v: unknown, to: readonly string[]): Row[] | null {
  if (!Array.isArray(v) || v.length > LIMITS.rows) return null;
  const out: Row[] = [];
  for (const m of v as unknown[]) {
    if (!isObj(m) || unknownKey(m, ["ticket_id", "to"]) !== undefined) return null;
    if (!isUuid(m["ticket_id"]) || typeof m["to"] !== "string" || !to.includes(m["to"])) return null;
    out.push({ ticket_id: String(m["ticket_id"]).toLowerCase(), to: m["to"] });
  }
  return new Set(out.map((m) => m["ticket_id"])).size === out.length ? out : null;
}

/** 締めの体：行き先（渡さない残りは「明日へ」） */
export function checkClose(body: Row, today: string): Checked {
  const date = dayIn(body["date"], today);
  if (date === null) return badDate();
  const moves = body["moves"] === undefined ? [] : movesOf(body["moves"], ["tomorrow", "drop"]);
  return moves === null
    ? bad("moves", "行き先は、チケットごとに 1 回、明日へ か 消す で入れてください")
    : { ok: true, value: { date, moves } };
}

/** 案を頼む体 */
export function checkAsk(body: Row, today: string): Checked {
  const date = dayIn(body["date"], today);
  if (date === null) return badDate();
  const kind = NOTE_KINDS.find((k) => k === body["kind"]);
  return kind === undefined ? bad("kind", "案の種類を選んでください") : { ok: true, value: { date, kind } };
}

/** チケットに付ける印：渡した鍵だけ。目標の id は goal_state が goal の時だけ */
export function checkMark(body: Row): Checked {
  const patch: Row = {};
  if ("next_move" in body) {
    const v = body["next_move"];
    if (v !== null && (typeof v !== "string" || chars(v) > LIMITS.nextMove))
      return bad("next_move", `次の一手は ${LIMITS.nextMove} 字までです`);
    patch["next_move"] = v === "" ? null : v;
  }
  const state = body["goal_state"];
  const goal = body["goal_id"];
  if (state !== undefined) {
    if (state !== "goal" && state !== "own" && state !== "none") return bad("goal_state", "目標の選び方が違います");
    patch["goal_state"] = state;
  }
  if (state === "goal") {
    if (!isUuid(goal)) return bad("goal_id", "目標を選んでください");
    patch["goal_id"] = goal;
  } else if (goal !== undefined) return bad("goal_id", "目標の id は、目標を選ぶ時だけ付けてください");
  return Object.keys(patch).length === 0
    ? bad("body", "変える欄を 1 つ以上入れてください")
    : { ok: true, value: patch };
}

/** 会話のまとめの 1 行：渡した鍵だけ */
export function checkDigestItem(body: Row): Checked {
  const patch: Row = {};
  const { state, title, note, raise_group_id: group } = body;
  if (state !== undefined) {
    if (state !== "kept" && state !== "removed" && state !== "sent") return bad("state", "行の状態が違います");
    patch["state"] = state;
  }
  if (title !== undefined) {
    if (typeof title !== "string" || title.trim() === "" || chars(title) > LIMITS.itemTitle)
      return bad("title", `題は 1 から ${LIMITS.itemTitle} 字で入れてください`);
    patch["title"] = title.trim();
  }
  if (note !== undefined) {
    if (typeof note !== "string" || chars(note) > LIMITS.itemNote)
      return bad("note", `補足は ${LIMITS.itemNote} 字までです`);
    patch["note"] = note;
  }
  if (group !== undefined) {
    if (!isUuid(group)) return bad("raise_group_id", "上げ先のグループを選んでください");
    patch["raise_group_id"] = group;
  }
  return Object.keys(patch).length === 0
    ? bad("body", "変える欄を 1 つ以上入れてください")
    : { ok: true, value: patch };
}

/** 見え方の問い合わせ：view だけ（必須） */
export function checkQueue(query: Row): Checked {
  const extra = unknownKey(query, ["view"]);
  if (extra !== undefined) return bad(extra, "使えない問い合わせです");
  const view = query["view"];
  return typeof view === "string" && VIEWS.includes(view)
    ? { ok: true, value: { view } }
    : bad("view", "見え方を選んでください");
}

const line = (v: unknown, max: number, min = 1): v is string =>
  typeof v === "string" && chars(v) <= max && (min === 0 || v.trim() !== "");
const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LIMITS.count;

function letterOf(n: Row): Row | null {
  if (unknownKey(n, ["lead", "text", "asides"]) !== undefined) return null;
  if (!line(n["lead"], LIMITS.lead) || !line(n["text"], LIMITS.text)) return null;
  const asides = n["asides"];
  if (asides === undefined) return { lead: n["lead"], text: n["text"] };
  if (!isObj(asides) || unknownKey(asides, ASIDES) !== undefined) return null;
  if (!Object.values(asides).every((v) => line(v, LIMITS.aside))) return null;
  return { lead: n["lead"], text: n["text"], asides };
}
function candidatesOf(n: Row): Row | null {
  if (unknownKey(n, ["ticket_ids", "text", "suggest_ticket_id", "suggest_label"]) !== undefined) return null;
  const { ticket_ids: ids, text, suggest_ticket_id: suggest, suggest_label: label } = n;
  if (!Array.isArray(ids) || ids.length > LIMITS.rows || !ids.every(isUuid)) return null;
  if (!line(text, LIMITS.candidateText, 0)) return null;
  if (suggest !== undefined && suggest !== null && !isUuid(suggest)) return null;
  if (label !== undefined && label !== null && !line(label, LIMITS.suggestLabel)) return null;
  return {
    ticket_ids: [...new Set(ids as string[])],
    text,
    suggest_ticket_id: suggest ?? null,
    suggest_label: label ?? null,
  };
}
function eveningOf(n: Row): Row | null {
  if (unknownKey(n, ["lead", "text", "moves"]) !== undefined) return null;
  if (!line(n["lead"], LIMITS.lead) || !line(n["text"], LIMITS.text)) return null;
  const moves = movesOf(n["moves"], ["tomorrow", "handover", "drop"]);
  return moves === null ? null : { lead: n["lead"], text: n["text"], moves };
}
function digestOf(n: Row): Row | null {
  if (unknownKey(n, ["conversations", "decisions", "items"]) !== undefined) return null;
  const { conversations, decisions, items } = n;
  if (!count(conversations) || !count(decisions) || !Array.isArray(items) || items.length > LIMITS.rows) return null;
  const rows: Row[] = [];
  for (const i of items as unknown[]) {
    if (!isObj(i) || unknownKey(i, ["group", "title", "note"]) !== undefined) return null;
    if (typeof i["group"] !== "string" || !GROUPS.includes(i["group"])) return null;
    if (!line(i["title"], LIMITS.itemTitle) || !line(i["note"] ?? "", LIMITS.itemNote, 0)) return null;
    rows.push({ group: i["group"], title: i["title"], note: i["note"] ?? "" });
  }
  return { conversations, decisions, items: rows };
}
const SHAPES: Readonly<Record<NoteKind, (n: Row) => Row | null>> = {
  letter: letterOf,
  candidates: candidatesOf,
  evening: eveningOf,
  digest: digestOf,
};

/** PC の結果の体：note か failed のちょうど 1 つ。note は、形の合う種類ごとに整えた物を並べて渡す（どの種類の案かは DB だけが知る） */
export function checkReport(body: Row): Checked {
  const extra = unknownKey(body, ["note", "failed"]);
  if (extra !== undefined) return bad(extra, "使えない欄です");
  const note = body["note"] ?? null;
  const failed = body["failed"] ?? null;
  if ((note === null) === (failed === null)) return bad("note", "案か失敗の理由のどちらか 1 つだけを送ってください");
  if (failed !== null)
    return line(failed, LIMITS.failed)
      ? { ok: true, value: { notes: null, failed } }
      : bad("failed", `失敗の理由は 1 から ${LIMITS.failed} 字で入れてください`);
  if (!isObj(note)) return bad("note", "案の形が違います");
  const shaped = NOTE_KINDS.map((k) => [k, SHAPES[k](note)] as const).filter(([, v]) => v !== null);
  return { ok: true, value: { notes: Object.fromEntries(shaped), failed: null } };
}
