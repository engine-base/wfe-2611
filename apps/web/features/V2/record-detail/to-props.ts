// 台帳の 1 件 /records/:id（K-2019）：口の答え（1 件・同じ台帳の一覧・台帳の形）を、見た目の部品 RecordDetailView に渡す形にする純粋な関数。
//   項目の並びは台帳の形から（D-039）。口は呼ばない
import type { ColorKey } from "@/components/k";
import type { LinkRow, TicketRef } from "@/features/F4/links/views";
import type { StepData } from "@/features/V2/detail";
import { toSets, type LedgerAiA } from "@/features/V2/ledger-def/to-view";
import { aiNameOf, fieldText, inOrder, monthDay, numText, todayJst } from "@/features/V2/records/answer";
import type { DetailA, LedgerA, LogA, MemberNames, RecordA, TicketA } from "@/features/V2/records/answer";
import { NO_STAGE } from "@/features/V2/records/to-props";
import type { RecordDetailViewProps, RecordField } from "./views";

const NONE = "—";
const READ_ONLY_NOTE = "閲覧のみです。金額・担当・添付は表示されません。";
const NOBODY = "担当なし";
const LOG_TEXT: Readonly<Record<string, string>> = {
  create: "足しました",
  update: "中身を直しました",
  delete: "消しました",
  import: "取り込みました",
  link: "チケットを付けました",
  unlink: "チケットを外しました",
  share: "渡す先を変えました",
};

/** この件について：台帳の項目の全部を並びの順に（題の項目は出さない）。取引先の人には「いつから」と渡された項目だけ */
function fieldsOf(ledger: LedgerA, d: DetailA, names: MemberNames): RecordField[] {
  const fields = inOrder(ledger.fields).filter((f) => f.role !== "title");
  if (d.read_only) {
    return [
      { label: "いつから", value: monthDay(d.stage_entered_at) || NONE },
      ...fields
        .filter((f) => f.id in d.data)
        .map((f) => ({ label: f.name, value: fieldText(f, d.data[f.id], names) ?? NONE })),
    ];
  }
  return fields.map((f): RecordField => {
    if (f.role === "amount") return { label: f.name, value: d.amount === null ? NONE : `${numText(d.amount)} 円` };
    if (f.role === "owner")
      return { label: f.name, value: d.owner?.name ?? NONE, ...(d.owner ? { person: d.owner } : {}) };
    return { label: f.name, value: fieldText(f, d.data[f.id], names, " 円") ?? NONE };
  });
}

const refOf = (t: TicketA): TicketRef => ({
  number: t.number,
  title: t.title,
  stage: t.stage,
  color: t.color_key as ColorKey,
  href: `/tickets/${t.ticket_id}`,
  titleInLink: true,
});

/** この件の動き：記録（古い順）に続けて、終わっていない子チケットを「この後」の行で足す */
function stepsOf(ledger: LedgerA, d: DetailA): StepData[] {
  const stageName = (id: string | null): string => ledger.stages.find((s) => s.id === id)?.name ?? NO_STAGE;
  const what = (l: LogA): string =>
    l.kind === "stage"
      ? `「${stageName(l.from_stage_id)}」から「${stageName(l.to_stage_id)}」へ動かしました`
      : (LOG_TEXT[l.kind] ?? "変えました");
  return [
    ...d.log.map((l): StepData => ({ at: monthDay(l.at), who: l.actor_name ?? "Kaname", what: what(l) })),
    ...d.tickets
      .filter((t) => t.kind === "child" && !t.done)
      .map((t): StepData => ({
        at: "この後",
        who: t.assignee_name ?? NOBODY,
        what: t.title,
        mark: t.waiting ? "now" : "wait",
      })),
  ];
}

export function recordDetailOf(
  d: DetailA,
  siblings: readonly RecordA[],
  ledger: LedgerA,
  ai: LedgerAiA | null,
  /** 役が管理者か（記録への入口を出す） */
  admin: boolean,
  /** 「メンバー」の項目の名前（在る台帳だけ入れ物が読む） */
  names?: MemberNames,
): RecordDetailViewProps {
  const set = toSets([ledger])[0];
  const stage = ledger.stages.find((s) => s.id === d.stage_id);
  const stages = [...(set?.ledgers[0]?.stages ?? []), ...(stage ? [] : [{ name: NO_STAGE, color: "gray" as const }])];
  const stopped = ai?.stopped === true;
  const stageOf = (r: RecordA): string => ledger.stages.find((s) => s.id === r.stage_id)?.name ?? NO_STAGE;
  const log = d.read_only ? [] : stepsOf(ledger, d);
  return {
    id: d.id,
    number: d.number,
    title: d.title,
    ledgerName: ledger.name,
    ...(set?.group ? { group: set.group } : {}),
    stages,
    stage: stage?.name ?? NO_STAGE,
    ...(d.stuck_days !== null ? { stageNote: `${d.stuck_days} 日動いていません`, stuck: true } : {}),
    ...(d.advice && !stopped ? { ask: d.advice.ask } : {}),
    fields: fieldsOf(ledger, d, names),
    ...(d.body && !d.read_only ? { body: d.body } : {}),
    ...(d.read_only
      ? { readOnly: { note: READ_ONLY_NOTE } }
      : {
          childTickets: d.tickets.filter((t) => t.kind === "child").map(refOf),
          links: d.tickets
            .filter((t) => t.kind === "related")
            .map((t): LinkRow => ({ ...refOf(t), id: t.ticket_id, kind: "related", canRemove: d.can_edit })),
        }),
    ...(admin && log.length > 0 ? { audit: { label: `記録 ${d.log.length} 件を見る`, href: "/audit" } } : {}),
    ...(log.length > 0 ? { log } : {}),
    ...(d.owner && stage && !stage.done && !d.read_only ? { now: d.owner.name } : {}),
    siblings: siblings.map((r) => ({ id: r.id, title: r.title, stage: stageOf(r) })),
    ...(d.next ? { nextStage: d.next.name } : {}),
    canEdit: d.can_edit && !d.read_only,
    canEditFields: ledger.can_edit && !d.read_only,
    ai: aiNameOf(ai),
    ...(stopped ? { aiStopped: true } : {}),
    today: todayJst(),
    backHref: `/records?ledger=${d.ledger_id}`,
  };
}
