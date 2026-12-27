"use client";
// チケット（くり返し）の見た目だけの部品（K-2007・下絵）。入力は props だけ。仮の値は sample.ts
//   決める人 2026-12-27：チケットに「何をするか」を詳細に書き、チケットで動くのが前提。自分のAI はそのチケットの詳細をそのまま実行するだけ。
//   だから、くり返すための別の中身は作らない。普通にチケットを作り、くり返すか・くり返さないか、くり返すならいつ動くかを、チケットの詳細の中で決める。
//   本番のチケットの部品を土台にする（本番は変えない・足すだけ）：
//     詳細＝features/F4/doc/notion の NotionDetailPage に、行「使うスキル」と くり返しの欄 を足す（detail.tsx）
//     作る小窓＝features/F4/ticket-peek の TicketPeek（中央の窓）の中に NotionTicket（作る形）。詳細と同じ行「使うスキル」と くり返しの欄（repeat-fields.tsx）を足す
//     一覧＝本番の表（features/F4/ticket-list の ListTable）は行に印を足す口が無いので、同じクラスの共通の表（features/V2/list-table）で同じ並びにした写し。
//       種別と状態の色の札（ColorTag）・担当者の丸（Avatar）は本番の部品
//   狭い幅（767 以下）の一覧は行ごとの箱（共通の表の決まり）
import type { MouseEvent } from "react";
import { Repeat } from "lucide-react";
import { Avatar, Button, ColorTag, Empty, PageBody, PageHeader, Section, TextLink, colorOf } from "@/components/k";
import { NotionTicket } from "@/features/F4/doc/notion/notion-parts";
import { sampleKind, sampleStage } from "@/features/F4/ticket-list/sample-masters";
import { TicketPeek } from "@/features/F4/ticket-peek/ticket-peek";
import { HeadActs } from "@/features/V2/head-acts";
import { ListTable, RowLead, RowTitle } from "@/features/V2/list-table";
import { type ListColumn, type ListGroup, type ListSearch } from "@/features/V2/list-table";
import { Note } from "@/features/V2/parts";
import { RunDetail, SkillRow, TicketDetail, valuesOf } from "./detail";
import { RepeatFields } from "./repeat-fields";
import type { RepeatNow } from "./rule";
import type { RepeatActs, RepeatCreateActs, RepeatCreateData, TicketRepeatViewProps, TicketRowData } from "./types";

const TITLE_ID = "ticket-repeat-title";
const noop = (): void => undefined;

// ---------------------------------------------------------------- 一覧
/** 一覧の列。題名は、詳細が在る行（detailId）だけ押すと詳細が開く */
function columnsOf(detailId: string | undefined, acts: RepeatActs | undefined): ListColumn<TicketRowData>[] {
  return [
    {
      key: "kind",
      header: "種別",
      cell: (r) => <ColorTag color={colorOf(sampleKind(r.kind))}>{r.kind}</ColorTag>,
    },
    { key: "number", header: "番号", dim: true, cell: (r) => r.number },
    {
      key: "title",
      header: "題名",
      title: true,
      cell: (r) => (
        <RowTitle href={r.href} onPick={acts && r.id === detailId ? () => acts.onOpen(r.id) : undefined}>
          {r.title}
        </RowTitle>
      ),
    },
    {
      key: "repeat",
      header: "くり返し",
      cell: (r) =>
        r.repeat ? (
          <RowLead icon={<Repeat size={14} aria-hidden="true" />}>
            {r.paused ? `${r.repeat}（止めています）` : r.repeat}
          </RowLead>
        ) : null,
    },
    {
      key: "stage",
      header: "状態",
      cell: (r) => <ColorTag color={colorOf(sampleStage(r.stage))}>{r.stage}</ColorTag>,
    },
    {
      key: "assignee",
      header: "担当者",
      cell: (r) => (
        <span className="k-list-who">
          <Avatar id={r.assignee} name={r.assignee} />
          {r.assignee}
        </span>
      ),
    },
    { key: "due", header: "期限", cell: (r) => r.due },
  ];
}
const REPEAT_FILTER: ListGroup<TicketRowData> = {
  key: "repeat",
  label: "くり返し",
  options: [
    { value: "repeat", label: "くり返す" },
    { value: "once", label: "くり返さない" },
  ],
  of: (r) => (r.repeat ? "repeat" : "once"),
};
const SEARCH: ListSearch<TicketRowData> = {
  label: "番号・題名・スキルで探す",
  text: (r) => `${r.number} ${r.title} ${r.repeat ?? ""} ${r.skill ?? ""} ${r.assignee}`,
};

function TicketList({ p }: { p: TicketRepeatViewProps }) {
  const repeats = p.rows.filter((r) => r.repeat).length;
  return (
    <PageBody labelledBy={TITLE_ID}>
      <PageHeader
        id={TITLE_ID}
        title="チケット"
        sub="くり返すか・くり返さないか、くり返すならいつ動くかは、チケットの詳細の中で決めます。印の付いた行は、決めた時に自分のAIがそのチケットの詳細をそのまま実行します"
        actions={
          <HeadActs>
            <TextLink
              href={p.createHref}
              {...(p.onCreate
                ? {
                    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
                      e.preventDefault();
                      p.onCreate?.();
                    },
                  }
                : {})}
            >
              チケットを作る
            </TextLink>
          </HeadActs>
        }
      />
      {p.rows.length === 0 ? (
        <Section label="チケット">
          <Empty title="チケットはまだありません">
            「チケットを作る」で作れます。作る時に「くり返し」を入れると、決めた時に自分のAIがそのチケットの本文・確認項目・使うスキルをそのまま実行します。
          </Empty>
        </Section>
      ) : (
        <Section label="チケットの一覧">
          <Note>{`くり返すチケットは ${repeats} 件です。くり返すか・いつ動くかは、チケットの詳細で変えられます。`}</Note>
          <ListTable
            label="チケットの一覧"
            columns={columnsOf(p.detail?.rowId, p.acts)}
            rows={p.rows}
            rowKey={(r) => r.id}
            groups={[REPEAT_FILTER]}
            search={SEARCH}
            {...(p.only ? { init: { picks: { repeat: p.only } } } : {})}
          />
        </Section>
      )}
    </PageBody>
  );
}

// ---------------------------------------------------------------- 作る小窓
/** チケットを作る小窓：本番の作る形に、詳細と同じ行「使うスキル」と くり返しの欄 を足す */
function CreateWindow(p: {
  c: RepeatCreateData;
  now: RepeatNow;
  restDays: readonly string[];
  acts: RepeatCreateActs | undefined;
}) {
  const { c, acts } = p;
  return (
    <TicketPeek
      place="center"
      open
      onOpenChange={acts ? (o) => (o ? undefined : acts.onClose()) : noop}
      label="チケットを作る"
    >
      <NotionTicket
        compact
        creating
        mode="empty"
        activity={false}
        title={c.title}
        slots={{
          values: valuesOf({
            stage: "todo",
            today: c.today,
            due: c.due,
            start: null,
            onDue: acts ? (ymd) => (ymd ? acts.onChange({ due: ymd }) : undefined) : undefined,
          }),
          propsAfter: (
            <>
              <SkillRow
                aiName={c.aiName}
                name="repeat-create-skill"
                value={c.skill}
                onChange={acts ? (skill) => acts.onChange({ skill }) : undefined}
              />
              <RepeatFields
                rule={c.rule}
                now={p.now}
                restDays={p.restDays}
                prefix="repeat-create"
                onChange={acts?.onRule}
              />
            </>
          ),
        }}
        foot={
          <>
            <Button variant="outlined" onClick={acts?.onDraft}>
              下書きのまま閉じる
            </Button>
            <Button onClick={acts?.onSubmit}>作る</Button>
          </>
        }
      />
    </TicketPeek>
  );
}

export function TicketRepeatView(p: TicketRepeatViewProps) {
  const screen = p.screen ?? "list";
  const run = p.detail?.runs.find((r) => r.id === p.runId);
  if (p.detail && screen === "run" && run) return <RunDetail d={p.detail} run={run} acts={p.acts} />;
  if (p.detail && screen === "detail") {
    return <TicketDetail d={p.detail} now={p.now} restDays={p.restDays} stopAsk={p.stopAsk ?? false} acts={p.acts} />;
  }
  return (
    <>
      <TicketList p={p} />
      {p.create ? <CreateWindow c={p.create} now={p.now} restDays={p.restDays} acts={p.createActs} /> : null}
    </>
  );
}
