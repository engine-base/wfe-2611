// 台帳 /records（K-2019）：口の答え（台帳の形・一覧）を、見た目の部品 RecordsView に渡す形にする純粋な関数。口は呼ばない。
//   台帳ごとに画面を作らない（D-039）：列・段階・見え方・要約は、台帳の形と一覧の meta から作る
import { toSets, type LedgerAiA } from "@/features/V2/ledger-def/to-view";
import { aiNameOf, fieldText, inOrder, monthDay, numText } from "./answer";
import type { LedgerA, MemberNames, RecordA, RecordList } from "./answer";
import type { RecordsColumn, RecordsRow, RecordsViewProps } from "./views";

export const NO_STAGE = "未設定";
const UPDATED = "updated";
const OWNER = "owner";
const SHARED_NOTE = "渡された範囲だけが見えます。見える範囲は会社の権限者が決めています。質問は担当者へ。";
const LIST_ONLY_NOTE = "台帳ごとに画面は作りません。グループの台帳ごとに形（項目・段階）が違うだけで、同じ画面です。";
const EMPTY_TEXT =
  "グループごとの台帳を工程のカンバンか一覧で見て、止まっているものを見つける画面です。最初の 1 件が入るとここに並びます。";

type Base = Omit<
  RecordsViewProps,
  | "onImport"
  | "onAdd"
  | "onSwitch"
  | "onDeal"
  | "onSelf"
  | "recordHref"
  | "switchOpen"
  | "layout"
  | "filter"
  | "ledgerOff"
>;

/** 表の列：台帳の形の list_columns（空なら全部の項目）。題と題の下の字の項目は列にしない。取引先の人には渡された項目と「更新」 */
function columnsOf(ledger: LedgerA, list: RecordList): RecordsColumn[] {
  const fields = inOrder(ledger.fields).filter((f) => f.role !== "title" && f.role !== "sub");
  if (list.meta.shared) {
    const given = fields.filter((f) => list.rows.some((r) => f.id in r.data));
    return [...given.map((f) => ({ key: f.id, label: f.name })), { key: UPDATED, label: "更新" }];
  }
  const picked =
    ledger.list_columns.length > 0 ? ledger.list_columns.flatMap((id) => fields.filter((f) => f.id === id)) : fields;
  return picked.map((f) => ({
    key: f.role === OWNER ? OWNER : f.id,
    label: f.name,
    ...(f.type === "money" || f.role === "amount" ? { num: true } : {}),
  }));
}

function rowOf(ledger: LedgerA, r: RecordA, shared: boolean, names: MemberNames): RecordsRow {
  const stage = ledger.stages.find((s) => s.id === r.stage_id);
  const sub = ledger.fields.find((f) => f.role === "sub");
  const subText = sub ? fieldText(sub, r.data[sub.id], names) : undefined;
  const cells: Record<string, string> = { ...(shared ? { [UPDATED]: monthDay(r.updated_at) } : {}) };
  for (const f of ledger.fields) {
    const text =
      f.role === "amount" ? (r.amount === null ? undefined : numText(r.amount)) : fieldText(f, r.data[f.id], names);
    if (text !== undefined && f.role !== OWNER) cells[f.id] = text;
  }
  return {
    id: r.id,
    title: r.title,
    stage: stage?.name ?? NO_STAGE,
    cells,
    ...(subText ? { sub: subText } : {}),
    ...(r.owner && !shared ? { owner: r.owner } : {}),
    ...(r.amount !== null && !shared ? { amount: numText(r.amount) } : {}),
    ...(r.stuck_days !== null && stage ? { stuckDays: r.stuck_days } : {}),
    ...(r.mine ? { mine: true } : {}),
  };
}

/** 帯の下の要約：件の数と、台帳の形で決めた要約の言葉（値は口が計算した物） */
function summaryOf(list: RecordList): string {
  const n = list.rows.length;
  if (list.meta.shared) return `共有された ${n} 件`;
  if (!list.meta.wide) return `あなたの担当 ${n} 件`;
  return [`${n} 件`, ...list.meta.summary.map((s) => `${s.label} ${numText(s.value)} ${s.unit}`)].join("・");
}

export function recordsViewOf(
  defs: readonly LedgerA[],
  ledger: LedgerA,
  list: RecordList,
  ai: LedgerAiA | null,
  /** 「メンバー」の項目の名前（在る台帳だけ入れ物が読む） */
  names?: MemberNames,
): Base {
  const { meta } = list;
  const sets = toSets(defs.map((d) => ({ ...d, count: meta.ledger_counts[d.id] ?? d.count })));
  const mine = sets.flatMap((s) => s.ledgers.map((l) => ({ l, group: s.group }))).find((x) => x.l.id === ledger.id);
  const lost = list.rows.some((r) => !ledger.stages.some((s) => s.id === r.stage_id));
  const stages = [...(mine?.l.stages ?? []), ...(lost ? [{ name: NO_STAGE, color: "gray" as const }] : [])];
  const boardOk = ledger.layouts.includes("board");
  const listOnly = ledger.stages.length === 0 || !meta.wide || meta.shared;
  const layouts = listOnly ? (["list"] as const) : ledger.layouts;
  const stopped = ai?.stopped === true;
  return {
    ledgerName: ledger.name,
    ledgerId: ledger.id,
    ...(mine?.group ? { group: mine.group } : {}),
    ledgerSets: sets,
    summary: summaryOf(list),
    stages,
    columns: columnsOf(ledger, list),
    rows: list.rows.map((r) => rowOf(ledger, r, meta.shared, names)),
    layouts,
    filters: meta.wide && boardOk && !meta.shared ? ["all", "stuck", "mine"] : [],
    showStuck: boardOk && !meta.shared,
    canEdit: meta.can_add,
    canSwitch: defs.length > 1 && meta.wide,
    ...(meta.shared ? { readOnly: { note: SHARED_NOTE } } : {}),
    ...(meta.advice && !stopped ? { stuckAdvice: { ai: aiNameOf(ai), text: meta.advice.text } } : {}),
    ...(stopped ? { aiStopped: true } : {}),
    ...(layouts.length === 1 && layouts[0] === "list" && meta.wide && !meta.shared && ledger.stages.length > 0
      ? { footNote: LIST_ONLY_NOTE }
      : {}),
    empty: { title: `まだ${ledger.name}がありません`, text: EMPTY_TEXT },
  };
}
